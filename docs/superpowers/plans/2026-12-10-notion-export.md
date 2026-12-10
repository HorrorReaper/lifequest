# Notion Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An admin connects a Notion internal integration in Settings, maps LifeQuest's fields onto columns of one of their Notion databases, and every journal answer labelled win, idea or learning is kept as a page in that database automatically.

**Architecture:** Two service-only tables hold the encrypted integration secret, the mapping and a per-answer sync record. Admin-only API routes under `/api/integrations/notion` connect, map, disconnect and run a sync. A sync is a full reconcile: a pure planner compares the current labelled answers with the sync records and the run applies at most 25 create, update or trash operations through a small `fetch`-based Notion client. The journal entry form fires the sync route after a successful save. A Settings card with a three-step dialog drives connecting.

**Tech Stack:** Next.js 16 route handlers, Supabase (Postgres, RLS, supabase-js with the service-role key on the server), Node `crypto` (AES-256-GCM, SHA-256), React 19 client components, Vitest + Testing Library (jsdom by default, `// @vitest-environment node` for server modules).

**Spec:** `docs/superpowers/specs/2026-12-10-notion-export-design.md`

## Global Constraints

- Admin only: every route answers `401` without a user and `403` unless `isAdminUser(user)` and `user.app_metadata.role === 'admin'` (the existing nutrition check, moved to `src/lib/admin-api.ts`).
- Insight types sent: exactly `win`, `idea`, `learning`. Notion option names: `Win`, `Idea`, `Learning`.
- `Notion-Version: 2025-09-03`, set in one place (`src/lib/integrations/notion/client.ts`). Base URL `https://api.notion.com/v1`.
- At most 25 Notion write operations per run (`MAX_WRITES_PER_RUN = 25`); requests at least 350 ms apart (`MIN_REQUEST_GAP_MS = 350`); `429`/`529` retried once after `Retry-After` seconds, capped at 10 s.
- Rich text content at most 2000 characters per text object; at most 100 blocks per request.
- Title: the answer's own title if it has one, else its first non-empty line; cut to 100 characters with `…`; `Untitled win` / `Untitled idea` / `Untitled learning` when empty.
- Tags: commas removed before sending.
- Secret: AES-256-GCM, 12-byte random IV, stored as `v1:<iv>:<tag>:<ciphertext>` (base64 parts), key from `INTEGRATIONS_ENCRYPTION_KEY` (32 bytes, base64). Never returned to the browser, logged or put in an error message.
- Missing key or service-role key: routes answer `503` with `Integrations are not configured on this server.`
- Both new tables: RLS enabled, no policies, `revoke all ... from anon, authenticated`.
- A LifeQuest save never waits on Notion and never fails because of it.
- A failed read of the user's answers ends the run with an error and changes nothing in Notion.
- User-facing copy is English, plain, no invented lore.
- Every task's change is documented under `docs/` in the same task when it changes behaviour (AGENTS.md); Task 9 finishes the documentation set.
- Commits use `git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit` and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File Structure

| File | Responsibility |
| --- | --- |
| `src/lib/admin-api.ts` | `authenticatedAdminApi()`: the trusted-admin check for API routes (moved from nutrition). |
| `src/lib/supabase/service.ts` | `createServiceClient()`: a service-role Supabase client, or `null` when not configured. |
| `supabase/migrations/20261210120000_integration_connections.sql` | The two tables. |
| `src/lib/integrations/crypto.ts` | `encryptSecret`, `decryptSecret`, `integrationsConfigured`, `IntegrationsNotConfiguredError`. |
| `src/lib/integrations/notion/types.ts` | Shared types and constants. |
| `src/lib/integrations/notion/client.ts` | The Notion HTTP client with spacing and retry. |
| `src/lib/integrations/notion/insights.ts` | Loading labelled answers and turning them into `NotionInsight`s. |
| `src/lib/integrations/notion/properties.ts` | Page properties from a mapping, page body blocks. |
| `src/lib/integrations/notion/plan.ts` | `hashInsight`, `planNotionSync` (pure). |
| `src/lib/integrations/notion/store.ts` | Reads and writes of the two tables through the service client. |
| `src/lib/integrations/notion/sync.ts` | `runNotionSync`: lock, plan, apply, finish. |
| `src/lib/integrations/notion/route-context.ts` | Admin check + configuration check + store for the routes. |
| `src/lib/integrations/notion/enabled.ts` | `notionSyncEnabled(user)` for the `(app)` layout. |
| `src/lib/integrations/notion/request-sync.ts` | Client fire-and-forget trigger and its on/off flag. |
| `src/components/integrations/NotionSyncFlag.tsx` | Sets the trigger flag from the layout. |
| `src/app/api/integrations/notion/route.ts` | `GET` (status) and `DELETE` (disconnect). |
| `src/app/api/integrations/notion/connect/route.ts` | `POST` secret. |
| `src/app/api/integrations/notion/data-sources/[id]/route.ts` | `GET` columns. |
| `src/app/api/integrations/notion/mapping/route.ts` | `PUT` data source + mapping. |
| `src/app/api/integrations/notion/sync/route.ts` | `POST` one run. |
| `src/components/settings/NotionConnectionCard.tsx` | The Settings card. |
| `src/components/settings/NotionConnectDialog.tsx` | The three-step dialog. |
| `docs/features/notion-export.md` | Feature doc. |

---

### Task 1: Shared admin API check and service client

**Files:**
- Create: `src/lib/admin-api.ts`
- Create: `src/lib/supabase/service.ts`
- Create: `src/lib/admin-api.test.ts`
- Delete: `src/lib/nutrition/admin-food-api.ts`
- Modify: `src/app/api/admin/nutrition/foods/search/route.ts:1,5`, `src/app/api/admin/nutrition/foods/barcode/[code]/route.ts:1,5`, `src/app/api/admin/nutrition/foods/import/route.ts:1,6`, `src/app/api/admin/nutrition/foods/search/route.test.ts:3-8,15,20`
- Modify: `docs/backend/auth-security.md` (where admin API checks are described; mention `src/lib/admin-api.ts`)

**Interfaces:**
- Produces: `authenticatedAdminApi(): Promise<{ user: User; supabase: SupabaseClient; response?: never } | { user?: never; supabase?: never; response: Response }>` and `createServiceClient(): SupabaseClient | null`.

- [ ] **Step 1: Write the failing test** `src/lib/admin-api.test.ts`

```ts
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser } }),
}))

import { authenticatedAdminApi } from './admin-api'

describe('authenticatedAdminApi', () => {
  beforeEach(() => {
    vi.stubEnv('ADMIN_EMAILS', '')
    vi.stubEnv('ADMIN_USER_IDS', '')
  })

  it('answers 401 without a user', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null })
    const result = await authenticatedAdminApi()
    expect(result.response?.status).toBe(401)
  })

  it('answers 403 for a user without the trusted admin role', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'u1', email: 'a@b.c', app_metadata: {} } }, error: null })
    const result = await authenticatedAdminApi()
    expect(result.response?.status).toBe(403)
  })

  it('returns the user and client for a trusted admin', async () => {
    const user = { id: 'u1', email: 'a@b.c', app_metadata: { role: 'admin' } }
    getUser.mockResolvedValue({ data: { user }, error: null })
    const result = await authenticatedAdminApi()
    expect(result.response).toBeUndefined()
    expect(result.user).toEqual(user)
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/lib/admin-api.test.ts`
Expected: FAIL, cannot resolve `./admin-api`.

- [ ] **Step 3: Implement** `src/lib/admin-api.ts`

```ts
import 'server-only'

import type { SupabaseClient, User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { isAdminUser } from '@/lib/admin'

/**
 * The check for admin-only API routes: a signed-in user who is an admin
 * (`isAdminUser`) and carries the trusted `admin` role in the JWT. Returns
 * either the user with their session client, or the response to send.
 */
export async function authenticatedAdminApi(): Promise<
  { user: User; supabase: SupabaseClient; response?: never }
  | { user?: never; supabase?: never; response: Response }
> {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return { response: Response.json({ error: 'Authentication required.' }, { status: 401 }) }
  if (!isAdminUser(user) || user.app_metadata?.role !== 'admin') {
    return { response: Response.json({ error: 'Trusted admin access required.' }, { status: 403 }) }
  }
  return { user, supabase: supabase as unknown as SupabaseClient }
}
```

And `src/lib/supabase/service.ts`:

```ts
import 'server-only'

import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * A Supabase client with the service-role key, for server code that reads or
 * writes tables the browser must never reach. `null` when the key is not
 * configured.
 */
export function createServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}
```

- [ ] **Step 4: Move the nutrition routes onto it.** In the three nutrition route files replace `import { authenticatedFoodApi } from '@/lib/nutrition/admin-food-api'` with `import { authenticatedAdminApi } from '@/lib/admin-api'` and `await authenticatedFoodApi()` with `await authenticatedAdminApi()`. In `search/route.test.ts` rename the hoisted mock to `authenticatedAdminApi` and mock `'@/lib/admin-api'` instead:

```ts
const { authenticatedAdminApi, searchExternalFoods } = vi.hoisted(() => ({
  authenticatedAdminApi: vi.fn(),
  searchExternalFoods: vi.fn(),
}))

vi.mock('@/lib/admin-api', () => ({ authenticatedAdminApi }))
```

(and the two `authenticatedFoodApi.mockResolvedValue` calls become `authenticatedAdminApi.mockResolvedValue`). Delete `src/lib/nutrition/admin-food-api.ts`. Run `grep -rn "admin-food-api\|authenticatedFoodApi" src docs` and fix every remaining reference (docs included).

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/lib/admin-api.test.ts src/app/api/admin/nutrition`
Expected: PASS.

- [ ] **Step 6: Document.** In `docs/backend/auth-security.md`, where admin-only API routes are described, state that they call `authenticatedAdminApi()` in `src/lib/admin-api.ts` (401 without a user, 403 unless `isAdminUser` and the trusted `admin` role), and that `createServiceClient()` in `src/lib/supabase/service.ts` is the shared service-role client for server-only tables.

- [ ] **Step 7: Commit**

```bash
git add src/lib/admin-api.ts src/lib/admin-api.test.ts src/lib/supabase/service.ts src/app/api/admin/nutrition docs
git rm src/lib/nutrition/admin-food-api.ts
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "refactor(admin): one trusted-admin check for API routes, shared service client

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Tables and secret encryption

**Files:**
- Create: `supabase/migrations/20261210120000_integration_connections.sql`
- Create: `src/lib/integrations/crypto.ts`
- Create: `src/lib/integrations/crypto.test.ts`
- Modify: `docs/backend/data-model.md` (section "Other tables")

**Interfaces:**
- Produces: `encryptSecret(plain: string): string`, `decryptSecret(stored: string): string`, `integrationsConfigured(): boolean`, `class IntegrationsNotConfiguredError extends Error`, `INTEGRATIONS_NOT_CONFIGURED = 'Integrations are not configured on this server.'`.

- [ ] **Step 1: Write the migration**

```sql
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
```

- [ ] **Step 2: Write the failing test** `src/lib/integrations/crypto.test.ts`

```ts
// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  IntegrationsNotConfiguredError,
  decryptSecret,
  encryptSecret,
  integrationsConfigured,
} from './crypto'

describe('integration secret encryption', () => {
  beforeEach(() => vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', randomBytes(32).toString('base64')))
  afterEach(() => vi.unstubAllEnvs())

  it('round-trips a secret', () => {
    const stored = encryptSecret('ntn_secret_value')
    expect(stored.startsWith('v1:')).toBe(true)
    expect(stored).not.toContain('ntn_secret_value')
    expect(decryptSecret(stored)).toBe('ntn_secret_value')
  })

  it('uses a new IV every time', () => {
    expect(encryptSecret('same')).not.toBe(encryptSecret('same'))
  })

  it('rejects a tampered value', () => {
    const [version, iv, tag, data] = encryptSecret('ntn_secret_value').split(':')
    const flipped = Buffer.from(data, 'base64')
    flipped[0] ^= 1
    expect(() => decryptSecret([version, iv, tag, flipped.toString('base64')].join(':'))).toThrow()
  })

  it('is not configured without a 32-byte key', () => {
    vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', '')
    expect(integrationsConfigured()).toBe(false)
    expect(() => encryptSecret('x')).toThrow(IntegrationsNotConfiguredError)
    vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', randomBytes(16).toString('base64'))
    expect(integrationsConfigured()).toBe(false)
  })
})
```

- [ ] **Step 3: Run it to verify it fails**

Run: `npx vitest run src/lib/integrations/crypto.test.ts`
Expected: FAIL, cannot resolve `./crypto`.

- [ ] **Step 4: Implement** `src/lib/integrations/crypto.ts`

