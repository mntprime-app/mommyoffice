/**
 * Per-course visibility switches for /learn tabs (S66). SERVER helper.
 * Defaults to ALL ON when the table/row is missing or any error occurs, so the
 * feature never hides content by accident (the switches only ever turn things OFF).
 * Reads only mo_course_features (new table).
 */
import type { AdminClient } from '@/lib/discussion';

export interface CourseFeatures { handouts: boolean; notes: boolean; overview: boolean }
export const ALL_ON: CourseFeatures = { handouts: true, notes: true, overview: true };

export async function getCourseFeatures(supabase: AdminClient, courseId: string): Promise<CourseFeatures> {
  try {
    const { data, error } = await supabase
      .from('mo_course_features')
      .select('handouts_enabled, notes_enabled, overview_enabled')
      .eq('course_id', String(courseId))
      .maybeSingle();
    if (error || !data) return ALL_ON;
    return {
      handouts: data.handouts_enabled !== false,
      notes: data.notes_enabled !== false,
      overview: data.overview_enabled !== false,
    };
  } catch {
    return ALL_ON;
  }
}
