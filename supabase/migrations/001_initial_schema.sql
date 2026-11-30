-- Герои Дагестана: PostgreSQL + Supabase Auth + RLS + Storage + Realtime
create extension if not exists pgcrypto;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_site_admin()
returns boolean language sql stable security definer
set search_path = public, auth
as $$ select exists(select 1 from public.admin_users where user_id = auth.uid()); $$;
revoke all on function public.is_site_admin() from public;
grant execute on function public.is_site_admin() to anon, authenticated;

create table if not exists public.biography_submissions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  region text not null check (char_length(region) between 2 and 100),
  place text not null check (char_length(place) between 2 and 120),
  bio text not null check (char_length(bio) between 80 and 5000),
  source_url text,
  photo_path text,
  latitude double precision,
  longitude double precision,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  constraint valid_coordinates check (
    (latitude is null and longitude is null) or
    (latitude between -90 and 90 and longitude between -180 and 180)
  )
);

alter table public.admin_users enable row level security;
alter table public.biography_submissions enable row level security;
revoke all on public.admin_users from anon, authenticated;
grant select, insert on public.biography_submissions to anon, authenticated;
grant update, delete on public.biography_submissions to authenticated;

create policy "public can submit biography" on public.biography_submissions
for insert to anon, authenticated
with check (status = 'pending' and reviewed_at is null and reviewed_by is null);
create policy "public can read approved biographies" on public.biography_submissions
for select to anon, authenticated using (status = 'approved');
create policy "admins can read all submissions" on public.biography_submissions
for select to authenticated using (public.is_site_admin());
create policy "admins can review submissions" on public.biography_submissions
for update to authenticated using (public.is_site_admin())
with check (public.is_site_admin());
create policy "admins can delete submissions" on public.biography_submissions
for delete to authenticated using (public.is_site_admin());

-- Публичное хранилище изображений: загрузка ограничена типами и размером на уровне bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('biography-photos','biography-photos',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true, file_size_limit=5242880,
  allowed_mime_types=array['image/jpeg','image/png','image/webp'];
create policy "visitors can upload biography photos" on storage.objects
for insert to anon, authenticated with check (bucket_id = 'biography-photos');
create policy "admins can delete biography photos" on storage.objects
for delete to authenticated using (bucket_id = 'biography-photos' and public.is_site_admin());

-- Realtime: включить события INSERT/UPDATE для biography_submissions.
alter publication supabase_realtime add table public.biography_submissions;