```ts
import 'server-only'

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

export const INTEGRATIONS_NOT_CONFIGURED = 'Integrations are not configured on this server.'

export class IntegrationsNotConfiguredError extends Error {
  constructor() {
    super(INTEGRATIONS_NOT_CONFIGURED)
    this.name = 'IntegrationsNotConfiguredError'
  }
}

const VERSION = 'v1'

function key(): Buffer {
  const raw = process.env.INTEGRATIONS_ENCRYPTION_KEY ?? ''
  const buffer = Buffer.from(raw, 'base64')
  if (buffer.length !== 32) throw new IntegrationsNotConfiguredError()
  return buffer
}

/** True when INTEGRATIONS_ENCRYPTION_KEY holds 32 bytes of base64. */
export function integrationsConfigured(): boolean {
  try {
    key()
    return true
  } catch {
    return false
  }
}

/** AES-256-GCM with a random 12-byte IV: `v1:<iv>:<tag>:<ciphertext>`, base64 parts. */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [VERSION, iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join(':')
}

/** Throws when the value was tampered with or encrypted with another key. */
export function decryptSecret(stored: string): string {
  const [version, iv, tag, data] = stored.split(':')
  if (version !== VERSION || !iv || !tag || !data) throw new Error('Unreadable stored secret.')
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'))
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8')
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/lib/integrations/crypto.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 6: Document.** In `docs/backend/data-model.md`, section "Other tables", add both tables with their columns as in the migration, that they are service-only (RLS on, no policies, no grants), that `secret_ciphertext` is encrypted by `src/lib/integrations/crypto.ts`, and why `notion_synced_insights` is keyed by entry and field without a foreign key.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20261210120000_integration_connections.sql src/lib/integrations/crypto.ts src/lib/integrations/crypto.test.ts docs/backend/data-model.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(integrations): connection tables and encrypted secrets

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Shared types and the Notion client

**Files:**
- Create: `src/lib/integrations/notion/types.ts`
- Create: `src/lib/integrations/notion/client.ts`
- Create: `src/lib/integrations/notion/client.test.ts`

**Interfaces:**
- Produces (types.ts): `NotionInsightType`, `NOTION_INSIGHT_TYPES`, `NOTION_TYPE_NAMES`, `NotionMapping`, `MappingField`, `MAPPING_FIELDS`, `MAPPING_PROPERTY_TYPE`, `MAPPING_LABELS`, `EMPTY_MAPPING`, `NotionProperty`, `NotionDataSource`, `NotionSettings`, `NotionInsight`, `SyncedRow`, `ConnectionStatus`, `NotionConnectionView`.
- Produces (client.ts): `NOTION_VERSION`, `MIN_REQUEST_GAP_MS`, `class NotionApiError { status; code; message }`, `createNotionClient(secret, options?)` returning `{ me(), searchDataSources(), getDataSource(id), createPage(dataSourceId, properties, children), updatePage(pageId, properties), trashPage(pageId), replaceBody(pageId, children) }`, `type NotionClient`.

- [ ] **Step 1: Write** `src/lib/integrations/notion/types.ts`

```ts
import type { InsightType } from '@/lib/types'

export type NotionInsightType = Extract<InsightType, 'win' | 'idea' | 'learning'>

export const NOTION_INSIGHT_TYPES: readonly NotionInsightType[] = ['win', 'idea', 'learning']

/** The select option written for each type. */
export const NOTION_TYPE_NAMES: Record<NotionInsightType, string> = {
  win: 'Win',
  idea: 'Idea',
  learning: 'Learning',
}

/** Notion property ids per LifeQuest field; null means "don't send". */
export interface NotionMapping {
  type: string | null
  date: string | null
  tags: string | null
  link: string | null
}

export type MappingField = keyof NotionMapping

export const MAPPING_FIELDS: readonly MappingField[] = ['type', 'date', 'tags', 'link']

/** The Notion property type each field can be written to. */
export const MAPPING_PROPERTY_TYPE: Record<MappingField, 'select' | 'date' | 'multi_select' | 'url'> = {
  type: 'select',
  date: 'date',
  tags: 'multi_select',
  link: 'url',
}

export const MAPPING_LABELS: Record<MappingField, string> = {
  type: 'Type',
  date: 'Date',
  tags: 'Tags',
  link: 'Link back',
}

export const EMPTY_MAPPING: NotionMapping = { type: null, date: null, tags: null, link: null }

export interface NotionProperty {
  id: string
  name: string
  type: string
}

export interface NotionDataSource {
  id: string
  title: string
}

/** `integration_connections.settings` for provider 'notion'. */
export interface NotionSettings {
  dataSourceId: string | null
  dataSourceTitle: string | null
  workspaceName: string | null
  mapping: NotionMapping
}

/** One labelled answer, ready to send. */
export interface NotionInsight {
  entryId: string
  fieldId: string
  type: NotionInsightType
  title: string
  body: string
  /** YYYY-MM-DD, the entry's date. */
  date: string
  tags: string[]
  link: string
}

/** A `notion_synced_insights` row. */
export interface SyncedRow {
  entryId: string
  fieldId: string
  notionPageId: string
  contentHash: string
}

export type ConnectionStatus = 'setup' | 'connected' | 'error'

/** What `GET /api/integrations/notion` returns: never the secret. */
export interface NotionConnectionView {
  status: ConnectionStatus | 'none'
  workspaceName: string | null
  dataSourceId: string | null
  dataSourceTitle: string | null
  mapping: NotionMapping
  lastSyncedAt: string | null
  lastError: string | null
  syncedCount: number
}
```

- [ ] **Step 2: Write the failing test** `src/lib/integrations/notion/client.test.ts`

```ts
// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { NOTION_VERSION, NotionApiError, createNotionClient } from './client'

function reply(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
}

function setup(responses: Response[]) {
  const fetch = vi.fn(async () => responses.shift() ?? reply(500, {}))
  const sleep = vi.fn(async () => {})
  let clock = 0
  const client = createNotionClient('ntn_test', { fetch, sleep, now: () => (clock += 1) })
  return { client, fetch, sleep }
}

describe('createNotionClient', () => {
  it('sends the secret and the pinned version', async () => {
    const { client, fetch } = setup([reply(200, { object: 'user', type: 'bot', bot: { workspace_name: 'Home' } })])
    const me = await client.me()
    expect(me.bot?.workspace_name).toBe('Home')
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.notion.com/v1/users/me')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer ntn_test')
    expect((init.headers as Record<string, string>)['Notion-Version']).toBe(NOTION_VERSION)
  })

  it('spaces requests at least 350 ms apart', async () => {
    const { client, sleep } = setup([reply(200, { properties: {} }), reply(200, { properties: {} })])
    await client.getDataSource('ds1')
    await client.getDataSource('ds1')
    // The fake clock advances 1 ms per read, so the second request waits.
    expect(sleep).toHaveBeenCalled()
    expect((sleep.mock.calls[0] as unknown as [number])[0]).toBeGreaterThan(300)
  })

  it('retries a 429 once after Retry-After, capped at 10 s', async () => {
    const { client, sleep } = setup([
      reply(429, { code: 'rate_limited', message: 'slow down' }, { 'retry-after': '30' }),
      reply(200, { properties: {} }),
    ])
    await client.getDataSource('ds1')
    expect(sleep).toHaveBeenCalledWith(10_000)
  })

  it('throws NotionApiError after a second failure', async () => {
    const { client } = setup([
      reply(429, { code: 'rate_limited', message: 'slow down' }, { 'retry-after': '1' }),
      reply(429, { code: 'rate_limited', message: 'slow down' }, { 'retry-after': '1' }),
    ])
    await expect(client.getDataSource('ds1')).rejects.toMatchObject({ status: 429, code: 'rate_limited' })
  })

  it('throws NotionApiError with the status on a 401', async () => {
    const { client } = setup([reply(401, { code: 'unauthorized', message: 'API token is invalid.' })])
    const error = await client.me().catch((e: unknown) => e)
    expect(error).toBeInstanceOf(NotionApiError)
    expect((error as NotionApiError).status).toBe(401)
  })

  it('lists data sources across pages with their titles', async () => {
    const { client, fetch } = setup([
      reply(200, { results: [{ id: 'a', title: [{ plain_text: 'Journal' }] }], has_more: true, next_cursor: 'c1' }),
      reply(200, { results: [{ id: 'b', title: [] }], has_more: false, next_cursor: null }),
    ])
    expect(await client.searchDataSources()).toEqual([
      { id: 'a', title: 'Journal' },
      { id: 'b', title: 'Untitled' },
    ])
    const body = JSON.parse((fetch.mock.calls[1] as unknown as [string, RequestInit])[1].body as string)
    expect(body).toMatchObject({ filter: { property: 'object', value: 'data_source' }, start_cursor: 'c1' })
  })

  it('reads a data source schema as a list of properties', async () => {
    const { client } = setup([
      reply(200, { properties: { Name: { id: 'title', name: 'Name', type: 'title' }, Kind: { id: 'k1', name: 'Kind', type: 'select' } } }),
    ])
    expect(await client.getDataSource('ds1')).toEqual([
      { id: 'title', name: 'Name', type: 'title' },
      { id: 'k1', name: 'Kind', type: 'select' },
    ])
  })

  it('creates a page under a data source and trashes with in_trash', async () => {
    const { client, fetch } = setup([reply(200, { id: 'page1' }), reply(200, { id: 'page1' })])
    expect(await client.createPage('ds1', { title: {} }, [])).toEqual({ id: 'page1' })
    await client.trashPage('page1')
    const create = JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(create.parent).toEqual({ type: 'data_source_id', data_source_id: 'ds1' })
    const trash = fetch.mock.calls[1] as unknown as [string, RequestInit]
    expect(trash[0]).toBe('https://api.notion.com/v1/pages/page1')
    expect(JSON.parse(trash[1].body as string)).toEqual({ in_trash: true })
  })

  it('replaces a page body: deletes every old block, then appends', async () => {
    const { client, fetch } = setup([
      reply(200, { results: [{ id: 'b1' }, { id: 'b2' }], has_more: false, next_cursor: null }),
      reply(200, {}),
      reply(200, {}),
      reply(200, {}),
    ])
    await client.replaceBody('page1', [{ type: 'paragraph' }])
    const calls = fetch.mock.calls.map((call) => {
      const [url, init] = call as unknown as [string, RequestInit]
      return `${init.method} ${url.replace('https://api.notion.com/v1', '')}`
    })
    expect(calls).toEqual([
      'GET /blocks/page1/children?page_size=100',
      'DELETE /blocks/b1',
      'DELETE /blocks/b2',
      'PATCH /blocks/page1/children',
    ])
  })
})
```

- [ ] **Step 3: Run it to verify it fails**

Run: `npx vitest run src/lib/integrations/notion/client.test.ts`
Expected: FAIL, cannot resolve `./client`.

- [ ] **Step 4: Implement** `src/lib/integrations/notion/client.ts`

```ts
import 'server-only'

import type { NotionDataSource, NotionProperty } from './types'

/** Pinned on purpose; see docs/features/notion-export.md before changing it. */
export const NOTION_VERSION = '2025-09-03'
const API = 'https://api.notion.com/v1'

/** Notion allows an average of 3 requests a second per integration. */
export const MIN_REQUEST_GAP_MS = 350
const MAX_RETRY_WAIT_SECONDS = 10

export class NotionApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'NotionApiError'
  }
}

export interface NotionBotUser {
  object: 'user'
  type: string
  bot?: { workspace_name?: string | null }
}

interface ClientOptions {
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  now?: () => number
}

type RichText = { plain_text?: string }

interface Paged<T> {
  results: T[]
  has_more: boolean
  next_cursor: string | null
}

export function createNotionClient(secret: string, options: ClientOptions = {}) {
  const doFetch = options.fetch ?? fetch
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const now = options.now ?? Date.now
  let lastRequestAt = Number.NEGATIVE_INFINITY

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const wait = lastRequestAt + MIN_REQUEST_GAP_MS - now()
      if (wait > 0) await sleep(wait)
      lastRequestAt = now()

      const response = await doFetch(`${API}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${secret}`,
          'Notion-Version': NOTION_VERSION,
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
      })
      if (response.ok) return (await response.json()) as T

      const data = (await response.json().catch(() => ({}))) as { code?: string; message?: string }
      if ((response.status === 429 || response.status === 529) && attempt === 0) {
        const seconds = Number(response.headers.get('retry-after'))
        const waitSeconds = Number.isFinite(seconds) && seconds > 0 ? seconds : 1
        await sleep(Math.min(waitSeconds, MAX_RETRY_WAIT_SECONDS) * 1000)
        continue
      }
      throw new NotionApiError(response.status, data.code ?? 'unknown', data.message ?? `Notion answered ${response.status}.`)
    }
  }

  return {
    /** The integration's bot user: validates the secret. */
    me: () => request<NotionBotUser>('GET', '/users/me'),

    /** Every data source shared with the integration. */
    async searchDataSources(): Promise<NotionDataSource[]> {
      const sources: NotionDataSource[] = []
      let cursor: string | null = null
      do {
        const page: Paged<{ id: string; title?: RichText[] }> = await request('POST', '/search', {
          filter: { property: 'object', value: 'data_source' },
          page_size: 100,
          ...(cursor ? { start_cursor: cursor } : {}),
        })
        for (const result of page.results) {
          const title = (result.title ?? []).map((part) => part.plain_text ?? '').join('').trim()
          sources.push({ id: result.id, title: title || 'Untitled' })
        }
        cursor = page.has_more ? page.next_cursor : null
      } while (cursor)
      return sources
    },

    /** The data source's columns. */
    async getDataSource(id: string): Promise<NotionProperty[]> {
      const source = await request<{ properties: Record<string, NotionProperty> }>('GET', `/data_sources/${id}`)
      return Object.values(source.properties).map(({ id: propertyId, name, type }) => ({ id: propertyId, name, type }))
    },

    createPage: (dataSourceId: string, properties: Record<string, unknown>, children: unknown[]) =>
      request<{ id: string }>('POST', '/pages', {
        parent: { type: 'data_source_id', data_source_id: dataSourceId },
        properties,
        children,
      }),

    updatePage: (pageId: string, properties: Record<string, unknown>) =>
      request<{ id: string }>('PATCH', `/pages/${pageId}`, { properties }),

    trashPage: (pageId: string) => request<{ id: string }>('PATCH', `/pages/${pageId}`, { in_trash: true }),

    /** Deletes every block of the page, then appends `children`. */
    async replaceBody(pageId: string, children: unknown[]): Promise<void> {
      const blockIds: string[] = []
      let cursor: string | null = null
      do {
        const query: string = `?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`
        const page: Paged<{ id: string }> = await request('GET', `/blocks/${pageId}/children${query}`)
        blockIds.push(...page.results.map((block) => block.id))
        cursor = page.has_more ? page.next_cursor : null
      } while (cursor)
      for (const blockId of blockIds) await request('DELETE', `/blocks/${blockId}`)
      if (children.length > 0) await request('PATCH', `/blocks/${pageId}/children`, { children })
    },
  }
}

