-- =====================================================================
--  Mavjud Supabase bazasini yangilash (Updates & Migrations)
--  Supabase -> SQL Editor -> New query -> ushbu faylni qo'ying -> Run
--  (Qayta ishga tushirish 100% xavfsiz — mavjud ma'lumotlar o'chirilmaydi.)
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- 1. Ustozlar va davomat jadvaliga sana massivini (log_dates) qo'shish
alter table public.attendance add column if not exists log_dates text[] not null default '{}';

-- 2. Guruhlarga har ikki bo'limdagi ustozlarni biriktirish va standart to'lov summasi
alter table public.groups drop constraint if exists groups_teacher_id_fkey;
alter table public.groups alter column teacher_id type text using teacher_id::text;
alter table public.groups add column if not exists fee bigint;

-- 2B. Guruh öquvçilarida çegirma holati, qölda belgilangan summa va öquvçi maqomi
alter table public.group_students add column if not exists has_discount boolean not null default false;
alter table public.group_students add column if not exists custom_fee bigint;
alter table public.group_students add column if not exists join_type text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'group_students_join_type_chk') then
    alter table public.group_students add constraint group_students_join_type_chk check (join_type in ('new', 'existing'));
  end if;
end $$;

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

-- 4. check_attendance va check_student_payments funksiyalarini yangilash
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

-- 5. Tölovlar va qarzdorlik jadvali (faqat admin panel uçun)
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
alter table public.payments enable row level security;
drop policy if exists "admin all" on public.payments;
create policy "admin all" on public.payments for all using (public.is_admin()) with check (public.is_admin());

-- 5B. Şaxsiy kod orqali öquvçi tölovlari va faol kvitansiyalarini tekşiriş (sayt uçun)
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

-- 6. Ustozlar kabineti (alohida login/parol va sessiyalar)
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

alter table public.teacher_accounts enable row level security;
alter table public.teacher_sessions enable row level security;
drop policy if exists "admin read" on public.teacher_accounts;
create policy "admin read" on public.teacher_accounts for select using (public.is_admin());

-- 7. Ustozlar kabineti RPC funksiyalari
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

-- Mavjud ustozlar uçun boşlanğiç login/parol yaratiş (parol: ustoz123)
select public._seed_existing_teacher_accounts();