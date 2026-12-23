/**
 * GET /api/courses/[slug]/features — which /learn tabs the teacher has switched on.
 * Non-regression: new file, read-only. Enrolled students only. Defaults to all ON on any error.
 */
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { resolveCourse, hasCourseAccess, getSessionEmail } from '@/lib/discussion';
import { getCourseFeatures, ALL_ON } from '@/lib/courseFeatures';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'private, no-store' };

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const email = getSessionEmail(req);
  if (!email) return NextResponse.json({ error: 'Нэвтрэх шаардлагатай' }, { status: 401, headers: NO_STORE });
  const supabase = await createAdminClient();
  const course = await resolveCourse(supabase, slug);
  if (!course) return NextResponse.json(ALL_ON, { headers: NO_STORE });
  if (!(await hasCourseAccess(supabase, course.id, email))) {
    return NextResponse.json({ error: 'Энэ сургалтад бүртгэлгүй байна' }, { status: 403, headers: NO_STORE });
  }
  return NextResponse.json(await getCourseFeatures(supabase, course.id), { headers: NO_STORE });
}
