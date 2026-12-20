-- Run once in Supabase → SQL Editor (project qnwbtoqwrgrwaaalykwf).
-- Stores WEQ Weekly signups from every subscribe form on the site.
create table if not exists public.newsletter_subscribers (
  id bigint generated always as identity primary key,
  email text not null unique,
  source text,
  page text,
  created_at timestamptz not null default now()
);
alter table public.newsletter_subscribers enable row level security;
-- Anyone can sign up; nobody can read the list from the browser.
create policy "anyone can subscribe" on public.newsletter_subscribers
  for insert to anon, authenticated with check (true);
