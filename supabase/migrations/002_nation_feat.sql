-- Миграция 002: поля «народ» и «подвиг кратко» для историй сообщества.
-- Выполни один раз в Supabase → SQL Editor. Безопасно запускать повторно.
alter table public.biography_submissions
  add column if not exists nation text check (nation is null or char_length(nation) <= 60),
  add column if not exists feat   text check (feat   is null or char_length(feat)   <= 400);
