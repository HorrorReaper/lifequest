-- Google Calendar sync of the daily plan, an admin-only experiment
-- (docs/features/google-calendar-sync.md). Builds on
-- 20261210120000_integration_connections.sql.

-- A second provider in integration_connections. For google_calendar the
-- stored secret is the OAuth refresh token, encrypted by the app.
alter table public.integration_connections
  drop constraint if exists integration_connections_provider_check;
alter table public.integration_connections
  add constraint integration_connections_provider_check
  check (provider in ('notion', 'google_calendar'));

-- One row per plan block that has an event in Google Calendar. Keyed by the
-- plan's date and the block's id; calendar_id says where the event is, so a
-- change of calendar can move it.
create table if not exists public.calendar_synced_blocks (
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_date date not null,
  block_id text not null,
  calendar_id text not null,
  event_id text not null,
  content_hash text not null,
  synced_at timestamptz not null default now(),
  primary key (user_id, plan_date, block_id)
);

alter table public.calendar_synced_blocks enable row level security;
revoke all on public.calendar_synced_blocks from anon, authenticated;
