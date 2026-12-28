-- The answers to each chosen area's follow-up question, as
-- {"<area id>": ["<option id>", ...]} (docs/features/personalization.md). Like the
-- areas, the ids come from src/lib/focus-areas.ts and are not checked here;
-- the app drops ids it does not know. Covered by the policies and grants of
-- 20261227120000_user_personalization.sql.
alter table public.user_personalization
  add column if not exists focus_details jsonb not null default '{}'::jsonb
  check (jsonb_typeof(focus_details) = 'object');
