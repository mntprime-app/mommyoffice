-- Per-course visibility switches for the /learn tabs (Гарын авлага, Тэмдэглэл, Хичээлийн тайлбар).
-- ADDITIVE: one new table. Q&A keeps using mo_discussion_settings (Off/Open/Locked).
-- No row = everything ON (current behaviour). Rollback: drop table if exists mo_course_features;
create table if not exists mo_course_features (
  course_id        text primary key,
  handouts_enabled boolean not null default true,
  notes_enabled    boolean not null default true,
  overview_enabled boolean not null default true,
  updated_at       timestamptz not null default now()
);
alter table mo_course_features enable row level security;
revoke all on mo_course_features from anon, authenticated;
