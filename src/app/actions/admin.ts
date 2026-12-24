'use server';
import { createAdminClient } from '@/lib/supabase/server';
import { assertAdmin } from '@/lib/adminGuard';
import { SETTING_DEFAULTS } from '@/lib/constants';
import { HOME_CONFIG_DEFAULTS, type HomeConfig } from '@/lib/homeConfig';
export type { HomeConfig };

// ─── SITE SETTINGS ────────────────────────────────────────────────────────────

export async function getSiteSettings(): Promise<Record<string, string>> {
  try {
    const supabase = await createAdminClient();
    const { data } = await supabase.from('mo_site_settings').select('key, value');
    const result = { ...SETTING_DEFAULTS };
    if (data) data.forEach((row: { key: string; value: string }) => { result[row.key] = row.value; });
    return result;
  } catch { return { ...SETTING_DEFAULTS }; }
}

export async function updateSiteSetting(key: string, value: string): Promise<void> {
  await assertAdmin();
  const supabase = await createAdminClient();
  await supabase.from('mo_site_settings').upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
}

// Batch version — one assertAdmin + one DB round-trip instead of N×N
export async function batchUpdateSiteSettings(pairs: { key: string; value: string }[]): Promise<void> {
  if (pairs.length === 0) return;
  await assertAdmin();
  const supabase = await createAdminClient();
  const now = new Date().toISOString();
  await supabase
    .from('mo_site_settings')
    .upsert(pairs.map(({ key, value }) => ({ key, value, updated_at: now })), { onConflict: 'key' });
}

// ─── HOME PAGE CONFIG ─────────────────────────────────────────────────────────
// HomeConfig type + HOME_CONFIG_DEFAULTS live in @/lib/homeConfig (not 'use server')

export async function getHomeConfig(): Promise<HomeConfig> {
  try {
    const supabase = await createAdminClient();
    const { data } = await supabase.from('mo_home_config').select('*').eq('id', 1).single();
    if (!data) return { ...HOME_CONFIG_DEFAULTS };
    return { ...HOME_CONFIG_DEFAULTS, ...data };
  } catch { return { ...HOME_CONFIG_DEFAULTS }; }
}

export async function saveHomeConfig(config: Partial<HomeConfig>): Promise<{ error: string | null }> {
  try {
    await assertAdmin();
    const supabase = await createAdminClient();
    const { error } = await supabase.from('mo_home_config').upsert(
      { id: 1, ...config, updated_at: new Date().toISOString() },
      { onConflict: 'id' }
    );
    if (error) return { error: error.message };
    return { error: null };
  } catch (e) { return { error: String(e) }; }
}

// ─── STORAGE UPLOAD (service role — bypasses bucket RLS) ──────────────────────

const BUCKET = 'mommyoffice-media';

export async function uploadImage(formData: FormData, folder: string): Promise<{ error: string | null; url: string | null }> {
  try {
    await assertAdmin();
    const file = formData.get('file') as File | null;
    if (!file) return { error: 'Файл олдсонгүй', url: null };

    // Reject clearly oversized uploads early (50MB hard cap)
    const MAX_BYTES = 50 * 1024 * 1024;
    if (file.size > MAX_BYTES) return { error: `Файл хэт том байна (макс 50MB)`, url: null };

    const supabase = await createAdminClient();

    // Ensure bucket exists — service role only; silently ignores "already exists"
    await supabase.storage.createBucket(BUCKET, { public: true, fileSizeLimit: MAX_BYTES });

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const ext = file.type === 'image/webp' ? 'webp'
              : file.type === 'video/mp4'   ? 'mp4'
              : file.type === 'video/webm'  ? 'webm'
              : (file.name.split('.').pop() || 'bin');
    const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(path, buffer, { upsert: false, contentType: file.type || 'application/octet-stream' });

    if (error) return { error: error.message, url: null };

    const { data: { publicUrl } } = supabase.storage
      .from(BUCKET)
      .getPublicUrl(path);

    return { error: null, url: publicUrl };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Upload алдаа гарлаа', url: null };
  }
}

