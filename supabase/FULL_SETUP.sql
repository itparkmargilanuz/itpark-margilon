-- =====================================================================
--  IT Park Marg'ilon — TO'LIQ VA BIR MARTALIK O'RNATISH (FULL SETUP)
--  Supabase → SQL Editor → New query → ushbu faylni to'liq qo'ying → Run
--  (Qayta ishga tushirish 100% xavfsiz: mavjud ma'lumotlar o'chirilmaydi.)
-- =====================================================================

-- ---------- 1. ADMINLAR ----------
create table if not exists public.admins (
  email text primary key,
  created_at timestamptz default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where lower(email) = lower(auth.jwt() ->> 'email'));
$$;

-- ---------- 2. SOZLAMALAR ----------
create table if not exists public.settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz default now()
);

-- ---------- 3. KURSLAR ----------
create table if not exists public.courses (
  id text primary key,
  title text not null,
  cat text not null default 'it' check (cat in ('it','lang','exam')),
  icon text default 'code',
  color text default '#10b981',
  soft text default '#e3f7ee',
  level text, duration text, price text, lessons text,
  description text,
  tags text[] default '{}',
  image text,
  sort int default 0,
  active boolean default true,
  created_at timestamptz default now()
);

-- ---------- 4. USTOZLAR ----------
create table if not exists public.teachers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  photo text, role text, exp text, note text,
  course_id text references public.courses(id) on delete set null,
  sort int default 0,
  active boolean default true,
  created_at timestamptz default now()
);

-- ---------- 5. DAVOMAT (Ustozlar va eski kodlar) ----------
create table if not exists public.attendance (
  code text primary key,
  type text not null default 'student' check (type in ('student','teacher')),
  name text not null,
  course_id text references public.courses(id) on delete set null,
  grp text,
  log smallint[] not null default '{}',
  log_dates text[] not null default '{}',
  updated_at timestamptz default now()
);
alter table public.attendance add column if not exists log_dates text[] not null default '{}';

-- ---------- 6. ARIZALAR ----------
create table if not exists public.leads (
  id bigint generated always as identity primary key,
  type text not null default 'message' check (type in ('enroll','message','teacher')),
  name text not null check (char_length(name) between 1 and 120),
  phone text not null check (char_length(phone) between 5 and 30),
  course text, time text,
  message text check (char_length(coalesce(message,'')) <= 2000),
  status text not null default 'new' check (status in ('new','contacted','done','rejected')),
  created_at timestamptz default now()
);
create index if not exists leads_created_idx on public.leads (created_at);

-- ---------- 7. TASHRIFLAR ----------
create table if not exists public.visits (
  id bigint generated always as identity primary key,
  visitor_id text not null check (char_length(visitor_id) <= 64),
  path text check (char_length(coalesce(path,'')) <= 300),
  referrer text check (char_length(coalesce(referrer,'')) <= 300),
  device text check (device in ('mobile','tablet','desktop')),
  created_at timestamptz default now()
);
create index if not exists visits_created_idx on public.visits (created_at);

-- ---------- 8. SERTIFIKATLAR ----------
create table if not exists public.certificates (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default lpad((floor(random() * 90000000) + 10000000)::bigint::text, 8, '0'),
  full_name text not null check (char_length(full_name) between 2 and 120),
  course text not null check (char_length(course) between 1 and 160),
  issued_at date not null default (now() at time zone 'Asia/Tashkent')::date,
  revoked boolean not null default false,
  status text not null default 'active',
  student_id uuid,
  group_id uuid,
  attendance_pct smallint,
  approved_at timestamptz,
  created_at timestamptz default now()
);
create index if not exists certificates_created_idx on public.certificates (created_at desc);
alter table public.certificates add column if not exists status text not null default 'active';
alter table public.certificates add column if not exists student_id uuid;
alter table public.certificates add column if not exists group_id uuid;
alter table public.certificates add column if not exists attendance_pct smallint;
alter table public.certificates add column if not exists approved_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'certificates_status_chk') then
    alter table public.certificates add constraint certificates_status_chk check (status in ('pending', 'active'));
  end if;
end $$;
create unique index if not exists certificates_group_student_uq on public.certificates (group_id, student_id);

-- ---------- 9. CRM: O'QUVCHILAR, GURUHLAR VA DAVOMAT ----------
create sequence if not exists public.student_code_seq start 2001;

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('MG-' || nextval('public.student_code_seq')),
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone text check (char_length(coalesce(phone, '')) <= 30),
  parent_phone text check (char_length(coalesce(parent_phone, '')) <= 30),
  birth_date date,
  note text check (char_length(coalesce(note, '')) <= 1000),
  lead_id bigint references public.leads(id) on delete set null,
  created_at timestamptz default now()
);
create index if not exists students_created_idx on public.students (created_at desc);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  course_id text references public.courses(id) on delete set null,
  teacher_id text,
  start_date date not null,
  end_date date not null,
  days smallint[] not null default '{1,3,5}',
  time text,
  room text,
  status text not null default 'active' check (status in ('active', 'finished')),
  finished_at timestamptz,
  created_at timestamptz default now(),
  constraint groups_dates_chk check (end_date >= start_date)
);
alter table public.groups drop constraint if exists groups_teacher_id_fkey;
alter table public.groups alter column teacher_id type text using teacher_id::text;
create index if not exists groups_status_idx on public.groups (status, end_date);

