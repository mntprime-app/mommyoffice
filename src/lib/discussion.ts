/**
 * Course Q&A + Гарын авлага — shared SERVER helpers (S66).
 *
 * Non-regression: this file is new. It does not modify any existing module and
 * only READS mo_courses / mo_access_tokens / mo_enrollments (never writes them).
 *
 * Security model (see docs/sql/mo_course_discussion_handouts_migration.sql):
 *   - Identity = HTTP-only `mo_user_email` cookie set by /api/auth/verify-code.
 *   - Entitlement = non-expired mo_access_tokens row, or mo_enrollments fallback
 *     (identical to the /learn page gate).
 *   - New tables have RLS enabled with NO policies; only the service role reads them.
 *   - Everything fails CLOSED: any DB error => feature treated as off / denied.
 */

import { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';

export type DiscussionMode = 'off' | 'open' | 'locked';

export type AdminClient = Awaited<ReturnType<typeof createAdminClient>>;

export interface CourseRef {
  id: string;
}

/** Resolve a published course slug → id. Returns null if not found / error. */
export async function resolveCourse(supabase: AdminClient, slug: string): Promise<CourseRef | null> {
  try {
    const { data } = await supabase
      .from('mo_courses')
      .select('id')
      .eq('slug', slug)
      .eq('is_published', true)
      .maybeSingle();
    return data ? { id: String(data.id) } : null;
  } catch {
    return null;
  }
}

/** Same rule as the /learn page gate. Fails closed. */
export async function hasCourseAccess(supabase: AdminClient, courseId: string, email: string): Promise<boolean> {
  try {
    const now = new Date().toISOString();
    const { data: token } = await supabase
      .from('mo_access_tokens')
      .select('id')
      .eq('course_id', courseId)
      .eq('email', email)
      .or(`expires_at.is.null,expires_at.gt.${now}`)
      .limit(1)
      .maybeSingle();
    if (token) return true;

    const { data: enrollment } = await supabase
      .from('mo_enrollments')
      .select('id')
      .eq('course_id', courseId)
      .eq('email', email)
      .maybeSingle();
    return !!enrollment;
  } catch {
    return false;
  }
}

/** Read the session cookie (already HTTP-only, set after OTP verification). */
export function getSessionEmail(req: NextRequest): string | null {
  const v = req.cookies.get('mo_user_email')?.value?.trim().toLowerCase();
  return v && v.includes('@') ? v : null;
}

/** Discussion mode for a course. Missing row / missing table / any error => 'off'. */
export async function getDiscussionMode(supabase: AdminClient, courseId: string): Promise<DiscussionMode> {
  try {
    const { data, error } = await supabase
      .from('mo_discussion_settings')
      .select('mode')
      .eq('course_id', courseId)
      .maybeSingle();
    if (error || !data) return 'off';
    return data.mode === 'open' || data.mode === 'locked' ? data.mode : 'off';
  } catch {
    return 'off';
  }
}

// ── Input sanitising (plain text only) ───────────────────────────────────────

/** Strip control chars, collapse excessive blank lines, trim. Output is PLAIN TEXT
 *  and is always rendered by React as text nodes — never as HTML. */
export function cleanText(raw: unknown, max: number): string {
  return String(raw ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

/** v1 policy: students may not post links. Catches URLs, www., and bare domains. */
const LINK_RE = new RegExp(
  [
    'https?:\\/\\/',
    'www\\.',
    '\\b(?:t\\.me|wa\\.me|bit\\.ly|goo\\.gl|tinyurl\\.com|youtu\\.be|fb\\.me|m\\.me)\\b',
    '\\b[a-z0-9][a-z0-9-]{1,62}\\.(?:com|mn|net|org|io|me|co|ly|app|xyz|info|biz|link|site|online|top|cc|tk|ru|cn|shop|store|club|live|gl|us|uk)\\b',
  ].join('|'),
  'i',
);

export function containsLink(text: string): boolean {
  return LINK_RE.test(text);
}

/** Display names are public: no emails, no links, 2–40 chars. */
export function validDisplayName(name: string): boolean {
  if (name.length < 2 || name.length > 40) return false;
  if (name.includes('@')) return false;
  if (containsLink(name)) return false;
  return true;
}

/** lesson_key is only a filter token; constrain charset + length. */
export function cleanLessonKey(raw: unknown): string | null {
  const v = String(raw ?? '').trim();
  if (!v) return null;
  return /^[A-Za-z0-9_.:-]{1,120}$/.test(v) ? v : null;
}

/** DB-backed rate limit: max `limit` posts per `windowMs` per email. Fails CLOSED. */
export async function isRateLimited(
  supabase: AdminClient,
  email: string,
  limit = 5,
  windowMs = 10 * 60 * 1000,
): Promise<boolean> {
  try {
    const since = new Date(Date.now() - windowMs).toISOString();
    const { count, error } = await supabase
      .from('mo_discussion_posts')
      .select('id', { count: 'exact', head: true })
      .eq('author_email', email)
      .gte('created_at', since);
    if (error) return true;
    return (count ?? 0) >= limit;
  } catch {
    return true;
  }
}

// ── Public (student-facing) post shape — NEVER includes author_email ─────────

export interface PublicPost {
  id: string;
  parentId: string | null;
  lessonKey: string | null;
  displayName: string;
  body: string;
  isInstructor: boolean;
  createdAt: string;
  mine: boolean;
}

export function toPublicPost(
  row: {
    id: string; parent_id: string | null; lesson_key: string | null;
    display_name: string; body: string; is_instructor: boolean;
    created_at: string; author_email: string;
  },
  viewerEmail: string,
): PublicPost {
  return {
    id: row.id,
    parentId: row.parent_id,
    lessonKey: row.lesson_key,
    displayName: row.display_name,
    body: row.body,
    isInstructor: row.is_instructor,
    createdAt: row.created_at,
    mine: row.author_email === viewerEmail,
  };
}
