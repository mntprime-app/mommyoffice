/**
 * GET /api/courses/[slug]/notes — teacher notes (Тэмдэглэл) per lesson for an ENROLLED student.
 * Non-regression: new file, read-only. Fails closed: any error / missing table => no notes.
 * Returns { notes: { [lessonKey]: body } }.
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
  if (!course) return NextResponse.json({ notes: {} }, { headers: NO_STORE });
  if (!(await hasCourseAccess(supabase, course.id, email))) {
    return NextResponse.json({ error: 'Энэ сургалтад бүртгэлгүй байна' }, { status: 403, headers: NO_STORE });
  }
  try {
    if (!(await getCourseFeatures(supabase, course.id)).notes) return NextResponse.json({ notes: {} }, { headers: NO_STORE });
    const { data, error } = await supabase.from('mo_lesson_notes').select('lesson_key, body').eq('course_id', course.id);
    if (error) return NextResponse.json({ notes: {} }, { headers: NO_STORE });
    const notes: Record<string, string> = {};
    for (const n of data ?? []) notes[String(n.lesson_key)] = String(n.body);
    return NextResponse.json({ notes }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ notes: {} }, { headers: NO_STORE });
  }
}