// ─── COURSES ──────────────────────────────────────────────────────────────────

export async function getCourseById(id: string) {
  const supabase = await createAdminClient();
  const { data } = await supabase.from('mo_courses').select('*').eq('id', id).single();
  return data || null;
}

export async function getInstructors() {
  const supabase = await createAdminClient();
  const { data } = await supabase
    .from('mo_instructors')
    .select('id, name_mn, name_en, title_mn')
    .order('name_mn');
  return data || [];
}

export async function createInstructorApplication(data: {
  name_mn: string;
  name_en: string | null;
  title_mn: string | null;
  title_en: string | null;
  bio_mn: string | null;
  bio_en: string | null;
  profile_image_url: string | null;
  email: string;
  social_url: string | null;
}) {
  const supabase = await createAdminClient();
  // Check for duplicate email application
  const { data: existing } = await supabase
    .from('mo_instructors')
    .select('id')
    .eq('email', data.email)
    .maybeSingle();
  if (existing) return { error: 'Энэ имэйл хаягаар өргөдөл илгээгдсэн байна.' };

  const { error } = await supabase.from('mo_instructors').insert({
    ...data,
    is_approved: false,
    subscription_status: 'trial',
    onboarding_completed: false,
  });
  if (error) return { error: error.message };
  return { error: null };
}

export async function listInstructors() {
  const supabase = await createAdminClient();
  const { data } = await supabase
    .from('mo_instructors')
    .select('id, name_mn, name_en, title_mn, title_en, bio_mn, bio_en, profile_image_url, subscription_status, is_approved, approved_at, onboarding_completed, created_at, user_id')
    .order('created_at', { ascending: false });
  return data || [];
}

