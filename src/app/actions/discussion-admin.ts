'use server';
/**
 * Admin server actions for course Q&A moderation + Гарын авлага (handouts).
 *
 * Non-regression: new file. Writes ONLY to mo_discussion_settings,
 * mo_discussion_posts, mo_course_handouts and the private `course-handouts`
 * storage bucket. Reads (never writes) mo_courses for the course picker.
 * The curriculum (course_outline_mn) is never touched; deletes are SOFT.
 *
 * Every action calls assertAdmin() first (second line of defence behind proxy.ts).
 */

import { assertAdmin } from '@/lib/adminGuard';
import { createAdminClient } from '@/lib/supabase/server';
import { cleanText } from '@/lib/discussion';

type Mode = 'off' | 'open' | 'locked';
const BUCKET = 'course-handouts';
const MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXT = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'zip', 'jpg', 'jpeg', 'png'];

function fail(e: unknown): { error: string } {
  const msg = e instanceof Error ? e.message : String(e);
  if (/Unauthorized|Forbidden/.test(msg)) return { error: msg };
  // Missing table (migration not run yet) gets a clear hint instead of a raw DB error.
  if (/relation .* does not exist|schema cache|Could not find the table/i.test(msg)) {
    return { error: 'Migration ажиллаагүй байна (docs/sql/mo_course_discussion_handouts_migration.sql)' };
  }
  return { error: msg };
}

// ── Discussion settings ──────────────────────────────────────────────────────

export async function listCourseDiscussionModes() {
  try {
    await assertAdmin();
    const supabase = await createAdminClient();
    const { data: courses } = await supabase.from('mo_courses').select('id, title_mn, slug').order('title_mn');
    const { data: settings, error } = await supabase.from('mo_discussion_settings').select('course_id, mode');
    const modeMap: Record<string, Mode> = {};
    for (const s of settings ?? []) modeMap[String(s.course_id)] = s.mode as Mode;
    return {
      migrated: !error,
      courses: (courses ?? []).map((c) => ({
        id: String(c.id), title: String(c.title_mn), slug: String(c.slug),
        mode: (modeMap[String(c.id)] ?? 'off') as Mode,
      })),
    };
  } catch (e) { return { error: fail(e).error, migrated: false, courses: [] as { id: string; title: string; slug: string; mode: Mode }[] }; }
}

export async function setDiscussionMode(courseId: string, mode: Mode) {
  try {
    await assertAdmin();
    if (!['off', 'open', 'locked'].includes(mode)) return { error: 'Буруу горим' };
    const supabase = await createAdminClient();
    const { error } = await supabase
      .from('mo_discussion_settings')
      .upsert({ course_id: String(courseId), mode, updated_at: new Date().toISOString() }, { onConflict: 'course_id' });
    if (error) return fail(error.message);
    return { success: true as const };
  } catch (e) { return fail(e); }
}

// ── Moderation ───────────────────────────────────────────────────────────────

export interface AdminPost {
  id: string; courseId: string; parentId: string | null; lessonKey: string | null;
  displayName: string; body: string; isInstructor: boolean; status: 'visible' | 'deleted';
  createdAt: string; deletedAt: string | null; deletedBy: string | null;
  authorEmail: string;           // admin-only view
}

export async function listDiscussionPosts(opts: { courseId?: string; filter: 'all' | 'unanswered' | 'deleted' }) {
  try {
    await assertAdmin();
    const supabase = await createAdminClient();
    let q = supabase
      .from('mo_discussion_posts')
      .select('id, course_id, parent_id, lesson_key, display_name, body, is_instructor, status, created_at, deleted_at, deleted_by, author_email')
      .order('created_at', { ascending: false })
      .limit(400);
    if (opts.courseId) q = q.eq('course_id', String(opts.courseId));
    if (opts.filter === 'deleted') q = q.eq('status', 'deleted');
    const { data, error } = await q;
    if (error) return { ...fail(error.message), posts: [] as AdminPost[] };

    let posts: AdminPost[] = (data ?? []).map((r) => ({
      id: r.id, courseId: r.course_id, parentId: r.parent_id, lessonKey: r.lesson_key,
      displayName: r.display_name, body: r.body, isInstructor: r.is_instructor,
      status: r.status, createdAt: r.created_at, deletedAt: r.deleted_at, deletedBy: r.deleted_by,
      authorEmail: r.author_email,
    }));

    if (opts.filter === 'unanswered') {
      const answered = new Set(posts.filter((p) => p.parentId && p.isInstructor && p.status === 'visible').map((p) => p.parentId as string));
      posts = posts.filter((p) => !p.parentId && p.status === 'visible' && !answered.has(p.id));
    }
    return { posts };
  } catch (e) { return { ...fail(e), posts: [] as AdminPost[] }; }
}

