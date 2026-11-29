-- =====================================================================
--  Mavjud Supabase bazasini yangilash (Updates & Migrations)
--  Supabase -> SQL Editor -> New query -> ushbu faylni qo'ying -> Run
--  (Qayta ishga tushirish 100% xavfsiz — mavjud ma'lumotlar o'chirilmaydi.)
-- =====================================================================

-- 1. Ustozlar va davomat jadvaliga sana massivini (log_dates) qo'shish
alter table public.attendance add column if not exists log_dates text[] not null default '{}';

-- 2. Guruhlarga har ikki bo'limdagi ustozlarni biriktirish uchun teacher_id ni text qilish
alter table public.groups drop constraint if exists groups_teacher_id_fkey;
alter table public.groups alter column teacher_id type text using teacher_id::text;

-- 3. Yangiliklar va e'lonlar jadvali (mavjud bo'lmasa yaratiladi)
create table if not exists public.news (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  kind text not null default 'news' check (kind in ('news', 'announcement')),
  body text not null default '',
  published_at date not null default (now() at time zone 'Asia/Tashkent')::date,
  image text,
  video_url text,
  active boolean not null default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists news_published_idx on public.news (published_at desc, created_at desc);
alter table public.news enable row level security;
drop policy if exists "public read" on public.news;
drop policy if exists "admin write" on public.news;
create policy "public read"  on public.news for select using (active or public.is_admin());
create policy "admin write"  on public.news for all using (public.is_admin()) with check (public.is_admin());

-- 4. check_attendance funksiyasini yangilash:
--    - O'quvchining bir nechta kurslari bo'yicha davomatlarini qaytaradi
--    - Har bir darsning aniq sanasini (log_dates) ham qaytaradi
drop function if exists public.check_attendance(text, text);
create or replace function public.check_attendance(p_code text, p_type text)
returns table (code text, type text, name text, course_id text, grp text, log smallint[], log_dates text[])
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if p_type = 'student' then
    return query
      select s.code, 'student'::text, s.full_name, g.course_id, g.name,
        coalesce((select array_agg(m.status order by m.day) from public.marks m
                  where m.group_id = g.id and m.student_id = s.id), '{}'::smallint[]),
        coalesce((select array_agg(m.day::text order by m.day) from public.marks m
                  where m.group_id = g.id and m.student_id = s.id), '{}'::text[])
      from public.students s
      join public.group_students gs on gs.student_id = s.id
      join public.groups g on g.id = gs.group_id
      where s.code = upper(trim(p_code))
      order by (g.status = 'active') desc, g.start_date desc;
    if found then return; end if;
  end if;
  return query
    select a.code, a.type, a.name, a.course_id, a.grp, a.log, coalesce(a.log_dates, '{}'::text[])
    from public.attendance a
    where a.code = upper(trim(p_code)) and a.type = p_type
    limit 1;
end $$;
grant execute on function public.check_attendance(text, text) to anon, authenticated;
