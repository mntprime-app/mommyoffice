-- ============================================================
-- MommyOffice — Course Q&A (Discussion) + Гарын авлага (Handouts)
-- Session 66 — 2026-12-22
--
-- ADDITIVE ONLY. Creates 3 new tables + 1 private storage bucket.
-- Does NOT alter or reference: mo_courses, mo_access_tokens,
-- mo_enrollments, mo_orders, mo_users, mo_business_settings.
-- (course_id is plain TEXT with no FK on purpose: the live id type of
--  mo_courses.id differs between environments, and a FK would risk a
--  type mismatch. All access checks happen server-side.)
--
-- SECURITY MODEL
--   * RLS enabled on every table with NO policies  => anon/authenticated
--     keys can read/write NOTHING. Only the server (service role) can.
--   * Identity = HTTP-only mo_user_email cookie, checked in API routes
--     against mo_access_tokens / mo_enrollments.
--   * author_email is stored but NEVER returned by any API.
--
-- ROLLBACK (safe, nothing else depends on these):
--   drop table if exists mo_discussion_posts;
--   drop table if exists mo_discussion_settings;
--   drop table if exists mo_course_handouts;
--   delete from storage.objects where bucket_id = 'course-handouts';
--   delete from storage.buckets where id = 'course-handouts';
--
-- The app FAILS CLOSED: if any of these tables is missing the Q&A /
-- handout tabs simply do not render. Default mode is 'off', so running
-- this migration changes nothing visible for any course.
--
-- Run once: Supabase Dashboard → SQL Editor. Review line by line first.
-- ============================================================

-- 1. Per-course discussion mode (no row = 'off')
create table if not exists mo_discussion_settings (
  course_id   text primary key,
  mode        text not null default 'off' check (mode in ('off', 'open', 'locked')),
  updated_at  timestamptz not null default now()
);

-- 2. Posts (top-level questions + one level of replies)
create table if not exists mo_discussion_posts (
  id            uuid primary key default gen_random_uuid(),
  course_id     text not null,
  lesson_key    text,                                  -- stream_id / youtube_id / 'idx-N'; null = course-wide
  parent_id     uuid references mo_discussion_posts(id) on delete cascade,
  author_email  text not null,                         -- never exposed by the API
  display_name  text not null check (char_length(display_name) between 2 and 40),
  is_instructor boolean not null default false,        -- true = "MommyOffice баг" badge
  body          text not null check (char_length(body) between 1 and 1500),
  status        text not null default 'visible' check (status in ('visible', 'deleted')),
  created_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  deleted_by    text                                   -- 'admin' | 'student'
);

create index if not exists mo_disc_posts_course_idx
  on mo_discussion_posts (course_id, status, created_at desc);
create index if not exists mo_disc_posts_parent_idx
  on mo_discussion_posts (parent_id);
create index if not exists mo_disc_posts_author_idx
  on mo_discussion_posts (author_email, created_at desc);   -- DB-backed rate limit

-- 3. Handouts (Гарын авлага) — files in private bucket, or external links
create table if not exists mo_course_handouts (
  id            uuid primary key default gen_random_uuid(),
  course_id     text not null,
  title         text not null check (char_length(title) between 1 and 120),
  kind          text not null check (kind in ('file', 'link')),
  storage_path  text,                                  -- kind = 'file'
  url           text,                                  -- kind = 'link' (https only, enforced by app)
  file_name     text,
  file_size     bigint,
  mime_type     text,
  is_active     boolean not null default true,
  sort_order    integer not null default 0,
  created_at    timestamptz not null default now(),
  check ((kind = 'file' and storage_path is not null) or (kind = 'link' and url is not null))
);

create index if not exists mo_course_handouts_course_idx
  on mo_course_handouts (course_id, is_active, sort_order, created_at);

-- 4. RLS: enabled, deliberately NO policies (deny-all for anon/authenticated)
alter table mo_discussion_settings enable row level security;
alter table mo_discussion_posts    enable row level security;
alter table mo_course_handouts     enable row level security;

revoke all on mo_discussion_settings from anon, authenticated;
revoke all on mo_discussion_posts    from anon, authenticated;
revoke all on mo_course_handouts     from anon, authenticated;

-- 5. Private storage bucket for handout files (25 MB per file)
--    public = false  => files are only reachable through short-lived signed
--    URLs that the server issues AFTER the enrollment check.
insert into storage.buckets (id, name, public, file_size_limit)
values ('course-handouts', 'course-handouts', false, 26214400)
on conflict (id) do nothing;
