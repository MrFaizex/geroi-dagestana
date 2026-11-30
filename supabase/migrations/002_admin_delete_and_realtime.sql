-- Дополнительная миграция: realtime-события удаления и поддержка админской модерации.
-- Политика DELETE уже создаётся в 001_initial_schema.sql:
-- admins can delete submissions. Здесь гарантируем полную строку в DELETE-событиях.
alter table public.biography_submissions replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'biography_submissions'
  ) then
    alter publication supabase_realtime add table public.biography_submissions;
  end if;
end
$$;