export async function approveInstructor(id: string) {
  await assertAdmin();
  const supabase = await createAdminClient();
  const { error } = await supabase
    .from('mo_instructors')
    .update({
      is_approved: true,
      subscription_status: 'active',
      approved_at: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) return { error: error.message };
  return { error: null };
}

export async function suspendInstructor(id: string) {
  await assertAdmin();
  const supabase = await createAdminClient();
  const { error } = await supabase
    .from('mo_instructors')
    .update({ is_approved: false, subscription_status: 'suspended' })
    .eq('id', id);
  if (error) return { error: error.message };
  return { error: null };
}

export async function deleteInstructorById(id: string) {
  await assertAdmin();
  const supabase = await createAdminClient();
  await supabase.from('mo_instructors').delete().eq('id', id);
}

export async function getInstructorCourseCount(instructorId: string): Promise<number> {
  const supabase = await createAdminClient();
  const { count } = await supabase
    .from('mo_courses')
    .select('id', { count: 'exact', head: true })
    .eq('mo_instructor_id', instructorId)
    .eq('is_published', true);
  return count || 0;
}

export async function createCourse(data: {
  title_mn: string;
  title_en: string | null;
  description_mn: string | null;
  description_en: string | null;
  about_course_mn: string | null;
  about_course_en: string | null;
  what_you_learn_mn: string | null;
  what_you_learn_en: string | null;
  requirements_mn: string | null;
  requirements_en: string | null;
  price: number;
  original_price: number | null;
  access_duration_days: number;
  duration_minutes: number | null;
  lecture_count: number | null;
  download_count: number | null;
  exercise_count: number | null;
  has_certificate: boolean;
  is_bestseller: boolean;
  category: string;
  level_mn: string | null;
  cover_image_url: string | null;
  trailer_url: string | null;
  cloudflare_stream_id: string | null;
  slug: string;
  is_published: boolean;
  is_coming_soon: boolean;
  show_outline: boolean;
  show_about: boolean;
  show_features: boolean;
  placement: string;
  course_outline_mn: unknown[] | null;
  mo_instructor_id: string | null;
}) {
  await assertAdmin();
  const supabase = await createAdminClient();
  const { error } = await supabase.from('mo_courses').insert(data);
  if (error) {
    if (error.code === '23505') {
      return { error: `"${data.slug}" slug аль хэдийн ашиглагдаж байна. Өөр slug оруулна уу.` };
    }
    return { error: error.message };
  }
  return { error: null };
}

export async function updateCourse(id: string, data: {
  title_mn: string;
  title_en: string;
  description_mn: string;
  description_en: string;
  about_course_mn: string;
  about_course_en: string;
  what_you_learn_mn: string | null;
  what_you_learn_en: string | null;
  requirements_mn: string | null;
  requirements_en: string | null;
  price: number;
  original_price: number;
  access_duration_days: number;
  duration_minutes: number | null;
  lecture_count: number | null;
  download_count: number | null;
  exercise_count: number | null;
  has_certificate: boolean;
  is_bestseller: boolean;
  category: string;
  level_mn: string | null;
  slug: string;
  cover_image_url: string;
  trailer_url: string;
  cloudflare_stream_id: string;
  is_published: boolean;
  is_coming_soon: boolean;
  show_outline: boolean;
  show_about: boolean;
  show_features: boolean;
  placement: string;
  course_outline_mn: unknown[] | null;
  mo_instructor_id: string | null;
}) {
  await assertAdmin();
  const supabase = await createAdminClient();
  const { error } = await supabase
    .from('mo_courses')
    .update({ ...data, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) return { error: error.message };
  return { error: null };
}

export async function deleteCourseById(id: string) {
  await assertAdmin();
  const supabase = await createAdminClient();
  await supabase.from('mo_courses').delete().eq('id', id);
}

/** Patch only the course_outline_mn column — used for auto-save after video upload. */
export async function saveCourseOutlinePatch(courseId: string, outline: unknown[] | null) {
  await assertAdmin();
  const supabase = await createAdminClient();
  const { error } = await supabase
    .from('mo_courses')
    .update({ course_outline_mn: outline, updated_at: new Date().toISOString() })
    .eq('id', courseId);
  return { error: error?.message ?? null };
}

// ─── VIDEOS ───────────────────────────────────────────────────────────────────

/** Server-side slug generator. Strips non-ASCII then kebab-cases.
 *  Falls back to `fallbackId` (e.g. the video UUID) when title produces no
 *  Latin characters — ensures slug is NEVER empty. */
function autoSlug(title: string, fallbackId?: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')   // keep only ASCII alphanumeric + space + dash
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return base || (fallbackId ? fallbackId.slice(0, 36) : `video-${Date.now()}`);
}


export async function listVideos() {
  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from('mo_videos')
    .select('id, title_mn, slug, youtube_id, cloudflare_stream_id, category, duration_text, view_count, is_published, is_featured, video_type, created_at')
    .order('created_at', { ascending: false });
  if (error) return { data: [], error: error.message };
  return { data: data ?? [], error: null };
}

export async function createVideo(data: {
  title_mn: string;
  title_en: string | null;
  slug: string;
  description_mn: string | null;
  description_en: string | null;
  youtube_id: string | null;
  cloudflare_stream_id: string | null;
  thumbnail_url: string | null;
  duration_text: string;
  category: string;
  video_type: string;
  is_published: boolean;
  is_featured: boolean;
  placement: string;
  comments_enabled: boolean;
  content_type?: string;
  season_count?: number;
}) {
  await assertAdmin();
  const supabase = await createAdminClient();
  // Auto-generate slug server-side if admin left it blank
  const payload = { ...data, slug: data.slug?.trim() || autoSlug(data.title_mn) };
  const { data: row, error } = await supabase.from('mo_videos').insert(payload).select('id').single();
  if (error) return { error: error.message, id: null };
  return { error: null, id: row?.id ?? null };
}

export async function toggleVideoPublished(id: string, current: boolean) {
  const supabase = await createAdminClient();
  const { error } = await supabase
    .from('mo_videos')
    .update({ is_published: !current })
    .eq('id', id);
  if (error) return { error: error.message };
  return { error: null };
}

export async function deleteVideoById(id: string) {
  await assertAdmin();
  const supabase = await createAdminClient();
  await supabase.from('mo_videos').delete().eq('id', id);
}

export async function getVideoById(id: string) {
  const supabase = await createAdminClient();
  const { data } = await supabase.from('mo_videos').select('*').eq('id', id).single();
  return data || null;
}

export async function updateVideo(id: string, data: {
  title_mn: string;
  title_en: string | null;
  slug: string;
  description_mn: string | null;
  description_en: string | null;
  youtube_id: string | null;
  cloudflare_stream_id: string | null;
  thumbnail_url: string | null;
  duration_text: string;
  category: string;
  video_type: string;
  is_published: boolean;
  is_featured: boolean;
  placement: string;
  comments_enabled: boolean;
  content_type?: string;
  season_count?: number;
}) {
  await assertAdmin();
  const supabase = await createAdminClient();
  // Auto-generate slug server-side if admin left it blank; fall back to record id
  const payload = { ...data, slug: data.slug?.trim() || autoSlug(data.title_mn, id) };
  const { error } = await supabase
    .from('mo_videos')
    .update({ ...payload, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) return { error: error.message };
  return { error: null };
}

// ─── VIDEO EPISODES ───────────────────────────────────────────────────────────

export interface VideoEpisode {
  id?: string;
  video_id: string;
  season_number: number;
  episode_number: number;
  title: string;
  duration: string;
  /** @deprecated use youtube_id or cloudflare_stream_id + video_provider */
  video_url: string;
  /** 'youtube' | 'cloudflare' */
  video_provider: string;
  /** 11-char YouTube video ID — set when video_provider = 'youtube' */
  youtube_id: string;
  /** Cloudflare Stream video UID — set when video_provider = 'cloudflare' */
  cloudflare_stream_id: string;
  thumbnail_url: string;
  description: string;
  is_published: boolean;
}

export async function getVideoEpisodes(videoId: string): Promise<VideoEpisode[]> {
  try {
    const supabase = await createAdminClient();
    const { data } = await supabase
      .from('mo_video_episodes')
      .select('*')
      .eq('video_id', videoId)
      .order('season_number', { ascending: true })
      .order('episode_number', { ascending: true });
    return (data || []) as VideoEpisode[];
  } catch { return []; }
}

/** Replace all episodes for a video atomically (delete existing → insert new) */
export async function saveEpisodesBatch(
  videoId: string,
  episodes: Omit<VideoEpisode, 'id'>[],
): Promise<{ error: string | null }> {
  await assertAdmin();
  const supabase = await createAdminClient();
  const { error: delErr } = await supabase
    .from('mo_video_episodes')
    .delete()
    .eq('video_id', videoId);
  if (delErr) return { error: delErr.message };
  if (episodes.length === 0) return { error: null };
  const rows = episodes.map((ep, i) => ({
    ...ep,
    video_id: videoId,
    sort_order: i,
    updated_at: new Date().toISOString(),
  }));
  const { error: insErr } = await supabase
    .from('mo_video_episodes')
    .insert(rows);
  if (insErr) return { error: insErr.message };
  return { error: null };
}

// ─── COURSE ACCESS MANAGEMENT ─────────────────────────────────────────────────

export async function getAdminCourses() {
  const supabase = await createAdminClient();
  const { data } = await supabase
    .from('mo_courses')
    .select('id, title_mn, slug')
    .order('title_mn');
  return (data || []) as { id: number; title_mn: string; slug: string }[];
}

export async function listAccessGrants(search?: string) {
  // S66: this lists every customer's email — it must be admin-only (was missing the guard).
  await assertAdmin();
  const supabase = await createAdminClient();

  // S66: optional email search (server-side, so it covers ALL rows, not just the newest 300)
  const term = (search || '').toLowerCase().replace(/[%,()\\]/g, '').trim();
  type TokenRow = { id: string | number; email: string; course_id: string | number; expires_at: string | null; created_at?: string | null };

  // S66: sort newest first. `id` is a random UUID, so ordering by it looked random.
  // created_at is in the schema file, but prod may differ — fall back to the old query if it errors.
  let q1 = supabase.from('mo_access_tokens').select('id, email, course_id, expires_at, created_at');
  if (term) q1 = q1.ilike('email', `%${term}%`);
  const first = await q1.order('created_at', { ascending: false, nullsFirst: false }).limit(300);
  let tokens = first.data as TokenRow[] | null;
  if (first.error) {
    let q2 = supabase.from('mo_access_tokens').select('id, email, course_id, expires_at');
    if (term) q2 = q2.ilike('email', `%${term}%`);
    const second = await q2.order('id', { ascending: false }).limit(300);
    tokens = second.data as TokenRow[] | null;
  }
  if (!tokens || tokens.length === 0) return [];

  const courseIds = [...new Set(tokens.map((r) => r.course_id))];
  const { data: courses } = await supabase
    .from('mo_courses')
    .select('id, title_mn')
    .in('id', courseIds);

  const courseMap: Record<string, string> = {};
  (courses || []).forEach((c) => { courseMap[String(c.id)] = c.title_mn; });

  const now = new Date();
  return tokens.map((row) => ({
    id: String(row.id),
    email: row.email as string,
    courseId: String(row.course_id),
    courseName: courseMap[String(row.course_id)] || 'Тодорхойгүй',
    expiresAt: row.expires_at as string | null,
    createdAt: (row.created_at ?? null) as string | null,
    isLifetime: !row.expires_at,
    isExpired: row.expires_at ? new Date(row.expires_at) < now : false,
  }));
}

export async function grantCourseAccess(formData: {
  email: string;
  courseId: string;
  durationDays: number | null;
  sendEmail: boolean;
}) {
  await assertAdmin();
  const supabase = await createAdminClient();
  const { randomUUID } = await import('crypto');

  const email = formData.email.trim().toLowerCase();
  const { courseId, durationDays, sendEmail } = formData;

  // Expiry: null = lifetime, otherwise N days from now
  let expiresAt: string | null = null;
  if (durationDays && durationDays > 0) {
    const d = new Date();
    d.setDate(d.getDate() + durationDays);
    expiresAt = d.toISOString();
  }

  // If a token already exists for this user+course, update it (admin override)
  const { data: existing } = await supabase
    .from('mo_access_tokens')
    .select('id')
    .eq('email', email)
    .eq('course_id', courseId)
    .maybeSingle();

  let dbError: string | null = null;

  if (existing) {
    const { error } = await supabase
      .from('mo_access_tokens')
      .update({ expires_at: expiresAt, token: randomUUID() })
      .eq('id', existing.id);
    dbError = error?.message || null;
  } else {
    const { error } = await supabase.from('mo_access_tokens').insert({
      email,
      course_id: courseId,
      token: randomUUID(),
      expires_at: expiresAt,
    });
    dbError = error?.message || null;
  }

  if (dbError) return { error: dbError, updated: !!existing };

  // Optional welcome email via Brevo
  let emailError: string | null = null;
  if (sendEmail) {
    try {
      const { data: courseRow } = await supabase
        .from('mo_courses')
        .select('title_mn')
        .eq('id', courseId)
        .maybeSingle();
      const courseTitle = courseRow?.title_mn || 'сургалт';
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://mommyoffice.com';

      const brevoRes = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': process.env.BREVO_API_KEY || '',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: 'MommyOffice', email: 'noreply@mommyoffice.com' },
          to: [{ email }],
          subject: `MommyOffice — "${courseTitle}" сургалтад тавтай морил!`,
          htmlContent: `
            <div style="font-family:sans-serif;max-width:560px;margin:auto;background:#0f0f0f;color:#e5e5e5;border-radius:12px;overflow:hidden">
              <div style="background:#00B5AD;padding:28px 32px">
                <h1 style="margin:0;font-size:22px;color:#fff">MommyOffice</h1>
              </div>
              <div style="padding:32px">
                <h2 style="font-size:20px;margin:0 0 16px;color:#fff">Тавтай морил! 🎉</h2>
                <p style="margin:0 0 12px;color:#d1d5db;line-height:1.6">
                  Таны и-мэйл хаяг <strong style="color:#00B5AD">${email}</strong>-д
                  <strong style="color:#fff">"${courseTitle}"</strong> сургалтын эрх нэмэгдлээ.
                </p>
                ${expiresAt
                  ? `<p style="margin:0 0 24px;color:#d1d5db;line-height:1.6">Эрх дуусах огноо: <strong style="color:#f59e0b">${new Date(expiresAt).toLocaleDateString('mn-MN')}</strong></p>`
                  : `<p style="margin:0 0 24px;color:#d1d5db;line-height:1.6">Эрхийн хугацаа: <strong style="color:#10b981">Насан туршийн</strong></p>`
                }
                <a href="${siteUrl}/mn/access?email=${encodeURIComponent(email)}"
                   style="display:inline-block;background:#00B5AD;color:#fff;padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:700;font-size:15px">
                  Сургалт үзэх →
                </a>
                <p style="margin:20px 0 0;font-size:12px;color:#9ca3af;line-height:1.6">
                  Товч ажиллахгүй бол хөтөч рүүгээ энэ хаягийг бичнэ үү: <span style="color:#d1d5db">mommyoffice.com/mn/access</span>
                </p>
              </div>
            </div>
          `,
        }),
      });
      if (!brevoRes.ok) {
        // Surface Brevo's real reason (no secrets: only status + message text)
        const raw = await brevoRes.text().catch(() => '');
        let reason = raw.slice(0, 200);
        try {
          const j = JSON.parse(raw) as { message?: string };
          if (j?.message) reason = j.message;
        } catch { /* keep raw text */ }
        emailError = `Brevo ${brevoRes.status}: ${reason || 'тодорхойгүй алдаа'}`;
        console.error('[grantCourseAccess] Brevo send failed:', brevoRes.status, reason);
      }
    } catch (err) {
      // Email failure is non-fatal — access was already granted
      emailError = `Сүлжээний алдаа: ${err instanceof Error ? err.message : 'тодорхойгүй'}`;
      console.error('[grantCourseAccess] Brevo request threw:', err);
    }
  }

  return { error: null, updated: !!existing, emailError };
}

