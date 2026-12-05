-- =====================================================================
--  IT Park Marg'ilon — TO'LIQ VA BIR MARTALIK O'RNATISH (FULL SETUP)
--  Supabase → SQL Editor → New query → ushbu faylni to'liq qo'ying → Run
--  (Qayta ishga tushirish 100% xavfsiz: mavjud ma'lumotlar o'chirilmaydi.)
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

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
  fee bigint,
  status text not null default 'active' check (status in ('active', 'finished')),
  finished_at timestamptz,
  created_at timestamptz default now(),
  constraint groups_dates_chk check (end_date >= start_date)
);
alter table public.groups drop constraint if exists groups_teacher_id_fkey;
alter table public.groups alter column teacher_id type text using teacher_id::text;
alter table public.groups add column if not exists fee bigint;
create index if not exists groups_status_idx on public.groups (status, end_date);

create table if not exists public.group_students (
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  joined_at date not null default (now() at time zone 'Asia/Tashkent')::date,
  has_discount boolean not null default false,
  custom_fee bigint,
  join_type text,
  primary key (group_id, student_id)
);
alter table public.group_students add column if not exists has_discount boolean not null default false;
alter table public.group_students add column if not exists custom_fee bigint;
alter table public.group_students add column if not exists join_type text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'group_students_join_type_chk') then
    alter table public.group_students add constraint group_students_join_type_chk check (join_type in ('new', 'existing'));
  end if;
end $$;
create index if not exists group_students_student_idx on public.group_students (student_id);

-- ---------- 9B. TÖLOVLAR VA QARZDORLIK ----------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  expected_amount bigint not null default 0,
  has_discount boolean not null default false,
  paid_amount bigint not null default 0,
  status text not null default 'unpaid' check (status in ('paid', 'unpaid', 'debtor', 'no_debt')),
  payment_method text not null default 'Naqd',
  debt_amount bigint not null default 0,
  debt_months text,
  paid_at date,
  entered_at date not null default (now() at time zone 'Asia/Tashkent')::date,
  note text check (char_length(coalesce(note, '')) <= 1000),
  cancelled boolean not null default false,
  cancelled_at timestamptz,
  cancel_reason text check (char_length(coalesce(cancel_reason, '')) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, student_id, month)
);
create index if not exists payments_month_idx on public.payments (month);
create index if not exists payments_status_idx on public.payments (status);
create index if not exists payments_student_idx on public.payments (student_id);
alter table public.payments add column if not exists payment_method text not null default 'Naqd';
alter table public.payments add column if not exists cancelled boolean not null default false;
alter table public.payments add column if not exists cancelled_at timestamptz;
alter table public.payments add column if not exists cancel_reason text;
create index if not exists payments_cancelled_idx on public.payments (cancelled);

-- ---------- 9C. USTOZLAR KABINETI (LOGIN VA PAROLLAR) ----------
create table if not exists public.teacher_accounts (
  id uuid primary key default gen_random_uuid(),
  teacher_ref text not null unique,
  teacher_name text not null,
  att_code text,
  course_id text references public.courses(id) on delete set null,
  login text not null,
  password_hash text not null,
  active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists teacher_accounts_login_uq on public.teacher_accounts (lower(trim(login)));

create table if not exists public.teacher_sessions (
  token text primary key,
  account_id uuid not null references public.teacher_accounts(id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '14 days'),
  created_at timestamptz not null default now()
);
create index if not exists teacher_sessions_account_idx on public.teacher_sessions (account_id);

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
alter table public.payments       enable row level security;
alter table public.teacher_accounts enable row level security;
alter table public.teacher_sessions enable row level security;

do $$ declare r record; begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public'
    and tablename in ('admins','settings','courses','teachers','attendance','leads','visits','certificates','students','groups','group_students','marks','news','payments','teacher_accounts','teacher_sessions')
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
create policy "admin all"     on public.payments       for all using (public.is_admin()) with check (public.is_admin());
create policy "admin read"    on public.teacher_accounts for select using (public.is_admin());

-- ---------- 12. FUNKSIYALAR ----------

-- Davomat tekşiruvi: bir neçta fan/kurs va sanalar röyxati (log_dates) bilan qaytaradi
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
                  where m.group_id = g.id and m.student_id = s.id
                    and (coalesce(gs.join_type, 'existing') <> 'new' or m.day >= greatest(g.start_date, gs.joined_at))), '{}'::smallint[]),
        coalesce((select array_agg(m.day::text order by m.day) from public.marks m
                  where m.group_id = g.id and m.student_id = s.id
                    and (coalesce(gs.join_type, 'existing') <> 'new' or m.day >= greatest(g.start_date, gs.joined_at))), '{}'::text[])
      from public.students s
      join public.group_students gs on gs.student_id = s.id
      join public.groups g on g.id = gs.group_id
      where upper(trim(s.code)) = upper(trim(p_code))
      order by (g.status = 'active') desc, g.start_date desc;
    if found then return; end if;
  end if;
  return query
    select a.code, a.type, a.name, a.course_id, a.grp, a.log, coalesce(a.log_dates, '{}'::text[])
    from public.attendance a
    where upper(trim(a.code)) = upper(trim(p_code)) and a.type = p_type
    limit 1;
