-- WeedEquity schema (Supabase). Auth users live in auth.users (email/password signup).

create table if not exists public.watchlist (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  symbol text not null,
  created_at timestamptz not null default now(),
  unique (user_id, symbol)
);

create table if not exists public.saved_articles (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  article_slug text not null,
  created_at timestamptz not null default now(),
  unique (user_id, article_slug)
);

alter table public.watchlist enable row level security;
alter table public.saved_articles enable row level security;

-- Each signed-in user can only see and change their own rows.
create policy "own watchlist select" on public.watchlist for select to authenticated using ((select auth.uid()) = user_id);
create policy "own watchlist insert" on public.watchlist for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own watchlist delete" on public.watchlist for delete to authenticated using ((select auth.uid()) = user_id);

create policy "own saved select" on public.saved_articles for select to authenticated using ((select auth.uid()) = user_id);
create policy "own saved insert" on public.saved_articles for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own saved delete" on public.saved_articles for delete to authenticated using ((select auth.uid()) = user_id);

create index if not exists watchlist_user_idx on public.watchlist (user_id);
create index if not exists saved_articles_user_idx on public.saved_articles (user_id);
