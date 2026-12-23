/**
 * GET /api/courses/[slug]/handouts — list Гарын авлага for an ENROLLED student.
 *
 * Non-regression: new file. Read-only. Never returns storage paths or raw URLs;
 * students download through /api/courses/[slug]/handouts/[id] which re-checks access.
 * Fails closed: any error / missing table => empty list.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { resolveCourse, hasCourseAccess, getSessionEmail } from '@/lib/discussion';
import { getCourseFeatures } from '@/lib/courseFeatures';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'private, no-store' };

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const email = getSessionEmail(req);
  if (!email) return NextResponse.json({ error: 'Нэвтрэх шаардлагатай' }, { status: 401, headers: NO_STORE });

  const supabase = await createAdminClient();
  const course = await resolveCourse(supabase, slug);
  if (!course) return NextResponse.json({ handouts: [] }, { headers: NO_STORE });
  if (!(await hasCourseAccess(supabase, course.id, email))) {
    return NextResponse.json({ error: 'Энэ сургалтад бүртгэлгүй байна' }, { status: 403, headers: NO_STORE });
  }

  try {
    if (!(await getCourseFeatures(supabase, course.id)).handouts) {
      return NextResponse.json({ handouts: [] }, { headers: NO_STORE });   // teacher switched the tab off
    }
    const { data, error } = await supabase
      .from('mo_course_handouts')
      .select('id, title, kind, file_name, file_size')
      .eq('course_id', course.id)
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) return NextResponse.json({ handouts: [] }, { headers: NO_STORE });

    return NextResponse.json({
      handouts: (data ?? []).map((h) => ({
        id: h.id as string,
        title: h.title as string,
        kind: h.kind as 'file' | 'link',
        fileName: (h.file_name as string | null) ?? null,
        fileSize: (h.file_size as number | null) ?? null,
      })),
    }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ handouts: [] }, { headers: NO_STORE });
  }
}
