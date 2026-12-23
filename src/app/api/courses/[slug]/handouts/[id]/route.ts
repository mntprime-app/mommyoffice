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
import { getCourseFeatures } from '@/lib/courseFeatures';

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

  if (!(await getCourseFeatures(supabase, course.id)).handouts) {
    return NextResponse.json({ error: 'Олдсонгүй' }, { status: 404, headers: NO_STORE });   // tab switched off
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

  // No `download` option here: Supabase echoes non-ASCII (Cyrillic) names percent-encoded.
  // Fetch the short-lived signed URL server-side and stream it with a proper RFC 5987
  // Content-Disposition so the saved file keeps its real Mongolian name.
  const { data: signed, error } = await supabase.storage
    .from('course-handouts')
    .createSignedUrl(String(h.storage_path), 60);
  if (error || !signed?.signedUrl) {
    return NextResponse.json({ error: 'Файл олдсонгүй' }, { status: 404, headers: NO_STORE });
  }
  const upstream = await fetch(signed.signedUrl);
  if (!upstream.ok || !upstream.body) {
    return NextResponse.json({ error: 'Файл олдсонгүй' }, { status: 404, headers: NO_STORE });
  }
  const name = String(h.file_name || 'handout').replace(/[\r\n"]/g, '');
  const ext = (name.split('.').pop() || '').replace(/[^a-z0-9]/gi, '');
  const ascii = (name.replace(/[^\x20-\x7E]/g, '_').replace(/_+/g, '_') || 'handout') + (/\.[a-z0-9]+$/i.test(name.replace(/[^\x20-\x7E]/g, '_')) || !ext ? '' : '.' + ext);
  const headers: Record<string, string> = {
    ...NO_STORE,
    'Content-Type': upstream.headers.get('content-type') || 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
  };
  const len = upstream.headers.get('content-length');
  if (len) headers['Content-Length'] = len;
  return new Response(upstream.body, { status: 200, headers });
}