export async function revokeAccessGrant(tokenId: string) {
  await assertAdmin();
  const supabase = await createAdminClient();
  // Revoke = remove ALL access for this email+course, not just one row.
  // Duplicate tokens (old duplicate-poll race) and the mo_enrollments fallback
  // would otherwise keep the student enrolled.
  const { data: row, error: readErr } = await supabase
    .from('mo_access_tokens')
    .select('email, course_id')
    .eq('id', tokenId)
    .maybeSingle();
  if (readErr) return { error: readErr.message };
  if (!row) return { error: null }; // already gone

  const { error } = await supabase
    .from('mo_access_tokens')
    .delete()
    .eq('email', row.email)
    .eq('course_id', row.course_id);
  if (error) return { error: error.message };

  const { error: enrErr } = await supabase
    .from('mo_enrollments')
    .delete()
    .eq('email', row.email)
    .eq('course_id', String(row.course_id));
  return { error: enrErr?.message || null };
}

// ─── ORDER MANAGEMENT ─────────────────────────────────────────────────────────

/**
 * Hard-delete an order from mo_orders.
 * DOES NOT revoke mo_access_tokens — use revokeAccessGrant() for enrollment revocation.
 */
export async function deleteOrder(orderId: string): Promise<{ error: string | null }> {
  await assertAdmin();
  const supabase = await createAdminClient();
  const { error } = await supabase.from('mo_orders').delete().eq('id', orderId);
  return { error: error?.message || null };
}

/**
 * Update order status (e.g. 'pending' → 'paid' for manual reconciliation).
 * DOES NOT grant mo_access_tokens — use grantCourseAccess() for enrollment.
 */
export async function updateOrderStatus(
  orderId: string,
  status: 'paid' | 'pending' | 'refunded',
): Promise<{ error: string | null }> {
  await assertAdmin();
  const supabase = await createAdminClient();
  const { error } = await supabase
    .from('mo_orders')
    .update({ status })
    .eq('id', orderId);
  return { error: error?.message || null };
}