export type NotionClient = ReturnType<typeof createNotionClient>
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/lib/integrations/notion/client.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 6: Commit**

```bash
git add src/lib/integrations/notion/types.ts src/lib/integrations/notion/client.ts src/lib/integrations/notion/client.test.ts
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(notion): a pinned, rate-limited Notion API client

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Insights, page properties and the sync planner

**Files:**
- Create: `src/lib/integrations/notion/insights.ts`, `src/lib/integrations/notion/properties.ts`, `src/lib/integrations/notion/plan.ts`
- Create: `src/lib/integrations/notion/insights.test.ts`, `src/lib/integrations/notion/properties.test.ts`, `src/lib/integrations/notion/plan.test.ts`

**Interfaces:**
- Consumes: `mapInsightRows`, `ResponseInsightRow` from `src/lib/journal-insights.ts`; types from Task 3.
- Produces:
  - `insightTitle(explicit: string | null, body: string, type: NotionInsightType): string`
  - `toNotionInsights(rows: ResponseInsightRow[], appUrl: string): NotionInsight[]`
  - `loadNotionInsights(supabase: SupabaseClient, userId: string, appUrl: string): Promise<NotionInsight[]>` (throws on a failed read)
  - `buildPageProperties(insight: NotionInsight, mapping: NotionMapping, schema: NotionProperty[]): { properties: Record<string, unknown>; skipped: MappingField[] }`
  - `buildBodyBlocks(body: string): unknown[]`
  - `hashInsight(insight: NotionInsight, mapping: NotionMapping): string`
  - `type SyncOperation = { kind: 'create'; insight; hash } | { kind: 'update'; insight; hash; pageId } | { kind: 'trash'; entryId; fieldId; pageId }`
  - `planNotionSync(insights: NotionInsight[], rows: SyncedRow[], mapping: NotionMapping): SyncOperation[]`

- [ ] **Step 1: Write the failing tests**

`src/lib/integrations/notion/insights.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import type { ResponseInsightRow } from '@/lib/journal-insights'
import { insightTitle, toNotionInsights } from './insights'

function row(overrides: Partial<ResponseInsightRow> = {}): ResponseInsightRow {
  return {
    id: 'r1',
    entry_id: 'e1',
    field_id: 'f1',
    value_text: 'Shipped the login redesign\nIt took two evenings.',
    value_json: null,
    insight_type: 'win',
    topic_tags: ['work'],
    insight_marked_at: '2026-12-10T20:00:00Z',
    insight_is_favorite: false,
    created_at: '2026-12-10T20:00:00Z',
    template_fields: { label: 'What went well?' },
    journal_entries: { entry_date: '2026-12-10', journal_templates: null },
    ...overrides,
  }
}

describe('insightTitle', () => {
  it('uses the answer’s own title first', () => {
    expect(insightTitle('Spaced repetition', 'Long note', 'learning')).toBe('Spaced repetition')
  })

  it('falls back to the first non-empty line', () => {
    expect(insightTitle(null, '\n  First line  \nSecond', 'idea')).toBe('First line')
  })

  it('cuts at 100 characters with an ellipsis', () => {
    const title = insightTitle(null, 'x'.repeat(150), 'win')
    expect(title).toHaveLength(100)
    expect(title.endsWith('…')).toBe(true)
  })

  it('names an empty one by its type', () => {
    expect(insightTitle(null, '   ', 'learning')).toBe('Untitled learning')
  })
})

describe('toNotionInsights', () => {
  it('keeps wins, ideas and learnings with the entry date, tags and link', () => {
    const insights = toNotionInsights(
      [row(), row({ id: 'r2', field_id: 'f2', insight_type: 'problem' })],
      'https://uselifequest.com/'
    )
    expect(insights).toEqual([
      {
        entryId: 'e1',
        fieldId: 'f1',
        type: 'win',
        title: 'Shipped the login redesign',
        body: 'Shipped the login redesign\nIt took two evenings.',
        date: '2026-12-10',
        tags: ['work'],
        link: 'https://uselifequest.com/journal/e1',
      },
    ])
  })
})
```

`src/lib/integrations/notion/properties.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { buildBodyBlocks, buildPageProperties } from './properties'
import type { NotionInsight, NotionProperty } from './types'

const insight: NotionInsight = {
  entryId: 'e1',
  fieldId: 'f1',
  type: 'idea',
  title: 'Weekly review',
  body: 'Do a weekly review',
  date: '2026-12-10',
  tags: ['habits, routines', 'focus', 'focus'],
  link: 'https://uselifequest.com/journal/e1',
}

const schema: NotionProperty[] = [
  { id: 'title', name: 'Name', type: 'title' },
  { id: 'k', name: 'Kind', type: 'select' },
  { id: 'd', name: 'When', type: 'date' },
  { id: 't', name: 'Topics', type: 'multi_select' },
  { id: 'u', name: 'Source', type: 'url' },
]

describe('buildPageProperties', () => {
  it('fills every mapped column by property id', () => {
    const { properties, skipped } = buildPageProperties(insight, { type: 'k', date: 'd', tags: 't', link: 'u' }, schema)
    expect(skipped).toEqual([])
    expect(properties).toEqual({
      title: { title: [{ type: 'text', text: { content: 'Weekly review' } }] },
      k: { select: { name: 'Idea' } },
      d: { date: { start: '2026-12-10' } },
      t: { multi_select: [{ name: 'habits routines' }, { name: 'focus' }] },
      u: { url: 'https://uselifequest.com/journal/e1' },
    })
  })

  it('leaves out fields set to "don\'t send"', () => {
    const { properties } = buildPageProperties(insight, { type: null, date: null, tags: null, link: null }, schema)
    expect(Object.keys(properties)).toEqual(['title'])
  })

  it('skips a mapped column that is gone or has the wrong type', () => {
    const { properties, skipped } = buildPageProperties(insight, { type: 'gone', date: 'k', tags: null, link: null }, schema)
    expect(skipped).toEqual(['type', 'date'])
    expect(Object.keys(properties)).toEqual(['title'])
  })

  it('throws without a title column', () => {
    expect(() => buildPageProperties(insight, { type: null, date: null, tags: null, link: null }, [])).toThrow(
      'The Notion database has no title column.'
    )
  })
})

describe('buildBodyBlocks', () => {
  it('splits the text into paragraphs of at most 2000 characters', () => {
    const blocks = buildBodyBlocks('a'.repeat(4500)) as { paragraph: { rich_text: { text: { content: string } }[] } }[]
    expect(blocks.map((block) => block.paragraph.rich_text[0].text.content.length)).toEqual([2000, 2000, 500])
  })

  it('returns nothing for empty text', () => {
    expect(buildBodyBlocks('  ')).toEqual([])
  })
})
```

`src/lib/integrations/notion/plan.test.ts`:

```ts
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { hashInsight, planNotionSync } from './plan'
import type { NotionInsight, NotionMapping } from './types'

const mapping: NotionMapping = { type: 'k', date: null, tags: null, link: null }

function insight(overrides: Partial<NotionInsight> = {}): NotionInsight {
  return {
    entryId: 'e1',
    fieldId: 'f1',
    type: 'win',
    title: 'A win',
    body: 'A win',
    date: '2026-12-10',
    tags: [],
    link: 'https://x/journal/e1',
    ...overrides,
  }
}