create table if not exists public.group_students (
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  joined_at date not null default (now() at time zone 'Asia/Tashkent')::date,
  primary key (group_id, student_id)
);
create index if not exists group_students_student_idx on public.group_students (student_id);

create table if not exists public.marks (
  group_id uuid not null,
  student_id uuid not null,
  day date not null,
  status smallint not null check (status in (0, 1, 2)),
  updated_at timestamptz default now(),
  primary key (group_id, student_id, day),
  foreign key (group_id, student_id) references public.group_students (group_id, student_id) on delete cascade
);

-- ---------- 10. YANGILIKLAR VA E'LONLAR ----------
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

-- ---------- 11. XAVFSIZLIK (Row Level Security) ----------
alter table public.admins         enable row level security;
alter table public.settings       enable row level security;
alter table public.courses        enable row level security;
alter table public.teachers       enable row level security;
alter table public.attendance     enable row level security;
alter table public.leads          enable row level security;
alter table public.visits         enable row level security;
alter table public.certificates   enable row level security;
alter table public.students       enable row level security;
alter table public.groups         enable row level security;
alter table public.group_students enable row level security;
alter table public.marks          enable row level security;
alter table public.news           enable row level security;

do $$ declare r record; begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public'
    and tablename in ('admins','settings','courses','teachers','attendance','leads','visits','certificates','students','groups','group_students','marks','news')
  loop execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename); end loop;
end $$;

-- Public read / Admin write qoidalari
create policy "public read"   on public.settings       for select using (true);
create policy "admin write"   on public.settings       for all using (public.is_admin()) with check (public.is_admin());
create policy "public read"   on public.courses        for select using (active or public.is_admin());
create policy "admin write"   on public.courses        for all using (public.is_admin()) with check (public.is_admin());
create policy "public read"   on public.teachers       for select using (active or public.is_admin());
create policy "admin write"   on public.teachers       for all using (public.is_admin()) with check (public.is_admin());
create policy "admin all"     on public.attendance     for all using (public.is_admin()) with check (public.is_admin());
create policy "anyone insert" on public.leads          for insert with check (status = 'new');
create policy "admin all"     on public.leads          for all using (public.is_admin()) with check (public.is_admin());
create policy "anyone insert" on public.visits         for insert with check (true);
create policy "admin read"    on public.visits         for select using (public.is_admin());
create policy "admin delete"  on public.visits         for delete using (public.is_admin());
create policy "admin read"    on public.admins         for select using (public.is_admin());
create policy "admin all"     on public.certificates   for all using (public.is_admin()) with check (public.is_admin());
create policy "admin all"     on public.students       for all using (public.is_admin()) with check (public.is_admin());
create policy "admin all"     on public.groups         for all using (public.is_admin()) with check (public.is_admin());
create policy "admin all"     on public.group_students for all using (public.is_admin()) with check (public.is_admin());
create policy "admin all"     on public.marks          for all using (public.is_admin()) with check (public.is_admin());
create policy "public read"   on public.news           for select using (active or public.is_admin());
create policy "admin write"   on public.news           for all using (public.is_admin()) with check (public.is_admin());

-- ---------- 12. FUNKSIYALAR ----------

-- Davomat tekshiruvi: bir nechta fan/kurs va sanalar ro'yxati (log_dates) bilan qaytaradi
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

-- Sertifikat tekshiruvi
create or replace function public.get_certificate(p_number text)
returns table (number text, full_name text, course text, issued_at date, revoked boolean)
language sql stable security definer set search_path = public as $$
  select c.number, c.full_name, c.course, c.issued_at, c.revoked
  from public.certificates c
  where c.number = trim(p_number) and c.status = 'active'
  limit 1;
$$;
grant execute on function public.get_certificate(text) to anon, authenticated;

