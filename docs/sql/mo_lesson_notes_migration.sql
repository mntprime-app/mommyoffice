-- Teacher notes (Тэмдэглэл) per lesson. ADDITIVE: one new table, nothing existing is touched.
-- Rollback: drop table if exists mo_lesson_notes;
create table if not exists mo_lesson_notes (
  course_id  text not null,
  lesson_key text not null,
  body       text not null check (char_length(body) between 1 and 8000),
  updated_at timestamptz not null default now(),
  primary key (course_id, lesson_key)
);
alter table mo_lesson_notes enable row level security;
revoke all on mo_lesson_notes from anon, authenticated;