/** Count of visible student questions with no visible instructor reply (total + per course). Fails to zeros. */
export async function unansweredSummary() {
  try {
    await assertAdmin();
    const supabase = await createAdminClient();
    const { data: tops, error } = await supabase
      .from('mo_discussion_posts').select('id, course_id')
      .eq('status', 'visible').is('parent_id', null).eq('is_instructor', false).limit(2000);
    if (error) return { total: 0, byCourse: {} as Record<string, number> };
    const { data: reps } = await supabase
      .from('mo_discussion_posts').select('parent_id')
      .eq('status', 'visible').eq('is_instructor', true).not('parent_id', 'is', null).limit(5000);
    const answered = new Set((reps ?? []).map((r) => String(r.parent_id)));
    const byCourse: Record<string, number> = {};
    let total = 0;
    for (const t of tops ?? []) {
      if (answered.has(String(t.id))) continue;
      total++; byCourse[String(t.course_id)] = (byCourse[String(t.course_id)] || 0) + 1;
    }
    return { total, byCourse };
  } catch { return { total: 0, byCourse: {} as Record<string, number> }; }
}

export async function setPostStatus(id: string, status: 'visible' | 'deleted') {
  try {
    await assertAdmin();
    const supabase = await createAdminClient();
    const patch = status === 'deleted'
      ? { status, deleted_at: new Date().toISOString(), deleted_by: 'admin' }
      : { status, deleted_at: null, deleted_by: null };
    const { error } = await supabase.from('mo_discussion_posts').update(patch).eq('id', id);
    if (error) return fail(error.message);
    return { success: true as const };
  } catch (e) { return fail(e); }
}

/** Reply as "MommyOffice баг" (is_instructor = true). Admin may include links. */
export async function adminReply(parentId: string, body: string, displayName = 'MommyOffice баг') {
  try {
    await assertAdmin();
    const text = cleanText(body, 1500);
    if (!text) return { error: 'Агуулга хоосон байна' };
    const supabase = await createAdminClient();
    const { data: parent } = await supabase
      .from('mo_discussion_posts')
      .select('id, course_id, lesson_key, parent_id')
      .eq('id', parentId).eq('status', 'visible').maybeSingle();
    if (!parent || parent.parent_id) return { error: 'Хариулах бичлэг олдсонгүй' };

    const { error } = await supabase.from('mo_discussion_posts').insert({
      course_id: parent.course_id,
      lesson_key: parent.lesson_key,
      parent_id: parent.id,
      author_email: 'admin@mommyoffice',   // sentinel; never exposed to students
      display_name: cleanText(displayName, 40) || 'MommyOffice баг',
      is_instructor: true,
      body: text,
    });
    if (error) return fail(error.message);
    return { success: true as const };
  } catch (e) { return fail(e); }
}

// ── Handouts (Гарын авлага) ──────────────────────────────────────────────────

export interface AdminHandout {
  id: string; title: string; kind: 'file' | 'link'; fileName: string | null; fileSize: number | null;
  url: string | null; isActive: boolean; createdAt: string;
}

export async function listHandoutsAdmin(courseId: string) {
  try {
    await assertAdmin();
    const supabase = await createAdminClient();
    const { data, error } = await supabase
      .from('mo_course_handouts')
      .select('id, title, kind, file_name, file_size, url, is_active, created_at')
      .eq('course_id', String(courseId))
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) return { ...fail(error.message), migrated: false, handouts: [] as AdminHandout[] };
    return {
      migrated: true,
      handouts: (data ?? []).map((h) => ({
        id: h.id, title: h.title, kind: h.kind, fileName: h.file_name, fileSize: h.file_size,
        url: h.url, isActive: h.is_active, createdAt: h.created_at,
      })) as AdminHandout[],
    };
  } catch (e) { return { ...fail(e), migrated: false, handouts: [] as AdminHandout[] }; }
}