describe('planNotionSync', () => {
  it('creates a page for an answer without a sync row', () => {
    const ops = planNotionSync([insight()], [], mapping)
    expect(ops).toEqual([{ kind: 'create', insight: insight(), hash: hashInsight(insight(), mapping) }])
  })

  it('does nothing when the hash is unchanged', () => {
    const row = { entryId: 'e1', fieldId: 'f1', notionPageId: 'p1', contentHash: hashInsight(insight(), mapping) }
    expect(planNotionSync([insight()], [row], mapping)).toEqual([])
  })

  it('updates when the answer or the mapping changed', () => {
    const row = { entryId: 'e1', fieldId: 'f1', notionPageId: 'p1', contentHash: hashInsight(insight(), mapping) }
    expect(planNotionSync([insight({ body: 'Changed' })], [row], mapping)[0]).toMatchObject({ kind: 'update', pageId: 'p1' })
    expect(planNotionSync([insight()], [row], { ...mapping, date: 'd' })[0]).toMatchObject({ kind: 'update', pageId: 'p1' })
  })

  it('trashes a page whose answer lost its label or entry', () => {
    const row = { entryId: 'e9', fieldId: 'f9', notionPageId: 'p9', contentHash: 'x' }
    expect(planNotionSync([], [row], mapping)).toEqual([{ kind: 'trash', entryId: 'e9', fieldId: 'f9', pageId: 'p9' }])
  })

  it('orders creates and updates oldest first, trashes last', () => {
    const row = { entryId: 'gone', fieldId: 'f', notionPageId: 'p', contentHash: 'x' }
    const ops = planNotionSync(
      [insight({ entryId: 'new', date: '2026-12-10' }), insight({ entryId: 'old', date: '2026-01-01' })],
      [row],
      mapping
    )
    expect(ops.map((op) => (op.kind === 'trash' ? 'trash' : op.insight.entryId))).toEqual(['old', 'new', 'trash'])
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/lib/integrations/notion/insights.test.ts src/lib/integrations/notion/properties.test.ts src/lib/integrations/notion/plan.test.ts`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement** `src/lib/integrations/notion/insights.ts`

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import { mapInsightRows, type ResponseInsightRow } from '@/lib/journal-insights'
import { NOTION_INSIGHT_TYPES, NOTION_TYPE_NAMES, type NotionInsight, type NotionInsightType } from './types'

const TITLE_MAX = 100

function isNotionInsightType(value: string): value is NotionInsightType {
  return (NOTION_INSIGHT_TYPES as readonly string[]).includes(value)
}

/** The answer's own title, else its first line; cut to 100 characters. */
export function insightTitle(explicit: string | null, body: string, type: NotionInsightType): string {
  const source = explicit?.trim() || body.split('\n').map((line) => line.trim()).find(Boolean) || ''
  if (!source) return `Untitled ${NOTION_TYPE_NAMES[type].toLowerCase()}`
  return source.length > TITLE_MAX ? `${source.slice(0, TITLE_MAX - 1).trimEnd()}…` : source
}

/** Labelled answers as the insights page reads them, limited to win, idea and learning. */
export function toNotionInsights(rows: ResponseInsightRow[], appUrl: string): NotionInsight[] {
  const base = appUrl.replace(/\/+$/, '')
  return mapInsightRows(rows, []).flatMap((item) => {
    if (!isNotionInsightType(item.type) || !item.fieldId) return []
    return [{
      entryId: item.entryId,
      fieldId: item.fieldId,
      type: item.type,
      title: insightTitle(item.title, item.answer, item.type),
      body: item.answer,
      date: item.entryDate,
      tags: item.tags,
      link: `${base}/journal/${item.entryId}`,
    }]
  })
}

/**
 * The user's wins, ideas and learnings. Throws on a failed read: an empty
 * result would otherwise trash every page in Notion.
 */
export async function loadNotionInsights(
  supabase: SupabaseClient,
  userId: string,
  appUrl: string
): Promise<NotionInsight[]> {
  const { data, error } = await supabase
    .from('journal_responses')
    .select(`
      id,
      entry_id,
      field_id,
      value_text,
      value_json,
      insight_type,
      topic_tags,
      insight_marked_at,
      insight_is_favorite,
      created_at,
      template_fields(label),
      journal_entries!inner(
        entry_date,
        journal_templates(id, name, icon)
      )
    `)
    .eq('journal_entries.user_id', userId)
    .in('insight_type', [...NOTION_INSIGHT_TYPES])

  if (error) throw new Error(`Could not read your journal answers: ${error.message}`)
  return toNotionInsights((data ?? []) as unknown as ResponseInsightRow[], appUrl)
}
```

- [ ] **Step 4: Implement** `src/lib/integrations/notion/properties.ts`

```ts
import {
  MAPPING_FIELDS,
  MAPPING_PROPERTY_TYPE,
  NOTION_TYPE_NAMES,
  type MappingField,
  type NotionInsight,
  type NotionMapping,
  type NotionProperty,
} from './types'

const TEXT_LIMIT = 2000
const MAX_BLOCKS = 100

const richText = (content: string) => [{ type: 'text', text: { content } }]

function tagNames(tags: string[]): string[] {
  const names = tags.map((tag) => tag.replace(/,/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean)
  return [...new Set(names)]
}

function valueFor(field: MappingField, insight: NotionInsight): unknown {
  switch (field) {
    case 'type':
      return { select: { name: NOTION_TYPE_NAMES[insight.type] } }
    case 'date':
      return { date: { start: insight.date } }
    case 'tags':
      return { multi_select: tagNames(insight.tags).map((name) => ({ name })) }
    case 'link':
      return { url: insight.link }
  }
}

/**
 * The page's properties, keyed by Notion property id. A mapped column that
 * no longer exists or has another type is left out and reported in `skipped`.
 */
export function buildPageProperties(
  insight: NotionInsight,
  mapping: NotionMapping,
  schema: NotionProperty[]
): { properties: Record<string, unknown>; skipped: MappingField[] } {
  const title = schema.find((property) => property.type === 'title')
  if (!title) throw new Error('The Notion database has no title column.')

  const properties: Record<string, unknown> = { [title.id]: { title: richText(insight.title.slice(0, TEXT_LIMIT)) } }
  const skipped: MappingField[] = []
  for (const field of MAPPING_FIELDS) {
    const id = mapping[field]
    if (!id) continue
    const property = schema.find((candidate) => candidate.id === id)
    if (!property || property.type !== MAPPING_PROPERTY_TYPE[field]) {
      skipped.push(field)
      continue
    }
    properties[id] = valueFor(field, insight)
  }
  return { properties, skipped }
}

/** The full answer as paragraphs of at most 2000 characters (at most 100 blocks). */
export function buildBodyBlocks(body: string): unknown[] {
  const text = body.trim()
  const blocks: unknown[] = []
  for (let start = 0; start < text.length && blocks.length < MAX_BLOCKS; start += TEXT_LIMIT) {
    blocks.push({
      object: 'block',
      type: 'paragraph',
      paragraph: { rich_text: richText(text.slice(start, start + TEXT_LIMIT)) },
    })
  }
  return blocks
}
```

- [ ] **Step 5: Implement** `src/lib/integrations/notion/plan.ts`

```ts
import { createHash } from 'node:crypto'
import type { NotionInsight, NotionMapping, SyncedRow } from './types'

export type SyncOperation =
  | { kind: 'create'; insight: NotionInsight; hash: string }
  | { kind: 'update'; insight: NotionInsight; hash: string; pageId: string }
  | { kind: 'trash'; entryId: string; fieldId: string; pageId: string }

/** Everything that ends up in Notion: a change to any of it updates the page. */
export function hashInsight(insight: NotionInsight, mapping: NotionMapping): string {
  const content = [
    insight.title,
    insight.body,
    insight.type,
    insight.date,
    insight.tags,
    insight.link,
    mapping.type,
    mapping.date,
    mapping.tags,
    mapping.link,
  ]
  return createHash('sha256').update(JSON.stringify(content)).digest('hex')
}

const keyOf = (entryId: string, fieldId: string) => `${entryId}:${fieldId}`

/**
 * What it takes to make Notion match LifeQuest: create, update (oldest
 * first) and trash (last). Pure; `runNotionSync` applies it.
 */
export function planNotionSync(insights: NotionInsight[], rows: SyncedRow[], mapping: NotionMapping): SyncOperation[] {
  const synced = new Map(rows.map((row) => [keyOf(row.entryId, row.fieldId), row]))
  const current = new Set<string>()
  const writes: Extract<SyncOperation, { insight: NotionInsight }>[] = []

  for (const insight of insights) {
    const key = keyOf(insight.entryId, insight.fieldId)
    current.add(key)
    const hash = hashInsight(insight, mapping)
    const row = synced.get(key)
    if (!row) writes.push({ kind: 'create', insight, hash })
    else if (row.contentHash !== hash) writes.push({ kind: 'update', insight, hash, pageId: row.notionPageId })
  }

  writes.sort(
    (a, b) =>
      a.insight.date.localeCompare(b.insight.date) ||
      keyOf(a.insight.entryId, a.insight.fieldId).localeCompare(keyOf(b.insight.entryId, b.insight.fieldId))
  )

  const trashes: SyncOperation[] = rows
    .filter((row) => !current.has(keyOf(row.entryId, row.fieldId)))
    .map((row) => ({ kind: 'trash', entryId: row.entryId, fieldId: row.fieldId, pageId: row.notionPageId }))

  return [...writes, ...trashes]
}
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/lib/integrations/notion/insights.test.ts src/lib/integrations/notion/properties.test.ts src/lib/integrations/notion/plan.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/integrations/notion/insights.ts src/lib/integrations/notion/properties.ts src/lib/integrations/notion/plan.ts src/lib/integrations/notion/*.test.ts
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(notion): insights, page properties and the reconcile planner

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The store and the sync run

**Files:**
- Create: `src/lib/integrations/notion/store.ts`
- Create: `src/lib/integrations/notion/sync.ts`
- Create: `src/lib/integrations/notion/sync.test.ts`

**Interfaces:**
- Consumes: Tasks 3 and 4.
- Produces:
  - `interface NotionConnectionRow { id: string; userId: string; secretCiphertext: string; settings: NotionSettings; status: ConnectionStatus; lastSyncedAt: string | null; lastError: string | null }`
  - `interface NotionStore` with the methods below, and `createNotionStore(db: SupabaseClient): NotionStore`
  - `MAX_WRITES_PER_RUN = 25`, `LOCK_SECONDS = 60`
  - `interface SyncResult { created: number; updated: number; trashed: number; remaining: number; error: string | null }`
  - `runNotionSync(deps: { userId: string; connection: NotionConnectionRow; store: NotionStore; client: Pick<NotionClient, 'getDataSource' | 'createPage' | 'updatePage' | 'trashPage' | 'replaceBody'>; loadInsights: () => Promise<NotionInsight[]> }): Promise<SyncResult>`
  - `describeNotionError(error: unknown): string`

- [ ] **Step 1: Implement** `src/lib/integrations/notion/store.ts` (a thin data layer; it is exercised through the routes and the fake in the sync test)

```ts
import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { EMPTY_MAPPING, type ConnectionStatus, type NotionSettings, type SyncedRow } from './types'

const PROVIDER = 'notion'

export interface NotionConnectionRow {
  id: string
  userId: string
  secretCiphertext: string
  settings: NotionSettings
  status: ConnectionStatus
  lastSyncedAt: string | null
  lastError: string | null
}

export interface NotionStore {
  getConnection(userId: string): Promise<NotionConnectionRow | null>
  /** A new or replaced secret: status 'setup', earlier settings kept. */
  saveSecret(userId: string, secretCiphertext: string, workspaceName: string | null): Promise<void>
  saveSettings(userId: string, settings: NotionSettings, status: ConnectionStatus): Promise<void>
  deleteConnection(userId: string): Promise<void>
  /** True when this run got the lock. */
  acquireLock(connectionId: string, seconds: number): Promise<boolean>
  /** Records the run's outcome and releases the lock. */
  finishRun(connectionId: string, outcome: { error: string | null; status?: ConnectionStatus }): Promise<void>
  listSynced(userId: string): Promise<SyncedRow[]>
  countSynced(userId: string): Promise<number>
  upsertSynced(userId: string, row: SyncedRow): Promise<void>
  deleteSynced(userId: string, entryId: string, fieldId: string): Promise<void>
  deleteAllSynced(userId: string): Promise<void>
}

interface ConnectionRecord {
  id: string
  user_id: string
  secret_ciphertext: string
  settings: Partial<NotionSettings> | null
  status: ConnectionStatus
  last_synced_at: string | null
  last_error: string | null
}

function settingsOf(raw: Partial<NotionSettings> | null): NotionSettings {
  return {
    dataSourceId: raw?.dataSourceId ?? null,
    dataSourceTitle: raw?.dataSourceTitle ?? null,
    workspaceName: raw?.workspaceName ?? null,
    mapping: { ...EMPTY_MAPPING, ...(raw?.mapping ?? {}) },
  }
}

function check(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

export function createNotionStore(db: SupabaseClient): NotionStore {
  const connections = () => db.from('integration_connections')
  const synced = () => db.from('notion_synced_insights')

  async function getConnection(userId: string): Promise<NotionConnectionRow | null> {
    const { data, error } = await connections()
      .select('id, user_id, secret_ciphertext, settings, status, last_synced_at, last_error')
      .eq('user_id', userId)
      .eq('provider', PROVIDER)
      .maybeSingle()
    check(error)
    if (!data) return null
    const row = data as ConnectionRecord
    return {
      id: row.id,
      userId: row.user_id,
      secretCiphertext: row.secret_ciphertext,
      settings: settingsOf(row.settings),
      status: row.status,
      lastSyncedAt: row.last_synced_at,
      lastError: row.last_error,
    }
  }

  return {
    getConnection,

    async saveSecret(userId, secretCiphertext, workspaceName) {
      const existing = await getConnection(userId)
      const settings = { ...(existing?.settings ?? settingsOf(null)), workspaceName }
      const { error } = await connections().upsert(
        {
          user_id: userId,
          provider: PROVIDER,
          secret_ciphertext: secretCiphertext,
          settings,
          status: 'setup',
          last_error: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,provider' }
      )
      check(error)
    },

    async saveSettings(userId, settings, status) {
      const { error } = await connections()
        .update({ settings, status, last_error: null, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('provider', PROVIDER)
      check(error)
    },

    async deleteConnection(userId) {
      const { error: rowsError } = await synced().delete().eq('user_id', userId)
      check(rowsError)
      const { error } = await connections().delete().eq('user_id', userId).eq('provider', PROVIDER)
      check(error)
    },

    async acquireLock(connectionId, seconds) {
      const now = new Date()
      const until = new Date(now.getTime() + seconds * 1000).toISOString()
      const { data, error } = await connections()
        .update({ sync_locked_until: until })
        .eq('id', connectionId)
        .or(`sync_locked_until.is.null,sync_locked_until.lt.${now.toISOString()}`)
        .select('id')
      check(error)
      return (data ?? []).length > 0
    },

    async finishRun(connectionId, { error: runError, status }) {
      const now = new Date().toISOString()
      const { error } = await connections()
        .update({
          sync_locked_until: null,
          last_error: runError,
          ...(runError ? {} : { last_synced_at: now }),
          ...(status ? { status } : {}),
          updated_at: now,
        })
        .eq('id', connectionId)
      check(error)
    },

    async listSynced(userId) {
      const { data, error } = await synced()
        .select('entry_id, field_id, notion_page_id, content_hash')
        .eq('user_id', userId)
      check(error)
      return ((data ?? []) as { entry_id: string; field_id: string; notion_page_id: string; content_hash: string }[]).map(
        (row) => ({ entryId: row.entry_id, fieldId: row.field_id, notionPageId: row.notion_page_id, contentHash: row.content_hash })
      )
    },

    async countSynced(userId) {
      const { count, error } = await synced().select('entry_id', { count: 'exact', head: true }).eq('user_id', userId)
      check(error)
      return count ?? 0
    },

    async upsertSynced(userId, row) {
      const { error } = await synced().upsert(
        {
          user_id: userId,
          entry_id: row.entryId,
          field_id: row.fieldId,
          notion_page_id: row.notionPageId,
          content_hash: row.contentHash,
          synced_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,entry_id,field_id' }
      )
      check(error)
    },

    async deleteSynced(userId, entryId, fieldId) {
      const { error } = await synced().delete().eq('user_id', userId).eq('entry_id', entryId).eq('field_id', fieldId)
      check(error)
    },

    async deleteAllSynced(userId) {
      const { error } = await synced().delete().eq('user_id', userId)
      check(error)
    },
  }
}
```

- [ ] **Step 2: Write the failing test** `src/lib/integrations/notion/sync.test.ts`

```ts
// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { NotionApiError } from './client'
import { hashInsight } from './plan'
import type { NotionConnectionRow, NotionStore } from './store'
import { MAX_WRITES_PER_RUN, runNotionSync } from './sync'
import type { NotionInsight, NotionMapping, SyncedRow } from './types'

const mapping: NotionMapping = { type: 'k', date: null, tags: null, link: null }

const connection: NotionConnectionRow = {
  id: 'c1',
  userId: 'u1',
  secretCiphertext: 'v1:x:y:z',
  settings: { dataSourceId: 'ds1', dataSourceTitle: 'Journal', workspaceName: 'Home', mapping },
  status: 'connected',
  lastSyncedAt: null,
  lastError: null,
}

function insight(n: number): NotionInsight {
  return {
    entryId: `e${n}`,
    fieldId: 'f',
    type: 'win',
    title: `Win ${n}`,
    body: `Win ${n}`,
    date: `2026-12-${String(n % 28 + 1).padStart(2, '0')}`,
    tags: [],
    link: `https://x/journal/e${n}`,
  }
}

function fakeStore(rows: SyncedRow[] = [], lock = true) {
  const store = {
    rows: [...rows],
    finished: [] as { error: string | null; status?: string }[],
    getConnection: vi.fn(),
    saveSecret: vi.fn(),
    saveSettings: vi.fn(),
    deleteConnection: vi.fn(),
    acquireLock: vi.fn(async () => lock),
    finishRun: vi.fn(async (_id: string, outcome: { error: string | null; status?: string }) => {
      store.finished.push(outcome)
    }),
    listSynced: vi.fn(async () => store.rows),
    countSynced: vi.fn(async () => store.rows.length),
    upsertSynced: vi.fn(async (_u: string, row: SyncedRow) => {
      store.rows = [...store.rows.filter((r) => r.entryId !== row.entryId || r.fieldId !== row.fieldId), row]
    }),
    deleteSynced: vi.fn(async (_u: string, entryId: string, fieldId: string) => {
      store.rows = store.rows.filter((r) => r.entryId !== entryId || r.fieldId !== fieldId)
    }),
    deleteAllSynced: vi.fn(),
  }
  return store
}

function fakeClient() {
  let pages = 0
  return {
    getDataSource: vi.fn(async () => [
      { id: 'title', name: 'Name', type: 'title' },
      { id: 'k', name: 'Kind', type: 'select' },
    ]),
    createPage: vi.fn(async () => ({ id: `page${++pages}` })),
    updatePage: vi.fn(async () => ({ id: 'page' })),
    trashPage: vi.fn(async () => ({ id: 'page' })),
    replaceBody: vi.fn(async () => {}),
  }
}

function run(store: ReturnType<typeof fakeStore>, client: ReturnType<typeof fakeClient>, insights: NotionInsight[]) {
  return runNotionSync({
    userId: 'u1',
    connection,
    store: store as unknown as NotionStore,
    client,
    loadInsights: async () => insights,
  })
}

describe('runNotionSync', () => {
  it('creates pages and records them', async () => {
    const store = fakeStore()
    const client = fakeClient()
    const result = await run(store, client, [insight(1), insight(2)])
    expect(result).toEqual({ created: 2, updated: 0, trashed: 0, remaining: 0, error: null })
    expect(store.rows.map((row) => row.notionPageId)).toEqual(['page1', 'page2'])
    expect(store.finished).toEqual([{ error: null, status: undefined }])
  })

  it('stops after 25 writes and reports what is left', async () => {
    const store = fakeStore()
    const client = fakeClient()
    const insights = Array.from({ length: 30 }, (_, n) => insight(n))
    const result = await run(store, client, insights)
    expect(result.created).toBe(MAX_WRITES_PER_RUN)
    expect(result.remaining).toBe(5)
  })

  it('returns -1 without touching anything when another run holds the lock', async () => {
    const store = fakeStore([], false)
    const client = fakeClient()
    const result = await run(store, client, [insight(1)])
    expect(result.remaining).toBe(-1)
    expect(client.createPage).not.toHaveBeenCalled()
    expect(store.finishRun).not.toHaveBeenCalled()
  })

  it('updates a changed answer and trashes one that lost its label', async () => {
    const stale = { entryId: 'e1', fieldId: 'f', notionPageId: 'p1', contentHash: 'old' }
    const gone = { entryId: 'e9', fieldId: 'f', notionPageId: 'p9', contentHash: 'x' }
    const store = fakeStore([stale, gone])
    const client = fakeClient()
    const result = await run(store, client, [insight(1)])
    expect(result).toMatchObject({ updated: 1, trashed: 1 })
    expect(client.updatePage).toHaveBeenCalledWith('p1', expect.any(Object))
    expect(client.replaceBody).toHaveBeenCalledWith('p1', expect.any(Array))
    expect(client.trashPage).toHaveBeenCalledWith('p9')
    expect(store.rows).toEqual([{ ...stale, contentHash: hashInsight(insight(1), mapping) }])
  })

  it('recreates a page that was deleted in Notion', async () => {
    const store = fakeStore([{ entryId: 'e1', fieldId: 'f', notionPageId: 'p1', contentHash: 'old' }])
    const client = fakeClient()
    client.updatePage.mockRejectedValueOnce(new NotionApiError(404, 'object_not_found', 'Could not find page'))
    const result = await run(store, client, [insight(1)])
    expect(result).toMatchObject({ created: 1, updated: 0 })
    expect(store.rows[0].notionPageId).toBe('page1')
  })

  it('marks the connection broken when Notion rejects the secret', async () => {
    const store = fakeStore()
    const client = fakeClient()
    client.getDataSource.mockRejectedValueOnce(new NotionApiError(401, 'unauthorized', 'API token is invalid.'))
    const result = await run(store, client, [insight(1)])
    expect(result.error).toBe('Notion no longer accepts the saved secret. Reconnect to continue.')
    expect(store.finished).toEqual([{ error: result.error, status: 'error' }])
  })

  it('changes nothing when the answers cannot be read', async () => {
    const store = fakeStore([{ entryId: 'e1', fieldId: 'f', notionPageId: 'p1', contentHash: 'x' }])
    const client = fakeClient()
    const result = await runNotionSync({
      userId: 'u1',
      connection,
      store: store as unknown as NotionStore,
      client,
      loadInsights: async () => {
        throw new Error('Could not read your journal answers: timeout')
      },
    })
    expect(client.trashPage).not.toHaveBeenCalled()
    expect(result.error).toContain('Could not read your journal answers')
    expect(store.finishRun).toHaveBeenCalledTimes(1)
  })

  it('reports a mapped column that no longer fits, and still syncs the title', async () => {
    const store = fakeStore()
    const client = fakeClient()
    client.getDataSource.mockResolvedValueOnce([{ id: 'title', name: 'Name', type: 'title' }])
    const result = await run(store, client, [insight(1)])
    expect(result.created).toBe(1)
    expect(result.error).toBe('These mapped columns no longer exist or changed type: Type. Edit the mapping.')
  })
})
```

- [ ] **Step 3: Run it to verify it fails**

Run: `npx vitest run src/lib/integrations/notion/sync.test.ts`
Expected: FAIL, cannot resolve `./sync`.

- [ ] **Step 4: Implement** `src/lib/integrations/notion/sync.ts`

```ts
import 'server-only'

import { NotionApiError, type NotionClient } from './client'
import { planNotionSync } from './plan'
import { buildBodyBlocks, buildPageProperties } from './properties'
import type { NotionConnectionRow, NotionStore } from './store'
import { MAPPING_LABELS, type ConnectionStatus, type MappingField, type NotionInsight } from './types'

export const MAX_WRITES_PER_RUN = 25
export const LOCK_SECONDS = 60

export interface SyncResult {
  created: number
  updated: number
  trashed: number
  /** Operations left for a later run; -1 when another run held the lock. */
  remaining: number
  error: string | null
}

export const SECRET_REJECTED = 'Notion no longer accepts the saved secret. Reconnect to continue.'

/** Plain words for the card; never includes the secret. */
export function describeNotionError(error: unknown): string {
  if (error instanceof NotionApiError) {
    if (error.status === 401) return SECRET_REJECTED
    if (error.status === 404) return 'The database is no longer shared with your integration. Share it again in Notion.'
    return `Notion: ${error.message}`
  }
  return error instanceof Error ? error.message : 'Sending to Notion failed.'
}

const isNotFound = (error: unknown) => error instanceof NotionApiError && error.status === 404

interface SyncDeps {
  userId: string
  connection: NotionConnectionRow
  store: NotionStore
  client: Pick<NotionClient, 'getDataSource' | 'createPage' | 'updatePage' | 'trashPage' | 'replaceBody'>
  loadInsights: () => Promise<NotionInsight[]>
}

/** One reconcile run: see docs/features/notion-export.md#sync. */
export async function runNotionSync({ userId, connection, store, client, loadInsights }: SyncDeps): Promise<SyncResult> {
  const result: SyncResult = { created: 0, updated: 0, trashed: 0, remaining: 0, error: null }
  if (!(await store.acquireLock(connection.id, LOCK_SECONDS))) return { ...result, remaining: -1 }

  let status: ConnectionStatus | undefined
  const skipped = new Set<MappingField>()
  try {
    const { dataSourceId, mapping } = connection.settings
    if (!dataSourceId) throw new Error('Pick a Notion database first.')
    const [insights, rows, schema] = await Promise.all([loadInsights(), store.listSynced(userId), client.getDataSource(dataSourceId)])

    const operations = planNotionSync(insights, rows, mapping)
    const batch = operations.slice(0, MAX_WRITES_PER_RUN)
    result.remaining = operations.length - batch.length

    for (const operation of batch) {
      if (operation.kind === 'trash') {
        try {
          await client.trashPage(operation.pageId)
        } catch (error) {
          if (!isNotFound(error)) throw error
        }
        await store.deleteSynced(userId, operation.entryId, operation.fieldId)
        result.trashed++
        continue
      }

      const { insight, hash } = operation
      const { properties, skipped: missing } = buildPageProperties(insight, mapping, schema)
      missing.forEach((field) => skipped.add(field))
      const children = buildBodyBlocks(insight.body)

      if (operation.kind === 'update') {
        try {
          await client.updatePage(operation.pageId, properties)
          await client.replaceBody(operation.pageId, children)
          await store.upsertSynced(userId, { entryId: insight.entryId, fieldId: insight.fieldId, notionPageId: operation.pageId, contentHash: hash })
          result.updated++
          continue
        } catch (error) {
          // Deleted by hand in Notion: create it again below.
          if (!isNotFound(error)) throw error
        }
      }

      const page = await client.createPage(dataSourceId, properties, children)
      await store.upsertSynced(userId, { entryId: insight.entryId, fieldId: insight.fieldId, notionPageId: page.id, contentHash: hash })
      result.created++
    }

    if (skipped.size > 0) {
      const names = [...skipped].map((field) => MAPPING_LABELS[field]).join(', ')
      result.error = `These mapped columns no longer exist or changed type: ${names}. Edit the mapping.`
    }
  } catch (error) {
    result.error = describeNotionError(error)
    if (error instanceof NotionApiError && error.status === 401) status = 'error'
  } finally {
    await store.finishRun(connection.id, { error: result.error, status })
  }
  return result
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/lib/integrations/notion/sync.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 6: Commit**

```bash
git add src/lib/integrations/notion/store.ts src/lib/integrations/notion/sync.ts src/lib/integrations/notion/sync.test.ts
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(notion): the store and the reconcile run with its lock and write cap

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: API routes

**Files:**
- Create: `src/lib/integrations/notion/route-context.ts`
- Create: `src/app/api/integrations/notion/route.ts`
- Create: `src/app/api/integrations/notion/connect/route.ts`
- Create: `src/app/api/integrations/notion/data-sources/[id]/route.ts`
- Create: `src/app/api/integrations/notion/mapping/route.ts`
- Create: `src/app/api/integrations/notion/sync/route.ts`
- Create: `src/app/api/integrations/notion/routes.test.ts`
- Modify: `docs/backend/api.md` (new section after the nutrition routes)

**Interfaces:**
- Consumes: `authenticatedAdminApi`, `createServiceClient`, `integrationsConfigured`, `encryptSecret`, `decryptSecret`, `INTEGRATIONS_NOT_CONFIGURED`, `createNotionClient`, `NotionApiError`, `createNotionStore`, `runNotionSync`, `describeNotionError`, `loadNotionInsights`, types.
- Produces: `notionRouteContext(): Promise<{ response: Response } | { response?: never; user: User; supabase: SupabaseClient; store: NotionStore }>`, `notionJson(body, status?)`, and the HTTP contract in the spec's API table.

- [ ] **Step 1: Write the failing test** `src/app/api/integrations/notion/routes.test.ts`

```ts
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  me: vi.fn(),
  searchDataSources: vi.fn(),
  getDataSource: vi.fn(),
  runNotionSync: vi.fn(),
}))

vi.mock('@/lib/integrations/notion/route-context', async () => {
  const actual = await vi.importActual<typeof import('@/lib/integrations/notion/route-context')>(
    '@/lib/integrations/notion/route-context'
  )
  return { ...actual, notionRouteContext: mocks.context }
})
vi.mock('@/lib/integrations/notion/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/integrations/notion/client')>('@/lib/integrations/notion/client')
  return {
    ...actual,
    createNotionClient: () => ({ me: mocks.me, searchDataSources: mocks.searchDataSources, getDataSource: mocks.getDataSource }),
  }
})
vi.mock('@/lib/integrations/notion/sync', async () => {
  const actual = await vi.importActual<typeof import('@/lib/integrations/notion/sync')>('@/lib/integrations/notion/sync')
  return { ...actual, runNotionSync: mocks.runNotionSync }
})
vi.mock('@/lib/integrations/crypto', () => ({
  encryptSecret: (plain: string) => `enc(${plain})`,
  decryptSecret: (stored: string) => stored.replace(/^enc\((.*)\)$/, '$1'),
  INTEGRATIONS_NOT_CONFIGURED: 'Integrations are not configured on this server.',
}))

import { DELETE, GET } from './route'
import { POST as connect } from './connect/route'
import { PUT as mapping } from './mapping/route'
import { POST as sync } from './sync/route'

const EMPTY = { type: null, date: null, tags: null, link: null }

function store(connection: unknown = null) {
  return {
    getConnection: vi.fn(async () => connection),
    saveSecret: vi.fn(),
    saveSettings: vi.fn(),
    deleteConnection: vi.fn(),
    countSynced: vi.fn(async () => 3),
    deleteAllSynced: vi.fn(),
  }
}

const connected = {
  id: 'c1',
  userId: 'u1',
  secretCiphertext: 'enc(ntn_x)',
  settings: { dataSourceId: 'ds1', dataSourceTitle: 'Journal', workspaceName: 'Home', mapping: EMPTY },
  status: 'connected',
  lastSyncedAt: '2026-12-10T20:00:00Z',
  lastError: null,
}

function json(body: unknown) {
  return { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }
}

describe('Notion integration routes', () => {
  let current: ReturnType<typeof store>

  beforeEach(() => {
    current = store()
    mocks.context.mockImplementation(async () => ({ user: { id: 'u1' }, supabase: {}, store: current }))
  })

  it('passes the admin and configuration checks through', async () => {
    mocks.context.mockResolvedValue({ response: Response.json({ error: 'Trusted admin access required.' }, { status: 403 }) })
    expect((await GET()).status).toBe(403)
    mocks.context.mockResolvedValue({ response: Response.json({ error: 'Integrations are not configured on this server.' }, { status: 503 }) })
    expect((await sync(new Request('http://localhost/api/integrations/notion/sync', { method: 'POST' }))).status).toBe(503)
  })

  it('reports no connection, and a connection without its secret', async () => {
    expect(await (await GET()).json()).toMatchObject({ status: 'none', syncedCount: 0 })
    current = store(connected)
    const body = await (await GET()).json()
    expect(body).toMatchObject({ status: 'connected', dataSourceTitle: 'Journal', syncedCount: 3 })
    expect(JSON.stringify(body)).not.toContain('ntn_x')
  })

  it('stores a secret Notion accepts and lists the shared databases', async () => {
    mocks.me.mockResolvedValue({ object: 'user', type: 'bot', bot: { workspace_name: 'Home' } })
    mocks.searchDataSources.mockResolvedValue([{ id: 'ds1', title: 'Journal' }])
    const response = await connect(new Request('http://localhost/api/integrations/notion/connect', json({ secret: ' ntn_x ' })))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ workspaceName: 'Home', dataSources: [{ id: 'ds1', title: 'Journal' }] })
    expect(current.saveSecret).toHaveBeenCalledWith('u1', 'enc(ntn_x)', 'Home')
  })

  it('refuses a secret Notion rejects without storing it', async () => {
    const { NotionApiError } = await import('@/lib/integrations/notion/client')
    mocks.me.mockRejectedValue(new NotionApiError(401, 'unauthorized', 'API token is invalid.'))
    const response = await connect(new Request('http://localhost/api/integrations/notion/connect', json({ secret: 'bad' })))
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'Notion did not accept that secret.' })
    expect(current.saveSecret).not.toHaveBeenCalled()
  })

  it('rejects a mapping to a column of the wrong type', async () => {
    current = store({ ...connected, status: 'setup' })
    mocks.getDataSource.mockResolvedValue([
      { id: 'title', name: 'Name', type: 'title' },
      { id: 'k', name: 'Kind', type: 'select' },
      { id: 'd', name: 'When', type: 'date' },
    ])
    const bad = await mapping(
      new Request('http://localhost/api/integrations/notion/mapping', { ...json({ dataSourceId: 'ds1', mapping: { ...EMPTY, date: 'k' } }), method: 'PUT' })
    )
    expect(bad.status).toBe(400)
    const good = await mapping(
      new Request('http://localhost/api/integrations/notion/mapping', { ...json({ dataSourceId: 'ds1', mapping: { ...EMPTY, type: 'k', date: 'd' } }), method: 'PUT' })
    )
    expect(good.status).toBe(200)
    expect(current.saveSettings).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ dataSourceId: 'ds1', mapping: { ...EMPTY, type: 'k', date: 'd' } }),
      'connected'
    )
  })

  it('forgets the synced pages when the database changes', async () => {
    current = store(connected)
    mocks.getDataSource.mockResolvedValue([{ id: 'title', name: 'Name', type: 'title' }])
    mocks.searchDataSources.mockResolvedValue([{ id: 'ds2', title: 'Other' }])
    await mapping(new Request('http://localhost/api/integrations/notion/mapping', { ...json({ dataSourceId: 'ds2', mapping: EMPTY }), method: 'PUT' }))
    expect(current.deleteAllSynced).toHaveBeenCalledWith('u1')
  })

  it('answers 204 to a sync without a connected connection, and runs one otherwise', async () => {
    expect((await sync(new Request('http://localhost/api/integrations/notion/sync', { method: 'POST' }))).status).toBe(204)
    current = store(connected)
    mocks.runNotionSync.mockResolvedValue({ created: 1, updated: 0, trashed: 0, remaining: 0, error: null })
    const response = await sync(new Request('http://localhost/api/integrations/notion/sync', { method: 'POST' }))
    expect(await response.json()).toEqual({ created: 1, updated: 0, trashed: 0, remaining: 0, error: null })
  })

  it('disconnects', async () => {
    current = store(connected)
    expect((await DELETE()).status).toBe(200)
    expect(current.deleteConnection).toHaveBeenCalledWith('u1')
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/app/api/integrations/notion/routes.test.ts`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement** `src/lib/integrations/notion/route-context.ts`

```ts
import 'server-only'

import type { SupabaseClient, User } from '@supabase/supabase-js'
import { authenticatedAdminApi } from '@/lib/admin-api'
import { INTEGRATIONS_NOT_CONFIGURED, integrationsConfigured } from '@/lib/integrations/crypto'
import { createServiceClient } from '@/lib/supabase/service'
import { createNotionStore, type NotionStore } from './store'

export const notionJson = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })

