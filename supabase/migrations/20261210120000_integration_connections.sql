-- Connections to third-party services, an admin-only experiment for now
-- (docs/features/notion-export.md). One row per user and provider; the
-- provider's secret is encrypted by the app (AES-256-GCM, key in
-- INTEGRATIONS_ENCRYPTION_KEY) before it is stored here.
--
-- Both tables are service-only: RLS on, no policies, no grants. The browser
-- never reads them; the admin API routes use the service-role key.

create table if not exists public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('notion')),
  secret_ciphertext text not null,
  settings jsonb not null default '{}'::jsonb,
  status text not null default 'setup' check (status in ('setup', 'connected', 'error')),
  last_synced_at timestamptz,
  last_error text,
  sync_locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

alter table public.integration_connections enable row level security;
revoke all on public.integration_connections from anon, authenticated;

-- One row per journal answer that has a page in Notion. Keyed by entry and
-- field, not by journal_responses.id: saving an entry reinserts its
-- responses. No foreign key to journal_entries, so the row outlives a
-- deleted entry and its page can still be trashed.
create table if not exists public.notion_synced_insights (
  user_id uuid not null references auth.users (id) on delete cascade,
  entry_id uuid not null,
  field_id uuid not null,
  notion_page_id text not null,
  content_hash text not null,
  synced_at timestamptz not null default now(),
  primary key (user_id, entry_id, field_id)
);

alter table public.notion_synced_insights enable row level security;
revoke all on public.notion_synced_insights from anon, authenticated;
