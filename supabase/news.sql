-- =====================================================================
--  Yangiliklar va e'lonlar (schema.sql dan keyin ishga tushiriladi)
--  Qayta ishga tushirish xavfsiz — mavjud ma'lumotlar o'chirilmaydi.
-- =====================================================================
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