/** Step 1 of upload: issue a one-time signed upload URL (browser then uploads straight to storage,
 *  avoiding Next's server-action body-size limit). */
export async function createHandoutUpload(courseId: string, fileName: string, size: number) {
  try {
    await assertAdmin();
    const ext = (fileName.split('.').pop() || '').toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) return { error: `Зөвшөөрөгдөх төрөл: ${ALLOWED_EXT.join(', ')}` };
    if (!size || size > MAX_BYTES) return { error: 'Файлын хэмжээ 25MB-аас бага байх ёстой' };

    const supabase = await createAdminClient();
    const path = `${String(courseId)}/${crypto.randomUUID()}.${ext}`;
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) return { error: error?.message || 'Upload URL үүсгэж чадсангүй (bucket байгаа эсэхийг шалгана уу)' };
    return { path: data.path, token: data.token };
  } catch (e) { return fail(e); }
}

/** Step 2: after the browser finished uploading, register the row. */
export async function addFileHandout(input: {
  courseId: string; title: string; path: string; fileName: string; fileSize: number; mimeType: string;
}) {
  try {
    await assertAdmin();
    const title = cleanText(input.title, 120);
    if (!title) return { error: 'Гарчиг хоосон байна' };
    if (!input.path.startsWith(`${String(input.courseId)}/`)) return { error: 'Буруу файлын зам' };
    const supabase = await createAdminClient();
    const { error } = await supabase.from('mo_course_handouts').insert({
      course_id: String(input.courseId), title, kind: 'file',
      storage_path: input.path, file_name: cleanText(input.fileName, 200),
      file_size: input.fileSize, mime_type: cleanText(input.mimeType, 100),
    });
    if (error) return fail(error.message);
    return { success: true as const };
  } catch (e) { return fail(e); }
}

export async function addLinkHandout(input: { courseId: string; title: string; url: string }) {
  try {
    await assertAdmin();
    const title = cleanText(input.title, 120);
    const url = input.url.trim();
    if (!title) return { error: 'Гарчиг хоосон байна' };
    if (!/^https:\/\/[^\s]+$/i.test(url)) return { error: 'Холбоос https:// -ээр эхэлсэн байх ёстой' };
    const supabase = await createAdminClient();
    const { error } = await supabase.from('mo_course_handouts').insert({
      course_id: String(input.courseId), title, kind: 'link', url,
    });
    if (error) return fail(error.message);
    return { success: true as const };
  } catch (e) { return fail(e); }
}

export async function updateHandout(id: string, patch: { title?: string; isActive?: boolean }) {
  try {
    await assertAdmin();
    const upd: Record<string, unknown> = {};
    if (typeof patch.title === 'string') {
      const t = cleanText(patch.title, 120);
      if (!t) return { error: 'Гарчиг хоосон байна' };
      upd.title = t;
    }
    if (typeof patch.isActive === 'boolean') upd.is_active = patch.isActive;
    if (Object.keys(upd).length === 0) return { success: true as const };
    const supabase = await createAdminClient();
    const { error } = await supabase.from('mo_course_handouts').update(upd).eq('id', id);
    if (error) return fail(error.message);
    return { success: true as const };
  } catch (e) { return fail(e); }
}

// ── Per-course tab switches (Суралцагчид харагдах хэсгүүд) ───────────────────

export async function getCourseFeaturesAdmin(courseId: string) {
  try {
    await assertAdmin();
    const supabase = await createAdminClient();
    const { data: s } = await supabase.from('mo_discussion_settings').select('mode').eq('course_id', String(courseId)).maybeSingle();
    const { data, error } = await supabase.from('mo_course_features')
      .select('handouts_enabled, notes_enabled, overview_enabled').eq('course_id', String(courseId)).maybeSingle();
    return {
      migrated: !error,
      qaMode: ((s?.mode as Mode) ?? 'off') as Mode,
      handouts: data ? data.handouts_enabled !== false : true,
      notes: data ? data.notes_enabled !== false : true,
      overview: data ? data.overview_enabled !== false : true,
    };
  } catch (e) { return { error: fail(e).error, migrated: false, qaMode: 'off' as Mode, handouts: true, notes: true, overview: true }; }
}

