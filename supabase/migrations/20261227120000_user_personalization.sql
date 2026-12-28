-- What a user told LifeQuest about themselves so the app can adapt to them
-- (docs/features/personalization.md). One row per user, one column per kind
-- of answer; new questions add columns here rather than to profiles.
--
-- Kept apart from profiles on purpose: profiles is read in full on almost
-- every page, and answers such as "less stress" are more private than a
-- display name and a timezone.
--
-- The ids in focus_areas come from src/lib/focus-areas.ts and are not checked
-- here, so adding an area needs no migration; the app drops ids it does not
-- know.
create table if not exists public.user_personalization (
  user_id uuid primary key references auth.users (id) on delete cascade,
  focus_areas text[] not null default '{}' check (cardinality(focus_areas) <= 3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_personalization enable row level security;
revoke all on public.user_personalization from anon;

drop policy if exists "Users can read their own personalization" on public.user_personalization;
create policy "Users can read their own personalization"
on public.user_personalization
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own personalization" on public.user_personalization;
create policy "Users can create their own personalization"
on public.user_personalization
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own personalization" on public.user_personalization;
create policy "Users can update their own personalization"
on public.user_personalization
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

grant select, insert, update on public.user_personalization to authenticated;