/** The trusted admin, their session client and the store, or the response to send. */
export async function notionRouteContext(): Promise<
  | { response: Response; user?: never; supabase?: never; store?: never }
  | { response?: never; user: User; supabase: SupabaseClient; store: NotionStore }
> {
  const auth = await authenticatedAdminApi()
  if (auth.response) return { response: auth.response }
  const db = integrationsConfigured() ? createServiceClient() : null
  if (!db) return { response: notionJson({ error: INTEGRATIONS_NOT_CONFIGURED }, 503) }
  return { user: auth.user, supabase: auth.supabase, store: createNotionStore(db) }
}
```

- [ ] **Step 4: Implement** `src/app/api/integrations/notion/route.ts`

```ts
import { notionJson, notionRouteContext } from '@/lib/integrations/notion/route-context'
import { EMPTY_MAPPING, type NotionConnectionView } from '@/lib/integrations/notion/types'

/** The admin's Notion connection, never its secret. */
export async function GET() {
  const context = await notionRouteContext()
  if (context.response) return context.response
  const { store, user } = context

  const connection = await store.getConnection(user.id)
  if (!connection) {
    const none: NotionConnectionView = {
      status: 'none',
      workspaceName: null,
      dataSourceId: null,
      dataSourceTitle: null,
      mapping: EMPTY_MAPPING,
      lastSyncedAt: null,
      lastError: null,
      syncedCount: 0,
    }
    return notionJson(none)
  }

  const view: NotionConnectionView = {
    status: connection.status,
    workspaceName: connection.settings.workspaceName,
    dataSourceId: connection.settings.dataSourceId,
    dataSourceTitle: connection.settings.dataSourceTitle,
    mapping: connection.settings.mapping,
    lastSyncedAt: connection.lastSyncedAt,
    lastError: connection.lastError,
    syncedCount: await store.countSynced(user.id),
  }
  return notionJson(view)
}