-- Statistikalar (admin uchun)
create or replace function public.stats_daily(p_days int default 30)
returns table (day date, views bigint, visitors bigint, leads bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return query
  with d as (
    select generate_series((now() at time zone 'Asia/Tashkent')::date - (p_days - 1),
                           (now() at time zone 'Asia/Tashkent')::date, interval '1 day')::date as day
  )
  select d.day,
    (select count(*) from public.visits v where (v.created_at at time zone 'Asia/Tashkent')::date = d.day),
    (select count(distinct v.visitor_id) from public.visits v where (v.created_at at time zone 'Asia/Tashkent')::date = d.day),
    (select count(*) from public.leads l where (l.created_at at time zone 'Asia/Tashkent')::date = d.day)
  from d order by d.day;
end $$;
grant execute on function public.stats_daily(int) to authenticated;

create or replace function public.stats_breakdown(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select jsonb_build_object(
    'devices', (select coalesce(jsonb_object_agg(device, c), '{}') from (
        select coalesce(device,'desktop') device, count(*) c from public.visits
        where created_at > now() - make_interval(days => p_days) group by 1) t),
    'referrers', (select coalesce(jsonb_agg(jsonb_build_object('source', src, 'count', c) order by c desc), '[]') from (
        select coalesce(nullif(split_part(split_part(referrer, '://', 2), '/', 1), ''), 'To''g''ridan-to''g''ri') src, count(*) c
        from public.visits where created_at > now() - make_interval(days => p_days)
        group by 1 order by 2 desc limit 8) t),
    'total_views', (select count(*) from public.visits),
    'total_visitors', (select count(distinct visitor_id) from public.visits),
    'leads_new', (select count(*) from public.leads where status = 'new')
  ) into res;
  return res;
end $$;
grant execute on function public.stats_breakdown(int) to authenticated;

-- Avtomatik sertifikat funksiyalari
create or replace function public._issue_group_certificates(p_group uuid)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.certificates (full_name, course, issued_at, status, student_id, group_id, attendance_pct)
  select s.full_name, coalesce(c.title, g.name), g.end_date, 'pending', s.id, g.id,
    (select case when count(*) = 0 then null
            else round(100.0 * count(*) filter (where m.status <> 0) / count(*)) end
       from public.marks m where m.group_id = g.id and m.student_id = s.id)
  from public.groups g
  join public.group_students gs on gs.group_id = g.id
  join public.students s on s.id = gs.student_id
  left join public.courses c on c.id = g.course_id
  where g.id = p_group
  on conflict (group_id, student_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public._finish_due_groups()
returns int language plpgsql security definer set search_path = public as $$
declare g record; total int := 0;
begin
  for g in select id from public.groups
           where status = 'active' and end_date < (now() at time zone 'Asia/Tashkent')::date
           for update
  loop
    update public.groups set status = 'finished', finished_at = now() where id = g.id;
    total := total + public._issue_group_certificates(g.id);
  end loop;
  return total;
end $$;

revoke execute on function public._issue_group_certificates(uuid) from public, anon, authenticated;
revoke execute on function public._finish_due_groups() from public, anon, authenticated;

create or replace function public.finish_due_groups()
returns int language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return public._finish_due_groups();
end $$;
grant execute on function public.finish_due_groups() to authenticated;

create or replace function public.finish_group(p_group uuid)
returns int language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  update public.groups set status = 'finished', finished_at = coalesce(finished_at, now()) where id = p_group;
  return public._issue_group_certificates(p_group);
end $$;
grant execute on function public.finish_group(uuid) to authenticated;

create or replace function public.issue_group_certificates(p_group uuid)
returns int language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return public._issue_group_certificates(p_group);
end $$;
grant execute on function public.issue_group_certificates(uuid) to authenticated;

create or replace function public.approve_certificates(p_ids uuid[])
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  update public.certificates c set
    status = 'active',
    approved_at = now(),
    issued_at = (now() at time zone 'Asia/Tashkent')::date,
    full_name = coalesce(s.full_name, c.full_name),
    course = coalesce(co.title, c.course)
  from public.certificates c2
  left join public.students s on s.id = c2.student_id
  left join public.groups g on g.id = c2.group_id
  left join public.courses co on co.id = g.course_id
  where c.id = c2.id and c.id = any(p_ids) and c.status = 'pending';
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.approve_certificates(uuid[]) to authenticated;

-- ---------- 13. STORAGE (Media bucket) ----------
insert into storage.buckets (id, name, public) values ('media', 'media', true)
on conflict (id) do update set public = true;

drop policy if exists "media public read" on storage.objects;
drop policy if exists "media admin insert" on storage.objects;
drop policy if exists "media admin update" on storage.objects;
drop policy if exists "media admin delete" on storage.objects;
create policy "media public read"  on storage.objects for select using (bucket_id = 'media');
create policy "media admin insert" on storage.objects for insert with check (bucket_id = 'media' and public.is_admin());
create policy "media admin update" on storage.objects for update using (bucket_id = 'media' and public.is_admin());
create policy "media admin delete" on storage.objects for delete using (bucket_id = 'media' and public.is_admin());

-- ---------- 14. BOSHLANG'ICH MA'LUMOTLAR ----------
insert into public.settings (key, value) values
  ('site', '{"phone":"+998 90 123 45 67","address":"Marg''ilon shahri, Mustaqillik ko''chasi, 24-uy","hours":"Dushanba — Shanba, 09:00 — 19:00","googleForm":"https://forms.google.com/","telegram":"https://t.me/","instagram":"https://instagram.com/"}'),
  ('stats', '[{"value":1200,"suffix":"+","label":"bitiruvchilar"},{"value":25,"suffix":"+","label":"tajribali ustozlar"},{"value":6,"suffix":"","label":"yo''nalishlar"},{"value":94,"suffix":"%","label":"imtihondan o''tish ko''rsatkichi"}]'),
  ('certificate', '{"heading":"CERTIFICATE","done":"kursini muvaffaqiyatli yakunladi","logos":["","",""],"signer":{"name":"Abduganiev Sherdil","title":"Director of \"IT Park Farg''ona\" LLC","image":""}}')
on conflict (key) do nothing;