end $$;
grant execute on function public.check_attendance(text, text) to anon, authenticated;

-- Şaxsiy kod orqali öquvçi tölovlari va faol kvitansiyalarini tekşiriş
create or replace function public.check_student_payments(p_code text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_stu record;
  v_site jsonb := '{}'::jsonb;
  v_rcpt jsonb := '{}'::jsonb;
  v_receipts jsonb := '[]'::jsonb;
begin
  if v_code = '' then
    return jsonb_build_object('found', false);
  end if;

  select id, code, full_name, phone, parent_phone
  into v_stu
  from public.students
  where upper(trim(code)) = v_code
  limit 1;

  if not found then
    return jsonb_build_object('found', false);
  end if;

  select coalesce(value, '{}'::jsonb) into v_site from public.settings where key = 'site';
  select coalesce(value, '{}'::jsonb) into v_rcpt from public.settings where key = 'receipt';

  select coalesce(jsonb_agg(r_obj order by r_obj->>'month' desc), '[]'::jsonb)
  into v_receipts
  from (
    select jsonb_build_object(
      'month', m.month,
      'date', coalesce(
        max(p.paid_at) filter (where p.paid_amount > 0 or p.status = 'paid'),
        max(p.entered_at) filter (where p.paid_amount > 0 or p.status = 'paid'),
        max(p.paid_at),
        max(p.entered_at),
        (now() at time zone 'Asia/Tashkent')::date
      ),
      'method', coalesce(
        (array_agg(p.payment_method order by p.updated_at desc) filter (where coalesce(p.payment_method, '') <> '' and (p.paid_amount > 0 or p.status = 'paid')))[1],
        (array_agg(p.payment_method order by p.updated_at desc) filter (where coalesce(p.payment_method, '') <> ''))[1],
        'Naqd'
      ),
      'note', (array_agg(p.note order by p.updated_at desc) filter (where coalesce(p.note, '') <> ''))[1],
      'total_paid', sum(case when coalesce(p.paid_amount, 0) = 0 and p.status = 'paid' and coalesce(p.expected_amount, 0) > 0 then p.expected_amount else coalesce(p.paid_amount, 0) end),
      'total_debt', sum(case when p.status in ('paid', 'no_debt') then 0 when coalesce(p.debt_amount, 0) > 0 then p.debt_amount else greatest(0, coalesce(p.expected_amount, 0) - (case when coalesce(p.paid_amount, 0) = 0 and p.status = 'paid' and coalesce(p.expected_amount, 0) > 0 then p.expected_amount else coalesce(p.paid_amount, 0) end)) end),
      'subjects', jsonb_agg(jsonb_build_object(
        'group_id', p.group_id,
        'group_name', coalesce(g.name, 'Guruh'),
        'course_id', g.course_id,
        'course_title', coalesce(c.title, g.name, 'Kurs'),
        'expected', coalesce(p.expected_amount, 0),
        'paid', (case when coalesce(p.paid_amount, 0) = 0 and p.status = 'paid' and coalesce(p.expected_amount, 0) > 0 then p.expected_amount else coalesce(p.paid_amount, 0) end),
        'status', p.status,
        'debt', (case when p.status in ('paid', 'no_debt') then 0 when coalesce(p.debt_amount, 0) > 0 then p.debt_amount else greatest(0, coalesce(p.expected_amount, 0) - (case when coalesce(p.paid_amount, 0) = 0 and p.status = 'paid' and coalesce(p.expected_amount, 0) > 0 then p.expected_amount else coalesce(p.paid_amount, 0) end)) end),
        'debt_months', p.debt_months,
        'paid_at', p.paid_at,
        'entered_at', p.entered_at,
        'has_discount', coalesce(p.has_discount, false)
      ) order by coalesce(c.title, g.name, ''), g.name)
    ) as r_obj
    from (select distinct month from public.payments where student_id = v_stu.id and coalesce(cancelled, false) = false and (paid_amount > 0 or status in ('paid', 'no_debt'))) m
    join public.payments p on p.student_id = v_stu.id and p.month = m.month and coalesce(p.cancelled, false) = false
    left join public.groups g on g.id = p.group_id
    left join public.courses c on c.id = g.course_id
    group by m.month
  ) sub;

  return jsonb_build_object(
    'found', true,
    'student', jsonb_build_object(
      'id', v_stu.id,
      'code', v_stu.code,
      'full_name', v_stu.full_name,
      'phone', coalesce(v_stu.phone, v_stu.parent_phone, '')
    ),
    'template', jsonb_build_object(
      'centerName', coalesce(nullif(v_rcpt->>'centerName', ''), 'IT Park Marğilon'),
      'tagline', coalesce(v_rcpt->>'tagline', ''),
      'heading', coalesce(nullif(v_rcpt->>'heading', ''), 'TÖLOV KVITANSIYASI'),
      'logo', coalesce(v_rcpt->>'logo', ''),
      'accent', coalesce(nullif(v_rcpt->>'accent', ''), '#0f8a5f'),
      'soft', coalesce(nullif(v_rcpt->>'soft', ''), '#eaf7f0'),
      'phone', coalesce(nullif(v_rcpt->>'phone', ''), v_site->>'phone', ''),
      'telegram', coalesce(nullif(v_rcpt->>'telegram', ''), v_site->>'telegram', ''),
      'instagram', coalesce(nullif(v_rcpt->>'instagram', ''), v_site->>'instagram', ''),
      'address', coalesce(nullif(v_rcpt->>'address', ''), v_site->>'address', ''),
      'footer', coalesce(nullif(v_rcpt->>'footer', ''), 'Uşbu kvitansiya tölov faktini tasdiqlaydi. Ma''lumotlar tizimda saqlanadi.'),
      'note', coalesce(v_rcpt->>'note', '')
    ),
    'receipts', v_receipts
  );
end $$;
grant execute on function public.check_student_payments(text) to anon, authenticated;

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

-- ---------- 12B. USTOZLAR KABINETI FUNKSIYALARI ----------

create or replace function public.admin_list_teacher_accounts()
returns table (
  id uuid, teacher_ref text, teacher_name text, att_code text, course_id text,
  login text, active boolean, last_login_at timestamptz, created_at timestamptz, updated_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return query
    select ta.id, ta.teacher_ref, ta.teacher_name, ta.att_code, ta.course_id,
           ta.login, ta.active, ta.last_login_at, ta.created_at, ta.updated_at
    from public.teacher_accounts ta
    order by ta.teacher_name;
end $$;
grant execute on function public.admin_list_teacher_accounts() to authenticated;

create or replace function public.admin_save_teacher_account(
  p_teacher_ref text,
  p_teacher_name text,
  p_att_code text,
  p_course_id text,
  p_login text,
  p_password text,
  p_active boolean default true
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid;
  v_login text := lower(trim(coalesce(p_login, '')));
  v_pass text := coalesce(p_password, '');
  v_ref text := trim(coalesce(p_teacher_ref, ''));
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if v_ref = '' then raise exception 'teacher_ref required'; end if;
  if char_length(v_login) < 3 then raise exception 'Login kamida 3 ta belgidan iborat bölişi kerak'; end if;
  if exists (select 1 from public.teacher_accounts where lower(trim(login)) = v_login and teacher_ref <> v_ref) then
    raise exception 'Bu login allaqaçon band';
  end if;

  select id into v_id from public.teacher_accounts where teacher_ref = v_ref;
  if v_id is null then
    if char_length(v_pass) < 4 then raise exception 'Parol kamida 4 ta belgidan iborat bölişi kerak'; end if;
    insert into public.teacher_accounts (teacher_ref, teacher_name, att_code, course_id, login, password_hash, active)
    values (v_ref, trim(p_teacher_name), nullif(trim(coalesce(p_att_code, '')), ''), nullif(trim(coalesce(p_course_id, '')), ''), v_login, crypt(v_pass, gen_salt('bf')), coalesce(p_active, true))
    returning id into v_id;
  else
    if v_pass <> '' and char_length(v_pass) < 4 then raise exception 'Yangi parol kamida 4 ta belgidan iborat bölişi kerak'; end if;
    update public.teacher_accounts set
      teacher_name = coalesce(nullif(trim(p_teacher_name), ''), teacher_name),
      att_code = nullif(trim(coalesce(p_att_code, '')), ''),
      course_id = nullif(trim(coalesce(p_course_id, '')), ''),
      login = v_login,
      password_hash = case when v_pass <> '' then crypt(v_pass, gen_salt('bf')) else password_hash end,
      active = coalesce(p_active, active),
      updated_at = now()
    where id = v_id;
    if coalesce(p_active, true) = false or v_pass <> '' then
      delete from public.teacher_sessions where account_id = v_id;
    end if;
  end if;
  return v_id;
end $$;
grant execute on function public.admin_save_teacher_account(text, text, text, text, text, text, boolean) to authenticated;

create or replace function public.admin_set_teacher_active(p_id uuid, p_active boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  update public.teacher_accounts set active = p_active, updated_at = now() where id = p_id;
  if not p_active then
    delete from public.teacher_sessions where account_id = p_id;
  end if;
end $$;
grant execute on function public.admin_set_teacher_active(uuid, boolean) to authenticated;

create or replace function public.admin_delete_teacher_account(p_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  delete from public.teacher_sessions where account_id = p_id;
  delete from public.teacher_accounts where id = p_id;
end $$;
grant execute on function public.admin_delete_teacher_account(uuid) to authenticated;

-- Ustozning fan-bog'lanishi o'chirilganda kabinet loginini saqlab qolish uchun:
-- akkaunt eski teacher_ref dan qolgan fan yozuvining ID siga ko'chiriladi.
create or replace function public.admin_move_teacher_account(p_from text, p_to text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_from uuid;
  v_to uuid;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if coalesce(trim(p_from), '') = '' or coalesce(trim(p_to), '') = '' then return null; end if;
  select id into v_from from public.teacher_accounts where teacher_ref = trim(p_from);
  if v_from is null then return null; end if;
  select id into v_to from public.teacher_accounts where teacher_ref = trim(p_to);
  if v_to is not null then
    -- Qolgan fan yozuvida allaqachon login bor — dublikat yaratmaymiz.
    delete from public.teacher_sessions where account_id = v_from;
    delete from public.teacher_accounts where id = v_from;
    return v_to;
  end if;
  update public.teacher_accounts
    set teacher_ref = trim(p_to), updated_at = now()
    where id = v_from;
  return v_from;
end $$;
grant execute on function public.admin_move_teacher_account(text, text) to authenticated;

create or replace function public._seed_existing_teacher_accounts()
returns int
language plpgsql security definer set search_path = public, extensions as $$
declare
  r record;
  base_login text;
  cand text;
  n int;
  created int := 0;
begin
  -- 1. teachers jadvalidagi ustozlar
  for r in select id::text as ref, name, course_id from public.teachers order by sort, created_at loop
    if exists (select 1 from public.teacher_accounts where teacher_ref = r.ref) then continue; end if;
    base_login := trim(both '.' from regexp_replace(lower(coalesce(r.name, '')), '[^a-z0-9]+', '.', 'g'));
    if char_length(base_login) < 3 then base_login := 'ustoz'; end if;
    cand := base_login; n := 2;
    while exists (select 1 from public.teacher_accounts where lower(trim(login)) = cand) loop
      cand := base_login || n::text; n := n + 1;
    end loop;
    insert into public.teacher_accounts (teacher_ref, teacher_name, course_id, login, password_hash, active)
    values (r.ref, r.name, r.course_id, cand, crypt('ustoz123', gen_salt('bf')), true);
    created := created + 1;
  end loop;

  -- 2. attendance jadvalidagi (type = 'teacher') ustozlar
  for r in select code, name, course_id from public.attendance where type = 'teacher' order by code loop
    if exists (
      select 1 from public.teacher_accounts
      where teacher_ref = ('att:' || r.code)
         or att_code = r.code
         or lower(trim(teacher_name)) = lower(trim(r.name))
    ) then
      update public.teacher_accounts set att_code = coalesce(att_code, r.code)
      where lower(trim(teacher_name)) = lower(trim(r.name)) and att_code is null;
      continue;
    end if;
    base_login := trim(both '.' from regexp_replace(lower(coalesce(r.name, r.code)), '[^a-z0-9]+', '.', 'g'));
    if char_length(base_login) < 3 then base_login := lower(r.code); end if;
    cand := base_login; n := 2;
    while exists (select 1 from public.teacher_accounts where lower(trim(login)) = cand) loop
      cand := base_login || n::text; n := n + 1;
    end loop;
    insert into public.teacher_accounts (teacher_ref, teacher_name, att_code, course_id, login, password_hash, active)
    values ('att:' || r.code, r.name, r.code, r.course_id, cand, crypt('ustoz123', gen_salt('bf')), true);
    created := created + 1;
  end loop;

  return created;
end $$;
revoke execute on function public._seed_existing_teacher_accounts() from public, anon, authenticated;

create or replace function public.admin_seed_teacher_accounts()
returns int
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return public._seed_existing_teacher_accounts();
end $$;
grant execute on function public.admin_seed_teacher_accounts() to authenticated;

-- Ichki yordamchi: token orqali faol ustoz hisobini olish
create or replace function public._teacher_account_by_token(p_token text)
returns public.teacher_accounts
language plpgsql security definer set search_path = public as $$
declare
  acc public.teacher_accounts;
begin
  if p_token is null or trim(p_token) = '' then
    raise exception 'Tizimga kiring';
  end if;
  select ta.* into acc
  from public.teacher_sessions ts
  join public.teacher_accounts ta on ta.id = ts.account_id
  where ts.token = trim(p_token) and ts.expires_at > now();
  if not found or not acc.active then
    delete from public.teacher_sessions where token = trim(p_token);
    raise exception 'Sessiya bekor qilingan yoki hisob bloklangan';
  end if;
  return acc;
end $$;
revoke execute on function public._teacher_account_by_token(text) from public, anon, authenticated;

-- Ichki yordamchi: guruh ustozga tegishli ekanligini tekshirish
create or replace function public._teacher_owns_group(acc public.teacher_accounts, g_teacher_id text)
returns boolean
language sql stable security definer set search_path = public as $$
  select g_teacher_id is not null and (
    g_teacher_id = acc.teacher_ref
    or (acc.att_code is not null and g_teacher_id in (acc.att_code, 'att:' || acc.att_code))
    or exists (
      select 1 from public.teachers t
      where t.id::text = g_teacher_id
        and lower(trim(t.name)) = lower(trim(acc.teacher_name))
    )
  );
$$;
revoke execute on function public._teacher_owns_group(public.teacher_accounts, text) from public, anon, authenticated;

create or replace function public.teacher_login(p_login text, p_password text)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  acc public.teacher_accounts;
  v_token text;
begin
  select * into acc from public.teacher_accounts
  where lower(trim(login)) = lower(trim(coalesce(p_login, '')))
  limit 1;
  if not found then
    raise exception 'Login yoki parol noto''g''ri';
  end if;
  if not acc.active then
    raise exception 'Sizning hisobingiz admin tomonidan bloklangan';
  end if;
  if acc.password_hash <> crypt(coalesce(p_password, ''), acc.password_hash) then
    raise exception 'Login yoki parol noto''g''ri';
  end if;

  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.teacher_sessions (token, account_id) values (v_token, acc.id);
  update public.teacher_accounts set last_login_at = now() where id = acc.id;

  return jsonb_build_object(
    'token', v_token,
    'teacher_ref', acc.teacher_ref,
    'name', acc.teacher_name,
    'login', acc.login,
    'course_id', acc.course_id
  );
end $$;
grant execute on function public.teacher_login(text, text) to anon, authenticated;

create or replace function public.teacher_me(p_token text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  acc public.teacher_accounts;
begin
  acc := public._teacher_account_by_token(p_token);
  return jsonb_build_object(
    'teacher_ref', acc.teacher_ref,
    'name', acc.teacher_name,
    'login', acc.login,
    'course_id', acc.course_id
  );
end $$;
grant execute on function public.teacher_me(text) to anon, authenticated;

create or replace function public.teacher_logout(p_token text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.teacher_sessions where token = trim(coalesce(p_token, ''));
end $$;
grant execute on function public.teacher_logout(text) to anon, authenticated;

create or replace function public.teacher_groups(p_token text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  acc public.teacher_accounts;
  res jsonb;
begin
  acc := public._teacher_account_by_token(p_token);
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id,
    'name', g.name,
    'course_id', g.course_id,
    'course_title', c.title,
    'course_color', c.color,
    'course_soft', c.soft,
    'start_date', g.start_date,
    'end_date', g.end_date,
    'days', g.days,
    'time', g.time,
    'room', g.room,
    'status', g.status,
    'student_count', (select count(*) from public.group_students gs where gs.group_id = g.id)
  ) order by (g.status = 'active') desc, g.start_date desc), '[]'::jsonb)
  into res
  from public.groups g
  left join public.courses c on c.id = g.course_id
  where public._teacher_owns_group(acc, g.teacher_id);
  return res;
end $$;
grant execute on function public.teacher_groups(text) to anon, authenticated;

create or replace function public.teacher_group_detail(p_token text, p_group_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  acc public.teacher_accounts;
  g public.groups;
  c_title text;
  c_color text;
begin
  acc := public._teacher_account_by_token(p_token);
  select * into g from public.groups where id = p_group_id;
  if not found or not public._teacher_owns_group(acc, g.teacher_id) then
    raise exception 'Bu guruhga ruxsat yöq';
  end if;
  select title, color into c_title, c_color from public.courses where id = g.course_id;
  return jsonb_build_object(
    'group', jsonb_build_object(
      'id', g.id,
      'name', g.name,
      'course_id', g.course_id,
      'course_title', c_title,
      'course_color', c_color,
      'start_date', g.start_date,
      'end_date', g.end_date,
      'days', g.days,
      'time', g.time,
      'room', g.room,
      'status', g.status
    ),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'code', s.code,
        'full_name', s.full_name,
        'phone', s.phone,
        'parent_phone', s.parent_phone,
        'joined_at', gs.joined_at,
        'join_type', gs.join_type
      ) order by s.full_name)
      from public.group_students gs
      join public.students s on s.id = gs.student_id
      where gs.group_id = g.id
    ), '[]'::jsonb),
    'marks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'student_id', m.student_id,
        'day', m.day,
        'status', m.status
      ) order by m.day)
      from public.marks m
      where m.group_id = g.id
    ), '[]'::jsonb)
  );