/** key: 'handouts' | 'notes' | 'overview'. Q&A uses setDiscussionMode. */
export async function setCourseFeature(courseId: string, key: 'handouts' | 'notes' | 'overview', value: boolean) {
  try {
    await assertAdmin();
    const col = { handouts: 'handouts_enabled', notes: 'notes_enabled', overview: 'overview_enabled' }[key];
    if (!col) return { error: 'Буруу сонголт' };
    const supabase = await createAdminClient();
    const { error } = await supabase.from('mo_course_features')
      .upsert({ course_id: String(courseId), [col]: !!value, updated_at: new Date().toISOString() }, { onConflict: 'course_id' });
    if (error) return fail(error.message);
    return { success: true as const };
  } catch (e) { return fail(e); }
}

// ── Teacher notes (Тэмдэглэл) per lesson ────────────────────────────────────

/** Lesson list for the notes picker. READ-ONLY on mo_courses; key logic mirrors CoursePlayer. */
export async function listLessonsForNotes(courseId: string) {
  try {
    await assertAdmin();
    const supabase = await createAdminClient();
    const { data: c } = await supabase.from('mo_courses').select('course_outline_mn').eq('id', courseId).maybeSingle();
    const outline = Array.isArray(c?.course_outline_mn) ? (c!.course_outline_mn as unknown[]) : [];
    const lessons: { key: string; title: string; section: string }[] = [];
    let g = 0;
    for (const m of outline as { title?: string; lessons?: unknown[] }[]) {
      for (const l of m.lessons || []) {
        const o = (typeof l === 'string' ? { title: l } : l) as { title?: string; stream_id?: string; youtube_id?: string };
        lessons.push({ key: o.stream_id || o.youtube_id || `idx-${g}`, title: o.title || `Хичээл ${g + 1}`, section: m.title || '' });
        g++;
      }
    }
    const { data: notes, error } = await supabase.from('mo_lesson_notes').select('lesson_key, body').eq('course_id', String(courseId));
    const map: Record<string, string> = {};
    for (const n of notes ?? []) map[String(n.lesson_key)] = String(n.body);
    return { migrated: !error, lessons, notes: map };
  } catch (e) { return { error: fail(e).error, migrated: false, lessons: [] as { key: string; title: string; section: string }[], notes: {} as Record<string, string> }; }
}

/** Empty body deletes the note. */
export async function saveLessonNote(courseId: string, lessonKey: string, body: string) {
  try {
    await assertAdmin();
    const key = String(lessonKey || '').slice(0, 200);
    if (!key) return { error: 'Хичээл сонгоно уу' };
    const text = String(body || '').replace(/\r\n/g, '\n').trim().slice(0, 8000);
    const supabase = await createAdminClient();
    if (!text) {
      const { error } = await supabase.from('mo_lesson_notes').delete().eq('course_id', String(courseId)).eq('lesson_key', key);
      if (error) return fail(error.message);
      return { success: true as const, deleted: true };
    }
    const { error } = await supabase.from('mo_lesson_notes')
      .upsert({ course_id: String(courseId), lesson_key: key, body: text, updated_at: new Date().toISOString() }, { onConflict: 'course_id,lesson_key' });
    if (error) return fail(error.message);
    return { success: true as const, deleted: false };
  } catch (e) { return fail(e); }
}

/** Deletes the handout row and its stored file (handouts are our own new data; not student/billing data). */
export async function deleteHandout(id: string) {
  try {
    await assertAdmin();
    const supabase = await createAdminClient();
    const { data: h } = await supabase.from('mo_course_handouts').select('kind, storage_path').eq('id', id).maybeSingle();
    if (!h) return { error: 'Олдсонгүй' };
    if (h.kind === 'file' && h.storage_path) {
      await supabase.storage.from(BUCKET).remove([String(h.storage_path)]);
    }
    const { error } = await supabase.from('mo_course_handouts').delete().eq('id', id);
    if (error) return fail(error.message);
    return { success: true as const };
  } catch (e) { return fail(e); }
}
