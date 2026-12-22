/**
 * Course Q&A (Асуулт & Хариулт)
 *
 *   GET    /api/courses/[slug]/discussion?lesson=KEY&cursor=ISO
 *   POST   /api/courses/[slug]/discussion   { body, displayName, lessonKey?, parentId? }
 *   DELETE /api/courses/[slug]/discussion?id=UUID     (student soft-deletes OWN post)
 *
 * Non-regression: new file. Touches no existing route, table or flow
 * (QPay, checkout, enrollment grants are not imported here).
 *
 * Guarantees:
 *   - 401 without mo_user_email cookie, 403 without active access to THIS course.
 *   - Mode 'off' (default / table missing / any error) => nothing is returned or accepted.
 *   - 'locked' => read-only. 'open' => students may post.
 *   - author_email is never returned. Body is plain text; links are rejected for students.
 *   - Soft delete only. The curriculum (course_outline_mn) is never touched.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import {
  resolveCourse, hasCourseAccess, getSessionEmail, getDiscussionMode,
  cleanText, containsLink, validDisplayName, cleanLessonKey, isRateLimited,
  toPublicPost,
} from '@/lib/discussion';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const PAGE_SIZE = 20;

type Ctx = { params: Promise<{ slug: string }> };

async function gate(req: NextRequest, slug: string) {
  const email = getSessionEmail(req);
  if (!email) return { error: NextResponse.json({ error: 'Нэвтрэх шаардлагатай' }, { status: 401, headers: NO_STORE }) } as const;

  const supabase = await createAdminClient();
  const course = await resolveCourse(supabase, slug);
  if (!course) return { error: NextResponse.json({ error: 'Сургалт олдсонгүй' }, { status: 404, headers: NO_STORE }) } as const;

  if (!(await hasCourseAccess(supabase, course.id, email))) {
    return { error: NextResponse.json({ error: 'Энэ сургалтад бүртгэлгүй байна' }, { status: 403, headers: NO_STORE }) } as const;
  }
  const mode = await getDiscussionMode(supabase, course.id);
  return { supabase, course, email, mode } as const;
}

// ── GET ──────────────────────────────────────────────────────────────────────
export async function GET(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  const g = await gate(req, slug);
  if ('error' in g) return g.error;
  const { supabase, course, email, mode } = g;

  // Fail closed: off => behave as if the feature does not exist.
  if (mode === 'off') return NextResponse.json({ mode: 'off', posts: [], hasMore: false }, { headers: NO_STORE });

  // Lightweight probe used by the player to decide whether to show the Q&A tab.
  if (req.nextUrl.searchParams.get('meta') === '1') {
    return NextResponse.json({ mode }, { headers: NO_STORE });
  }

  const lesson = cleanLessonKey(req.nextUrl.searchParams.get('lesson'));
  const cursor = req.nextUrl.searchParams.get('cursor');

  try {
    let q = supabase
      .from('mo_discussion_posts')
      .select('id, parent_id, lesson_key, display_name, body, is_instructor, created_at, author_email')
      .eq('course_id', course.id)
      .eq('status', 'visible')
      .is('parent_id', null)
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE + 1);
    if (lesson) q = q.eq('lesson_key', lesson);
    if (cursor && !Number.isNaN(Date.parse(cursor))) q = q.lt('created_at', cursor);

    const { data: threads, error } = await q;
    if (error) return NextResponse.json({ mode: 'off', posts: [], hasMore: false }, { headers: NO_STORE });

    const rows = threads ?? [];
    const hasMore = rows.length > PAGE_SIZE;
    const page = rows.slice(0, PAGE_SIZE);

    let replies: typeof rows = [];
    if (page.length > 0) {
      const { data: r } = await supabase
        .from('mo_discussion_posts')
        .select('id, parent_id, lesson_key, display_name, body, is_instructor, created_at, author_email')
        .eq('course_id', course.id)
        .eq('status', 'visible')
        .in('parent_id', page.map((t) => t.id))
        .order('created_at', { ascending: true });
      replies = r ?? [];
    }

    return NextResponse.json({
      mode,
      posts: [...page, ...replies].map((row) => toPublicPost(row, email)),
      hasMore,
      nextCursor: hasMore ? page[page.length - 1].created_at : null,
    }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ mode: 'off', posts: [], hasMore: false }, { headers: NO_STORE });
  }
}

// ── POST ─────────────────────────────────────────────────────────────────────
export async function POST(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  const g = await gate(req, slug);
  if ('error' in g) return g.error;
  const { supabase, course, email, mode } = g;

  if (mode === 'off') return NextResponse.json({ error: 'Идэвхгүй байна' }, { status: 403, headers: NO_STORE });
  if (mode === 'locked') return NextResponse.json({ error: 'Одоогоор шинэ бичлэг нэмэх боломжгүй' }, { status: 403, headers: NO_STORE });

  let payload: { body?: unknown; displayName?: unknown; lessonKey?: unknown; parentId?: unknown };
  try { payload = await req.json(); }
  catch { return NextResponse.json({ error: 'Буруу хүсэлт' }, { status: 400, headers: NO_STORE }); }

  const body = cleanText(payload.body, 1500);
  const displayName = cleanText(payload.displayName, 40);

  if (body.length < 1) return NextResponse.json({ error: 'Агуулга хоосон байна' }, { status: 400, headers: NO_STORE });
  if (!validDisplayName(displayName)) {
    return NextResponse.json({ error: 'Нэр 2–40 тэмдэгт байх ёстой (и-мэйл, холбоос болохгүй)' }, { status: 400, headers: NO_STORE });
  }
  if (containsLink(body)) {
    return NextResponse.json({ error: 'Холбоос (линк) оруулахыг зөвшөөрөхгүй' }, { status: 400, headers: NO_STORE });
  }

  // Reply target: must be a visible TOP-LEVEL post in the same course (one reply level only)
  let parentId: string | null = null;
  let lessonKey = cleanLessonKey(payload.lessonKey);
  if (payload.parentId) {
    const pid = String(payload.parentId);
    if (!/^[0-9a-f-]{36}$/i.test(pid)) return NextResponse.json({ error: 'Буруу хүсэлт' }, { status: 400, headers: NO_STORE });
    const { data: parent } = await supabase
      .from('mo_discussion_posts')
      .select('id, lesson_key, parent_id')
      .eq('id', pid)
      .eq('course_id', course.id)
      .eq('status', 'visible')
      .maybeSingle();
    if (!parent || parent.parent_id) {
      return NextResponse.json({ error: 'Хариулах бичлэг олдсонгүй' }, { status: 404, headers: NO_STORE });
    }
    parentId = parent.id;
    lessonKey = parent.lesson_key ?? null;
  }

  // DB-backed rate limit: 5 posts / 10 minutes per email
  if (await isRateLimited(supabase, email)) {
    return NextResponse.json({ error: 'Хэт олон бичлэг. Түр хүлээгээд дахин оролдоно уу.' }, { status: 429, headers: NO_STORE });
  }

  const { data: inserted, error } = await supabase
    .from('mo_discussion_posts')
    .insert({
      course_id: course.id,
      lesson_key: lessonKey,
      parent_id: parentId,
      author_email: email,
      display_name: displayName,
      is_instructor: false, // students can never self-assign the badge
      body,
    })
    .select('id, parent_id, lesson_key, display_name, body, is_instructor, created_at, author_email')
    .single();

  if (error || !inserted) {
    return NextResponse.json({ error: 'Хадгалахад алдаа гарлаа' }, { status: 500, headers: NO_STORE });
  }
  return NextResponse.json({ post: toPublicPost(inserted, email) }, { status: 201, headers: NO_STORE });
}

// ── DELETE (own post, soft) ──────────────────────────────────────────────────
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  const g = await gate(req, slug);
  if ('error' in g) return g.error;
  const { supabase, course, email, mode } = g;

  if (mode === 'off') return NextResponse.json({ error: 'Идэвхгүй байна' }, { status: 403, headers: NO_STORE });

  const id = req.nextUrl.searchParams.get('id') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Буруу хүсэлт' }, { status: 400, headers: NO_STORE });

  const { data, error } = await supabase
    .from('mo_discussion_posts')
    .update({ status: 'deleted', deleted_at: new Date().toISOString(), deleted_by: 'student' })
    .eq('id', id)
    .eq('course_id', course.id)
    .eq('author_email', email)       // only the author
    .eq('is_instructor', false)
    .eq('status', 'visible')
    .select('id');

  if (error || !data || data.length === 0) {
    return NextResponse.json({ error: 'Олдсонгүй' }, { status: 404, headers: NO_STORE });
  }
  return NextResponse.json({ success: true }, { headers: NO_STORE });
}