end $$;
grant execute on function public.teacher_group_detail(text, uuid) to anon, authenticated;

create or replace function public.teacher_save_marks(
  p_token text,
  p_group_id uuid,
  p_day date,
  p_marks jsonb,
  p_delete_ids uuid[] default '{}'
) returns void
language plpgsql security definer set search_path = public as $$
declare
  acc public.teacher_accounts;
  g public.groups;
  item jsonb;
  v_sid uuid;
  v_st smallint;
begin
  acc := public._teacher_account_by_token(p_token);
  select * into g from public.groups where id = p_group_id;
  if not found or not public._teacher_owns_group(acc, g.teacher_id) then
    raise exception 'Bu guruhga ruxsat yöq';
  end if;
  if p_day < g.start_date or p_day > (now() at time zone 'Asia/Tashkent')::date then
    raise exception 'Sana ruxsat etilgan oraliqda emas';
  end if;

  if p_marks is not null and jsonb_typeof(p_marks) = 'array' then
    for item in select * from jsonb_array_elements(p_marks) loop
      v_sid := (item ->> 'student_id')::uuid;
      v_st := (item ->> 'status')::smallint;
      if v_st not in (0, 1, 2) then continue; end if;
      if exists (
        select 1 from public.group_students gs
        where gs.group_id = g.id and gs.student_id = v_sid
          and (coalesce(gs.join_type, 'existing') <> 'new' or p_day >= greatest(g.start_date, gs.joined_at))
      ) then
        insert into public.marks (group_id, student_id, day, status, updated_at)
        values (g.id, v_sid, p_day, v_st, now())
        on conflict (group_id, student_id, day) do update set status = excluded.status, updated_at = now();
      end if;
    end loop;
  end if;

  if p_delete_ids is not null and array_length(p_delete_ids, 1) > 0 then
    delete from public.marks
    where group_id = g.id and day = p_day and student_id = any(p_delete_ids);
  end if;
