/**
 * GET /api/courses/[slug]/handouts/[id] — open / download one handout.
 *
 * Re-verifies the session cookie + active access to THIS course on every request,
 * then 302-redirects to a 60-second signed URL (files, private bucket) or the
 * https link. Storage paths are never exposed to the browser.
 *
 * Non-regression: new file. Read-only.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { resolveCourse, hasCourseAccess, getSessionEmail } from '@/lib/discussion';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'private, no-store' };

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string; id: string }> },
) {
  const { slug, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Буруу хүсэлт' }, { status: 400, headers: NO_STORE });

  const email = getSessionEmail(req);
  if (!email) return NextResponse.json({ error: 'Нэвтрэх шаардлагатай' }, { status: 401, headers: NO_STORE });

  const supabase = await createAdminClient();
  const course = await resolveCourse(supabase, slug);
  if (!course) return NextResponse.json({ error: 'Олдсонгүй' }, { status: 404, headers: NO_STORE });
  if (!(await hasCourseAccess(supabase, course.id, email))) {
    return NextResponse.json({ error: 'Энэ сургалтад бүртгэлгүй байна' }, { status: 403, headers: NO_STORE });
  }

  const { data: h } = await supabase
    .from('mo_course_handouts')
    .select('kind, storage_path, url, file_name')
    .eq('id', id)
    .eq('course_id', course.id)   // handout must belong to THIS course
    .eq('is_active', true)
    .maybeSingle();
  if (!h) return NextResponse.json({ error: 'Олдсонгүй' }, { status: 404, headers: NO_STORE });

  if (h.kind === 'link') {
    const url = String(h.url ?? '');
    if (!/^https:\/\//i.test(url)) return NextResponse.json({ error: 'Олдсонгүй' }, { status: 404, headers: NO_STORE });
    return NextResponse.redirect(url, { status: 302, headers: NO_STORE });
  }

  const { data: signed, error } = await supabase.storage
    .from('course-handouts')
    .createSignedUrl(String(h.storage_path), 60, { download: String(h.file_name || 'handout') });
  if (error || !signed?.signedUrl) {
    return NextResponse.json({ error: 'Файл олдсонгүй' }, { status: 404, headers: NO_STORE });
  }
  return NextResponse.redirect(signed.signedUrl, { status: 302, headers: NO_STORE });
}