/** Disconnect: the secret and the sync records go; Notion pages stay. */
export async function DELETE() {
  const context = await notionRouteContext()
  if (context.response) return context.response
  await context.store.deleteConnection(context.user.id)
  return notionJson({ ok: true })
}
```

- [ ] **Step 5: Implement** `src/app/api/integrations/notion/connect/route.ts`

```ts
import { encryptSecret } from '@/lib/integrations/crypto'
import { NotionApiError, createNotionClient } from '@/lib/integrations/notion/client'
import { notionJson, notionRouteContext } from '@/lib/integrations/notion/route-context'
import { describeNotionError } from '@/lib/integrations/notion/sync'

/** Checks a pasted secret with Notion, stores it encrypted, lists the shared databases. */
export async function POST(request: Request) {
  const context = await notionRouteContext()
  if (context.response) return context.response

  const body = (await request.json().catch(() => null)) as { secret?: unknown } | null
  const secret = typeof body?.secret === 'string' ? body.secret.trim() : ''
  if (!secret) return notionJson({ error: 'Paste your integration secret.' }, 400)

  const client = createNotionClient(secret)
  let workspaceName: string | null
  try {
    const me = await client.me()
    workspaceName = me.bot?.workspace_name ?? null
  } catch (error) {
    if (error instanceof NotionApiError && (error.status === 401 || error.status === 403)) {
      return notionJson({ error: 'Notion did not accept that secret.' }, 400)
    }
    return notionJson({ error: describeNotionError(error) }, 502)
  }

  await context.store.saveSecret(context.user.id, encryptSecret(secret), workspaceName)
  try {
    return notionJson({ workspaceName, dataSources: await client.searchDataSources() })
  } catch (error) {
    return notionJson({ error: describeNotionError(error) }, 502)
  }
}
```

- [ ] **Step 6: Implement** `src/app/api/integrations/notion/data-sources/[id]/route.ts`

```ts
import { decryptSecret } from '@/lib/integrations/crypto'
import { createNotionClient } from '@/lib/integrations/notion/client'
import { notionJson, notionRouteContext } from '@/lib/integrations/notion/route-context'
import { describeNotionError } from '@/lib/integrations/notion/sync'

/** The columns of one shared data source, for the mapping step. With id "list", the shared data sources. */
export async function GET(_request: Request, routeContext: { params: Promise<{ id: string }> }) {
  const context = await notionRouteContext()
  if (context.response) return context.response
  const { id } = await routeContext.params

  const connection = await context.store.getConnection(context.user.id)
  if (!connection) return notionJson({ error: 'Connect Notion first.' }, 409)

  const client = createNotionClient(decryptSecret(connection.secretCiphertext))
  try {
    if (id === 'list') return notionJson({ dataSources: await client.searchDataSources() })
    return notionJson({ properties: await client.getDataSource(id) })
  } catch (error) {
    return notionJson({ error: describeNotionError(error) }, 502)
  }
}
```

- [ ] **Step 7: Implement** `src/app/api/integrations/notion/mapping/route.ts`

```ts
import { decryptSecret } from '@/lib/integrations/crypto'
import { createNotionClient } from '@/lib/integrations/notion/client'
import { notionJson, notionRouteContext } from '@/lib/integrations/notion/route-context'
import { describeNotionError } from '@/lib/integrations/notion/sync'
import {
  MAPPING_FIELDS,
  MAPPING_LABELS,
  MAPPING_PROPERTY_TYPE,
  type NotionMapping,
  type NotionProperty,
} from '@/lib/integrations/notion/types'

function parseMapping(value: unknown): NotionMapping | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const mapping = {} as NotionMapping
  for (const field of MAPPING_FIELDS) {
    const id = raw[field]
    if (id !== null && typeof id !== 'string') return null
    mapping[field] = id || null
  }
  return mapping
}

/** Saves the chosen data source and mapping after checking every column's type. */
export async function PUT(request: Request) {
  const context = await notionRouteContext()
  if (context.response) return context.response
  const { store, user } = context

  const body = (await request.json().catch(() => null)) as { dataSourceId?: unknown; mapping?: unknown } | null
  const dataSourceId = typeof body?.dataSourceId === 'string' ? body.dataSourceId : ''
  const mapping = parseMapping(body?.mapping)
  if (!dataSourceId || !mapping) return notionJson({ error: 'Pick a database and its columns.' }, 400)

  const connection = await store.getConnection(user.id)
  if (!connection) return notionJson({ error: 'Connect Notion first.' }, 409)

  const client = createNotionClient(decryptSecret(connection.secretCiphertext))
  let schema: NotionProperty[]
  let dataSourceTitle = connection.settings.dataSourceTitle
  try {
    schema = await client.getDataSource(dataSourceId)
    if (dataSourceId !== connection.settings.dataSourceId || !dataSourceTitle) {
      dataSourceTitle = (await client.searchDataSources()).find((source) => source.id === dataSourceId)?.title ?? 'Untitled'
    }
  } catch (error) {
    return notionJson({ error: describeNotionError(error) }, 502)
  }

  for (const field of MAPPING_FIELDS) {
    const id = mapping[field]
    if (!id) continue
    const property = schema.find((candidate) => candidate.id === id)
    if (!property || property.type !== MAPPING_PROPERTY_TYPE[field]) {
      return notionJson({ error: `${MAPPING_LABELS[field]} needs a column of type ${MAPPING_PROPERTY_TYPE[field].replace('_', '-')}.` }, 400)
    }
  }

  // Another database: start over there; the pages in the old one stay.
  if (connection.settings.dataSourceId && connection.settings.dataSourceId !== dataSourceId) {
    await store.deleteAllSynced(user.id)
  }

  await store.saveSettings(user.id, { ...connection.settings, dataSourceId, dataSourceTitle, mapping }, 'connected')
  return notionJson({ ok: true })
}
```

- [ ] **Step 8: Implement** `src/app/api/integrations/notion/sync/route.ts`

```ts
import { decryptSecret } from '@/lib/integrations/crypto'
import { createNotionClient } from '@/lib/integrations/notion/client'
import { loadNotionInsights } from '@/lib/integrations/notion/insights'
import { notionJson, notionRouteContext } from '@/lib/integrations/notion/route-context'
import { runNotionSync } from '@/lib/integrations/notion/sync'

/** One reconcile run. 204 when there is nothing connected to sync to. */
export async function POST(request: Request) {
  const context = await notionRouteContext()
  if (context.response) return context.response
  const { store, user, supabase } = context

  const connection = await store.getConnection(user.id)
  if (!connection || connection.status !== 'connected') return new Response(null, { status: 204 })

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin
  const result = await runNotionSync({
    userId: user.id,
    connection,
    store,
    client: createNotionClient(decryptSecret(connection.secretCiphertext)),
    loadInsights: () => loadNotionInsights(supabase, user.id, appUrl),
  })
  return notionJson(result)
}
```

- [ ] **Step 9: Run the tests**

Run: `npx vitest run src/app/api/integrations/notion/routes.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 10: Document.** In `docs/backend/api.md` add a section `## Notion integration (/api/integrations/notion)` after the nutrition sections: admin-only (401/403 as `authenticatedAdminApi`), 503 `Integrations are not configured on this server.` without `INTEGRATIONS_ENCRYPTION_KEY` or the service key, `Cache-Control: private, no-store`, and each route with its request and response exactly as implemented: `GET` (the `NotionConnectionView` fields), `DELETE`, `POST /connect` (`{ secret }` → `{ workspaceName, dataSources }`; 400 "Notion did not accept that secret."), `GET /data-sources/list` and `GET /data-sources/[id]` (`{ dataSources }` / `{ properties }`), `PUT /mapping` (`{ dataSourceId, mapping }`, 400 on a wrong column type, a changed database forgets the sync records), `POST /sync` (`{ created, updated, trashed, remaining, error }`, `remaining: -1` when another run holds the lock, 204 when not connected). Mention Notion is called with `Notion-Version: 2025-09-03`.

- [ ] **Step 11: Commit**

```bash
git add src/lib/integrations/notion/route-context.ts src/app/api/integrations docs/backend/api.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(notion): admin API routes to connect, map, sync and disconnect

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Trigger the sync after a journal save

**Files:**
- Create: `src/lib/integrations/notion/request-sync.ts`
- Create: `src/lib/integrations/notion/request-sync.test.ts`
- Create: `src/lib/integrations/notion/enabled.ts`
- Create: `src/components/integrations/NotionSyncFlag.tsx`
- Modify: `src/app/(app)/layout.tsx:26-30,43-48`
- Modify: `src/components/journal/entry-form.tsx` (import; one call before `clearDraft()` at about line 783)
- Modify: `src/components/journal/entry-form.test.tsx` (mock + one test)

**Interfaces:**
- Consumes: `createServiceClient`, `isAdminUser`.
- Produces: `setNotionSyncEnabled(value: boolean): void`, `requestNotionSync(fetcher?: typeof fetch): void`, `notionSyncEnabled(user: User): Promise<boolean>`, `<NotionSyncFlag enabled={boolean} />`.

- [ ] **Step 1: Write the failing test** `src/lib/integrations/notion/request-sync.test.ts`

```ts
import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestNotionSync, setNotionSyncEnabled } from './request-sync'