end $$;
grant execute on function public.teacher_save_marks(text, uuid, date, jsonb, uuid[]) to anon, authenticated;

create or replace function public.teacher_toggle_mark(
  p_token text,
  p_group_id uuid,
  p_student_id uuid,
  p_day date,
  p_status smallint
) returns void
language plpgsql security definer set search_path = public as $$
declare
  acc public.teacher_accounts;
  g public.groups;
  v_gs record;
begin
  acc := public._teacher_account_by_token(p_token);
  select * into g from public.groups where id = p_group_id;
  if not found or not public._teacher_owns_group(acc, g.teacher_id) then
    raise exception 'Bu guruhga ruxsat yöq';
  end if;
  if p_day < g.start_date or p_day > (now() at time zone 'Asia/Tashkent')::date then
    raise exception 'Sana ruxsat etilgan oraliqda emas';
  end if;
  select gs.joined_at, gs.join_type into v_gs
  from public.group_students gs
  where gs.group_id = g.id and gs.student_id = p_student_id;
  if not found then
    raise exception 'Öquvçi bu guruhda topilmadi';
  end if;
  if coalesce(v_gs.join_type, 'existing') = 'new' and p_day < greatest(g.start_date, v_gs.joined_at) then
    raise exception 'Öquvçi uşbu sanada hali guruhga qöşilmagan';
  end if;

  if p_status is null then
    delete from public.marks where group_id = g.id and student_id = p_student_id and day = p_day;
  elsif p_status in (0, 1, 2) then
    insert into public.marks (group_id, student_id, day, status, updated_at)
    values (g.id, p_student_id, p_day, p_status, now())
    on conflict (group_id, student_id, day) do update set status = excluded.status, updated_at = now();
  end if;
end $$;
grant execute on function public.teacher_toggle_mark(text, uuid, uuid, date, smallint) to anon, authenticated;

select public._seed_existing_teacher_accounts();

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
  ('site', '{"phone":"+998 90 123 45 67","phone2":"","address":"Marg''ilon shahri, Mustaqillik ko''chasi, 24-uy","mapUrl":"","hours":"Dushanba — Shanba, 09:00 — 19:00","googleForm":"https://forms.google.com/","telegram":"https://t.me/","instagram":"https://instagram.com/","youtube":"https://youtube.com/","facebook":"https://facebook.com/"}'),
  ('stats', '[{"value":1200,"suffix":"+","label":"bitiruvchilar"},{"value":25,"suffix":"+","label":"tajribali ustozlar"},{"value":6,"suffix":"","label":"yo''nalishlar"},{"value":94,"suffix":"%","label":"imtihondan o''tish ko''rsatkichi"}]'),
  ('certificate', '{"heading":"CERTIFICATE","done":"kursini muvaffaqiyatli yakunladi","logos":["","",""],"signer":{"name":"Abduganiev Sherdil","title":"Director of \"IT Park Farg''ona\" LLC","image":""}}')
on conflict (key) do nothing;