afterEach(() => setNotionSyncEnabled(false))

describe('requestNotionSync', () => {
  it('sends nothing while switched off', () => {
    const fetcher = vi.fn()
    requestNotionSync(fetcher as unknown as typeof fetch)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('posts to the sync route with keepalive, without waiting', () => {
    setNotionSyncEnabled(true)
    const fetcher = vi.fn(() => new Promise(() => {}))
    requestNotionSync(fetcher as unknown as typeof fetch)
    expect(fetcher).toHaveBeenCalledWith('/api/integrations/notion/sync', { method: 'POST', keepalive: true })
  })

  it('never throws', async () => {
    setNotionSyncEnabled(true)
    expect(() => requestNotionSync((() => { throw new Error('offline') }) as unknown as typeof fetch)).not.toThrow()
    const rejecting = vi.fn(() => Promise.reject(new Error('offline')))
    expect(() => requestNotionSync(rejecting as unknown as typeof fetch)).not.toThrow()
    await Promise.resolve()
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/lib/integrations/notion/request-sync.test.ts`
Expected: FAIL, cannot resolve `./request-sync`.

- [ ] **Step 3: Implement** `src/lib/integrations/notion/request-sync.ts`

```ts
// Fire-and-forget Notion sync after a journal save. Switched on by
// <NotionSyncFlag> in the (app) layout, only for an admin with a connected
// Notion, so nobody else's save sends an extra request.

let enabled = false

export function setNotionSyncEnabled(value: boolean): void {
  enabled = value
}

/** Asks the server to bring Notion up to date. Never awaited, never throws. */
export function requestNotionSync(fetcher: typeof fetch = fetch): void {
  if (!enabled) return
  try {
    void fetcher('/api/integrations/notion/sync', { method: 'POST', keepalive: true }).catch(() => {})
  } catch {
    // A save must never fail because of Notion.
  }
}
```

`src/components/integrations/NotionSyncFlag.tsx`:

```tsx
'use client'

import { useEffect } from 'react'
import { setNotionSyncEnabled } from '@/lib/integrations/notion/request-sync'

/** Turns the after-save Notion sync on for this session; renders nothing. */
export function NotionSyncFlag({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    setNotionSyncEnabled(enabled)
    return () => setNotionSyncEnabled(false)
  }, [enabled])
  return null
}
```

`src/lib/integrations/notion/enabled.ts`:

```ts
import 'server-only'

import type { User } from '@supabase/supabase-js'
import { isAdminUser } from '@/lib/admin'
import { createServiceClient } from '@/lib/supabase/service'

/**
 * Whether this user's journal saves should trigger a Notion sync: a trusted
 * admin with a connected Notion. Any failure (the table not migrated yet, no
 * service key) means no, so the layout never breaks over it.
 */
export async function notionSyncEnabled(user: User): Promise<boolean> {
  if (!isAdminUser(user) || user.app_metadata?.role !== 'admin') return false
  const db = createServiceClient()
  if (!db) return false
  try {
    const { data, error } = await db
      .from('integration_connections')
      .select('status')
      .eq('user_id', user.id)
      .eq('provider', 'notion')
      .maybeSingle()
    if (error) return false
    return (data as { status?: string } | null)?.status === 'connected'
  } catch {
    return false
  }
}
```

- [ ] **Step 4: Wire the layout.** In `src/app/(app)/layout.tsx` add the imports

```ts
import { NotionSyncFlag } from '@/components/integrations/NotionSyncFlag'
import { notionSyncEnabled } from '@/lib/integrations/notion/enabled'
```

extend the `Promise.all`

```ts
  const [showAdmin, previewing, stats, notionSync] = await Promise.all([
    showAdminUi(user),
    isPreviewingAsUser(),
    fetchShellStats(supabase, user.id),
    notionSyncEnabled(user),
  ])
```

and render the flag inside `AppShell`, after `{children}`:

```tsx
        <NotionSyncFlag enabled={notionSync} />
```

- [ ] **Step 5: Call it from the entry form.** In `src/components/journal/entry-form.tsx` add `import { requestNotionSync } from '@/lib/integrations/notion/request-sync'` and, in `handleSubmit`, directly before `clearDraft()`:

```ts
      // Labelled answers go to Notion for an admin who connected it
      // (docs/features/notion-export.md); never awaited.
      requestNotionSync()
```

- [ ] **Step 6: Test the form call.** In `src/components/journal/entry-form.test.tsx`, after the existing `vi.mock('@/lib/metrics', …)` block add

```ts
const { requestNotionSync } = vi.hoisted(() => ({ requestNotionSync: vi.fn() }))
vi.mock('@/lib/integrations/notion/request-sync', () => ({ requestNotionSync }))
```

and at the end of the file

```ts
describe('EntryForm Notion sync', () => {
  it('asks for a Notion sync once the entry is saved', async () => {
    renderForm()
    fireEvent.change(stepsInput(), { target: { value: '8200' } })
    await save()
    expect(await screen.findByText('Reflection saved')).toBeTruthy()
    expect(requestNotionSync).toHaveBeenCalledTimes(1)
  })
})
```

- [ ] **Step 7: Run the tests**

Run: `npx vitest run src/lib/integrations/notion/request-sync.test.ts src/components/journal/entry-form.test.tsx`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/lib/integrations/notion/request-sync.ts src/lib/integrations/notion/request-sync.test.ts src/lib/integrations/notion/enabled.ts src/components/integrations/NotionSyncFlag.tsx "src/app/(app)/layout.tsx" src/components/journal/entry-form.tsx src/components/journal/entry-form.test.tsx
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(notion): sync after a journal save for an admin who connected Notion

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: The Settings card and the Connect dialog

**Files:**
- Create: `src/components/settings/NotionConnectDialog.tsx`
- Create: `src/components/settings/NotionConnectionCard.tsx`
- Create: `src/components/settings/NotionConnectionCard.test.tsx`
- Modify: `src/components/settings/settings-form.tsx` (import; render after `<PushReminderCard />` at about line 243)

**Interfaces:**
- Consumes: the routes of Task 6 and `NotionConnectionView`, `NotionDataSource`, `NotionProperty`, `NotionMapping`, `MAPPING_FIELDS`, `MAPPING_LABELS`, `MAPPING_PROPERTY_TYPE`, `EMPTY_MAPPING`.
- Produces: `<NotionConnectionCard />` (no props), `<NotionConnectDialog startAt view onClose />` with `startAt: 'secret' | 'database' | 'columns'`, mounted only while open.

- [ ] **Step 1: Write the failing test** `src/components/settings/NotionConnectionCard.test.tsx`

```tsx
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NotionConnectionCard } from './NotionConnectionCard'

const EMPTY = { type: null, date: null, tags: null, link: null }

function view(overrides: Record<string, unknown> = {}) {
  return {
    status: 'none',
    workspaceName: null,
    dataSourceId: null,
    dataSourceTitle: null,
    mapping: EMPTY,
    lastSyncedAt: null,
    lastError: null,
    syncedCount: 0,
    ...overrides,
  }
}

type Handler = (url: string, init?: RequestInit) => { status?: number; body?: unknown }

function mockFetch(handler: Handler) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const { status = 200, body = {} } = handler(url, init)
    return new Response(status === 204 ? null : JSON.stringify(body), { status })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

beforeEach(() => vi.unstubAllGlobals())
afterEach(cleanup)

describe('NotionConnectionCard', () => {
  it('offers to connect when nothing is connected', async () => {
    mockFetch(() => ({ body: view() }))
    render(<NotionConnectionCard />)
    expect(await screen.findByRole('button', { name: 'Connect Notion' })).toBeTruthy()
    expect(screen.getByText('Sends the answers you label as a win, idea or learning to a Notion database.')).toBeTruthy()
  })

  it('says when the server is not configured', async () => {
    mockFetch(() => ({ status: 503, body: { error: 'Integrations are not configured on this server.' } }))
    render(<NotionConnectionCard />)
    expect(await screen.findByText('Integrations are not configured on this server.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Connect Notion' })).toBeNull()
  })

  it('shows a connection with its database, page count and error', async () => {
    mockFetch(() => ({
      body: view({
        status: 'connected',
        workspaceName: 'Home',
        dataSourceId: 'ds1',
        dataSourceTitle: 'Journal',
        mapping: { ...EMPTY, type: 'k' },
        lastSyncedAt: '2026-12-10T20:00:00Z',
        lastError: 'These mapped columns no longer exist or changed type: Type. Edit the mapping.',
        syncedCount: 12,
      }),
    }))
    render(<NotionConnectionCard />)
    expect(await screen.findByText('Home · Journal')).toBeTruthy()
    expect(screen.getByText(/12 pages/)).toBeTruthy()
    expect(screen.getByText('These mapped columns no longer exist or changed type: Type. Edit the mapping.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Edit mapping' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeTruthy()
  })

  it('offers to reconnect a broken connection', async () => {
    mockFetch(() => ({ body: view({ status: 'error', lastError: 'Notion no longer accepts the saved secret. Reconnect to continue.' }) }))
    render(<NotionConnectionCard />)
    expect(await screen.findByRole('button', { name: 'Reconnect' })).toBeTruthy()
  })

  it('connects in three steps and sends everything over', async () => {
    let syncCalls = 0
    const fetchMock = mockFetch((url) => {
      if (url === '/api/integrations/notion/connect') return { body: { workspaceName: 'Home', dataSources: [{ id: 'ds1', title: 'Journal' }] } }
      if (url === '/api/integrations/notion/data-sources/ds1') {
        return {
          body: {
            properties: [
              { id: 'title', name: 'Name', type: 'title' },
              { id: 'k', name: 'Type', type: 'select' },
              { id: 'd', name: 'Date', type: 'date' },
            ],
          },
        }
      }
      if (url === '/api/integrations/notion/mapping') return { body: { ok: true } }
      if (url === '/api/integrations/notion/sync') {
        syncCalls++
        return { body: { created: 25, updated: 0, trashed: 0, remaining: syncCalls === 1 ? 4 : 0, error: null } }
      }
      return { body: view() }
    })

    render(<NotionConnectionCard />)
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Notion' }))
    fireEvent.change(screen.getByLabelText('Integration secret'), { target: { value: 'ntn_x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Journal' }))

    // Columns with a matching name are preselected.
    const typeSelect = (await screen.findByLabelText('Type')) as HTMLSelectElement
    expect(typeSelect.value).toBe('k')
    expect((screen.getByLabelText('Date') as HTMLSelectElement).value).toBe('d')
    expect(screen.getByText(/The title goes to “Name”/)).toBeTruthy()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save and sync' }))
    })
    await waitFor(() => expect(syncCalls).toBe(2))
    const mappingCall = fetchMock.mock.calls.find(([url]) => url === '/api/integrations/notion/mapping')
    expect(JSON.parse((mappingCall?.[1] as RequestInit).body as string)).toEqual({
      dataSourceId: 'ds1',
      mapping: { type: 'k', date: 'd', tags: null, link: null },
    })
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/settings/NotionConnectionCard.test.tsx`
Expected: FAIL, cannot resolve `./NotionConnectionCard`.

- [ ] **Step 3: Implement** `src/components/settings/NotionConnectDialog.tsx`

```tsx
'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  EMPTY_MAPPING,
  MAPPING_FIELDS,
  MAPPING_LABELS,
  MAPPING_PROPERTY_TYPE,
  type NotionConnectionView,
  type NotionDataSource,
  type NotionMapping,
  type NotionProperty,
} from '@/lib/integrations/notion/types'

export type NotionDialogStep = 'secret' | 'database' | 'columns'

interface NotionConnectDialogProps {
  startAt: NotionDialogStep
  view: NotionConnectionView
  /** Closed by the user or after the sync finished; the card reloads its status. */
  onClose: () => void
}

const SELECT_CLASS =
  'flex h-11 w-full rounded-xl border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init })
  const body = response.status === 204 ? {} : await response.json().catch(() => ({}))
  if (!response.ok) throw new Error((body as { error?: string }).error ?? 'Something went wrong. Please try again.')
  return body as T
}

/** A column of the right kind whose name matches the field, case-insensitively. */
function guessMapping(properties: NotionProperty[], current: NotionMapping): NotionMapping {
  const mapping = { ...EMPTY_MAPPING }
  for (const field of MAPPING_FIELDS) {
    const fitting = properties.filter((property) => property.type === MAPPING_PROPERTY_TYPE[field])
    const kept = fitting.find((property) => property.id === current[field])
    const named = fitting.find((property) => property.name.trim().toLowerCase() === MAPPING_LABELS[field].toLowerCase())
    mapping[field] = (kept ?? named)?.id ?? null
  }
  return mapping
}

/**
 * Mounted only while open (the card renders it with `key={startAt}`), so every
 * opening starts from fresh state; state is set in effects only after an
 * await (react-hooks/set-state-in-effect).
 */
export function NotionConnectDialog({ startAt, view, onClose }: NotionConnectDialogProps) {
  const loadsOnOpen = startAt === 'database' || (startAt === 'columns' && Boolean(view.dataSourceId))
  const [step, setStep] = useState<NotionDialogStep>(startAt)
  const [secret, setSecret] = useState('')
  const [dataSources, setDataSources] = useState<NotionDataSource[]>([])
  const [dataSourceId, setDataSourceId] = useState<string | null>(view.dataSourceId)
  const [properties, setProperties] = useState<NotionProperty[]>([])
  const [mapping, setMapping] = useState<NotionMapping>(view.mapping)
  const [busy, setBusy] = useState(loadsOnOpen)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cancelled = useRef(false)

  // Opening at a later step loads what that step shows.
  useEffect(() => {
    cancelled.current = false
    async function loadOnOpen() {
      try {
        if (startAt === 'database') {
          const result = await call<{ dataSources: NotionDataSource[] }>('/api/integrations/notion/data-sources/list')
          if (!cancelled.current) setDataSources(result.dataSources)
        } else if (startAt === 'columns' && view.dataSourceId) {
          const result = await call<{ properties: NotionProperty[] }>(`/api/integrations/notion/data-sources/${view.dataSourceId}`)
          if (!cancelled.current) {
            setProperties(result.properties)
            setMapping(guessMapping(result.properties, view.mapping))
          }
        }
      } catch (e) {
        if (!cancelled.current) setError((e as Error).message)
      } finally {
        if (!cancelled.current) setBusy(false)
      }
    }
    if (loadsOnOpen) void loadOnOpen()
    return () => {
      cancelled.current = true
    }
  }, [startAt, view, loadsOnOpen])

  function close() {
    cancelled.current = true
    onClose()
  }

  async function loadColumns(id: string) {
    setDataSourceId(id)
    setBusy(true)
    setError(null)
    try {
      const result = await call<{ properties: NotionProperty[] }>(`/api/integrations/notion/data-sources/${id}`)
      setProperties(result.properties)
      setMapping(guessMapping(result.properties, view.mapping))
      setStep('columns')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function loadDataSources() {
    setBusy(true)
    setError(null)
    try {
      const result = await call<{ dataSources: NotionDataSource[] }>('/api/integrations/notion/data-sources/list')
      setDataSources(result.dataSources)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function checkSecret() {
    setBusy(true)
    setError(null)
    try {
      const result = await call<{ dataSources: NotionDataSource[] }>('/api/integrations/notion/connect', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ secret }),
      })
      setSecret('')
      setDataSources(result.dataSources)
      setStep('database')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function saveAndSync() {
    if (!dataSourceId) return
    setBusy(true)
    setError(null)
    try {
      await call('/api/integrations/notion/mapping', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dataSourceId, mapping }),
      })
      setProgress('Sending to Notion…')
      // Everything labelled so far, 25 pages a run, until nothing is left.
      for (;;) {
        if (cancelled.current) break
        const result = await call<{ remaining: number; error: string | null }>('/api/integrations/notion/sync', { method: 'POST' })
        if (result.error) throw new Error(result.error)
        if (result.remaining === 0) break
        setProgress(result.remaining > 0 ? `Sending to Notion… ${result.remaining} left` : 'Sending to Notion…')
      }
      if (!cancelled.current) close()
    } catch (e) {
      setError((e as Error).message)
      setProgress(null)
    } finally {
      setBusy(false)
    }
  }

  const titleColumn = properties.find((property) => property.type === 'title')?.name ?? 'the title column'

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) close()
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {step === 'secret' ? 'Connect Notion' : step === 'database' ? 'Pick a database' : 'Match the columns'}
          </DialogTitle>
          <DialogDescription>
            {step === 'secret'
              ? 'LifeQuest sends your wins, ideas and learnings to a Notion database you choose.'
              : step === 'database'
                ? 'The databases you shared with your integration.'
                : 'Choose where each detail goes. Columns need the right kind to be listed.'}
          </DialogDescription>
        </DialogHeader>

        {step === 'secret' && (
          <div className="space-y-4">
            <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
              <li>
                Create an internal integration at{' '}
                <a href="https://www.notion.so/my-integrations" target="_blank" rel="noreferrer" className="underline">
                  notion.so/my-integrations
                </a>
                .
              </li>
              <li>Copy its secret.</li>
              <li>In Notion, open your database, then ••• › Connections, and add the integration.</li>
            </ol>
            <div className="space-y-2">
              <Label htmlFor="notion-secret">Integration secret</Label>
              <Input
                id="notion-secret"
                type="password"
                autoComplete="off"
                value={secret}
                onChange={(event) => setSecret(event.target.value)}
                disabled={busy}
              />
            </div>
          </div>
        )}

        {step === 'database' && (
          <div className="space-y-2">
            {dataSources.length === 0 && !busy ? (
              <p className="text-sm text-muted-foreground">
                Share a database with your integration in Notion, then try again.
              </p>
            ) : (
              dataSources.map((source) => (
                <Button
                  key={source.id}
                  type="button"
                  variant={source.id === dataSourceId ? 'default' : 'outline'}
                  className="w-full justify-start"
                  disabled={busy}
                  onClick={() => void loadColumns(source.id)}
                >
                  {source.title}
                </Button>
              ))
            )}
          </div>
        )}

        {step === 'columns' && (
          <div className="space-y-4">
            {MAPPING_FIELDS.map((field) => {
              const id = `notion-map-${field}`
              const options = properties.filter((property) => property.type === MAPPING_PROPERTY_TYPE[field])
              return (
                <div key={field} className="space-y-2">
                  <Label htmlFor={id}>{MAPPING_LABELS[field]}</Label>
                  <select
                    id={id}
                    className={SELECT_CLASS}
                    value={mapping[field] ?? ''}
                    disabled={busy}
                    onChange={(event) => setMapping({ ...mapping, [field]: event.target.value || null })}
                  >
                    <option value="">Don&apos;t send</option>
                    {options.map((property) => (
                      <option key={property.id} value={property.id}>
                        {property.name}
                      </option>
                    ))}
                  </select>
                </div>
              )
            })}
            <p className="text-sm text-muted-foreground">
              The title goes to “{titleColumn}” and the full answer into the page.
            </p>
          </div>
        )}

        {progress && (
          <p role="status" className="text-sm text-muted-foreground">
            {progress}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter>
          {step === 'secret' && (
            <Button type="button" onClick={() => void checkSecret()} disabled={busy || secret.trim().length === 0}>
              {busy && <Loader2 className="size-4 animate-spin" />}
              Check
            </Button>
          )}
          {step === 'database' && (
            <Button type="button" variant="outline" onClick={() => void loadDataSources()} disabled={busy}>
              Refresh
            </Button>
          )}
          {step === 'columns' && (
            <>
              <Button type="button" variant="ghost" onClick={() => { setStep('database'); void loadDataSources() }} disabled={busy}>
                Other database
              </Button>
              <Button type="button" onClick={() => void saveAndSync()} disabled={busy || !dataSourceId}>
                {busy && <Loader2 className="size-4 animate-spin" />}
                Save and sync
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
```

- [ ] **Step 4: Implement** `src/components/settings/NotionConnectionCard.tsx`

```tsx
'use client'

import { useCallback, useEffect, useState } from 'react'
import { BookOpen, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { MAPPING_FIELDS, MAPPING_LABELS, type NotionConnectionView } from '@/lib/integrations/notion/types'
import { NotionConnectDialog, type NotionDialogStep } from './NotionConnectDialog'

type Load =
  | { state: 'loading' }
  | { state: 'unavailable'; message: string }
  | { state: 'ready'; view: NotionConnectionView }

function formatTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
}

/** Admin-only Settings card: connect Notion and see how the sync is doing. */
export function NotionConnectionCard() {
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [dialog, setDialog] = useState<NotionDialogStep | null>(null)
  const [disconnecting, setDisconnecting] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/integrations/notion', { cache: 'no-store' })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) {
        setLoad({ state: 'unavailable', message: (body as { error?: string }).error ?? 'Notion is unavailable right now.' })
        return
      }
      setLoad({ state: 'ready', view: body as NotionConnectionView })
    } catch {
      setLoad({ state: 'unavailable', message: 'Notion is unavailable right now.' })
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  async function disconnect() {
    if (!window.confirm('Disconnect Notion? Pages already in Notion stay there.')) return
    setDisconnecting(true)
    try {
      await fetch('/api/integrations/notion', { method: 'DELETE' })
    } finally {
      setDisconnecting(false)
      void refresh()
    }
  }

  const view = load.state === 'ready' ? load.view : null
  const mapped = view
    ? MAPPING_FIELDS.filter((field) => view.mapping[field]).map((field) => MAPPING_LABELS[field])
    : []

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BookOpen className="size-4" aria-hidden="true" />
          Notion (experiment)
        </CardTitle>
        <CardDescription>Sends the answers you label as a win, idea or learning to a Notion database.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {load.state === 'loading' && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading" />}
        {load.state === 'unavailable' && <p className="text-muted-foreground">{load.message}</p>}

        {view && (view.status === 'none' || view.status === 'setup') && (
          <Button type="button" onClick={() => setDialog(view.status === 'setup' ? 'database' : 'secret')}>
            {view.status === 'setup' ? 'Finish connecting' : 'Connect Notion'}
          </Button>
        )}

        {view && view.status === 'connected' && (
          <>
            <p className="font-medium">
              {view.workspaceName ?? 'Notion'} · {view.dataSourceTitle ?? 'Untitled'}
            </p>
            <p className="text-muted-foreground">
              Title{mapped.length > 0 ? `, ${mapped.join(', ')}` : ''} · {view.syncedCount} pages
              {view.lastSyncedAt ? ` · Last synced ${formatTime(view.lastSyncedAt)}` : ''}
            </p>
          </>
        )}

        {view?.lastError && (
          <p role="alert" className="text-destructive">
            {view.lastError}
          </p>
        )}

        {view && view.status === 'connected' && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setDialog('columns')}>
              Edit mapping
            </Button>
            <Button type="button" variant="ghost" onClick={() => void disconnect()} disabled={disconnecting}>
              Disconnect
            </Button>
          </div>
        )}

        {view && view.status === 'error' && (
          <Button type="button" onClick={() => setDialog('secret')}>
            Reconnect
          </Button>
        )}
      </CardContent>

      {view && dialog && (
        <NotionConnectDialog
          key={dialog}
          startAt={dialog}
          view={view}
          onClose={() => {
            setDialog(null)
            void refresh()
          }}
        />
      )}
    </Card>
  )
}
```

- [ ] **Step 5: Render it in Settings.** In `src/components/settings/settings-form.tsx` add `import { NotionConnectionCard } from '@/components/settings/NotionConnectionCard'` and, right after `<PushReminderCard />`:

```tsx
      {isAdmin && <NotionConnectionCard />}
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/components/settings`
Expected: PASS. If the dialog primitive does not render in jsdom with `open`, check how `src/components/habits/HabitEditorDialog.test.tsx` (or another dialog test in the repo, `grep -rln "DialogContent" src --include=*.test.tsx`) renders its dialog and follow that setup.

- [ ] **Step 7: Check it in the browser.** With the dev server running, open `/settings` as the admin: the card shows "Integrations are not configured on this server." until `INTEGRATIONS_ENCRYPTION_KEY` is set and the migration applied; then "Connect Notion". A non-admin account never shows the card.

- [ ] **Step 8: Commit**

```bash
git add src/components/settings/NotionConnectDialog.tsx src/components/settings/NotionConnectionCard.tsx src/components/settings/NotionConnectionCard.test.tsx src/components/settings/settings-form.tsx
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(notion): admin Settings card with a three-step connect dialog

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Documentation

**Files:**
- Create: `docs/features/notion-export.md`
- Modify: `docs/README.md` (link the new feature doc where the feature docs are listed)
- Modify: `docs/getting-started.md` (new section `## Integrations (admin experiment)` before `## Supabase migrations`)
- Modify: `docs/operations/deployment.md` (the env var list)
- Modify: `docs/reference/known-limitations.md` (new section `## Notion export`)
- Modify: `docs/reference/repository-map.md` (`src/lib/integrations/`, `src/components/integrations/`, the API folder)
- Modify: `docs/operations/testing.md` (the new test files)
- Modify: `docs/backend/auth-security.md` (service-only tables, the encrypted secret)
- Modify: `docs/features/journal.md` (one line in the insights section pointing to the Notion export)

- [ ] **Step 1: Write** `docs/features/notion-export.md` describing what exists, with repository-relative paths, in the style of `docs/reference/maintenance.md`:
  - **Purpose and scope:** admin-only experiment; wins, ideas and learnings only; one way.
  - **Connecting:** the card in Settings, the three dialog steps with their copy, the internal integration and sharing the database, the preselected columns, "Save and sync" with its loop.
  - **What a page holds:** the title rule, the type option names, date, tags with commas removed, the link `/journal/<entryId>`, the body paragraphs.
  - **Sync:** the trigger after a journal save (`requestNotionSync`, `NotionSyncFlag`, `notionSyncEnabled`), the reconcile (`planNotionSync`), the 25-write cap, the 60-second lock and `remaining: -1`, 404 recreation, trashing, the failed-read rule, the error messages, the `Notion-Version` pin and why.
  - **Storage:** both tables, the encryption, disconnecting.
  - **Setup:** generating the key with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`, applying the migration.

- [ ] **Step 2: Update the other docs** as listed under **Files**, each with the facts that belong there (for the env docs: `INTEGRATIONS_ENCRYPTION_KEY`, server-only, 32 bytes base64, how to generate it, what happens without it; for known limitations: one way, Notion edits are overwritten when the answer changes, a page trashed by hand in Notion is not restored and its later updates fail until the answer is relabelled, admin only, at most 25 writes per save, no scheduled sync).

- [ ] **Step 3: Check the links**

Run: `grep -n "notion-export" docs/README.md docs/features/journal.md`
Expected: both files link `docs/features/notion-export.md`.

- [ ] **Step 4: Commit**

```bash
git add docs
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "docs(notion): feature doc, setup, limitations and references

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Full verification

- [ ] **Step 1: Run the whole suite, types and lint**

Run: `npx vitest run` then `npx tsc --noEmit -p .` then `npx eslint src/lib/integrations src/app/api/integrations src/components/settings src/components/integrations src/lib/admin-api.ts src/lib/supabase/service.ts "src/app/(app)/layout.tsx" src/components/journal/entry-form.tsx`
Expected: all tests pass, no type errors, no lint errors in the changed files.

- [ ] **Step 2: Build**

Run: `npm run build`
Expected: the build succeeds (catches a client component importing a `server-only` module).

- [ ] **Step 3: Report** what was verified and what was not: the Notion calls themselves are only mocked until the maintainer applies the migration, sets the key and connects a real workspace.
