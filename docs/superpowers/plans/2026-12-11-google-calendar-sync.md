# Google Calendar Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A trusted admin connects Google Calendar in Settings. Every block of their plans dated today or later is then kept as an event in a calendar they pick (phase 1), and `/plan` shows the events of their visible Google calendars as fixed blocks that the plan has to fit around (phase 2).

**Architecture:**
- **Connection.** A server-side OAuth 2.0 flow with PKCE stores an encrypted refresh token in the existing `integration_connections` table under the new provider `google_calendar`.
- **Sync.** A reconcile run, like the Notion export: a pure planner compares the plans with a per-block sync table, and the run applies at most 50 create, update, move or delete writes through a small `fetch`-based Calendar client. The planner and the journal form fire it after a successful save.
- **Fixed events (phase 2).** A read-only events route feeds `/plan`. The planner's overlap helpers take an optional list of fixed spans, so blocks cannot be placed on events.
- **Shared code.** The connection store, JSON helper, secret reader and "connected" check move out of the Notion code into `src/lib/integrations/`, so both integrations use them.

**Tech Stack:** Next.js 16 route handlers (`NextRequest`/`NextResponse` cookies), Supabase (Postgres, RLS, service-role client), Node `crypto` (SHA-256, random bytes), React 19 client components, Vitest + Testing Library (jsdom by default, `// @vitest-environment node` for server modules).

**Spec:** `docs/superpowers/specs/2026-12-11-google-calendar-sync-design.md`

## Global Constraints

- **Branch.** `feat/google-calendar-sync`, which starts from `feat/notion-export` (it reuses that branch's tables, crypto and admin checks). Do not rebase it onto master in this plan.
- **Admin only.** Every route requires `authenticatedAdminApi()` from `src/lib/admin-api.ts` (a signed-in user who is `isAdminUser` and has `app_metadata.role === 'admin'`). `connect` and `callback` redirect to Settings instead of answering JSON.
- **Scopes,** exactly: `https://www.googleapis.com/auth/calendar.calendarlist.readonly` and `https://www.googleapis.com/auth/calendar.events`.
- **OAuth endpoints:**
  - `https://accounts.google.com/o/oauth2/v2/auth`
  - `https://oauth2.googleapis.com/token`
  - `https://oauth2.googleapis.com/revoke`
- **Calendar API base:** `https://www.googleapis.com/calendar/v3`.
- **Requests:**
  - every Google request has a 15 s timeout (`REQUEST_TIMEOUT_MS = 15_000`);
  - a `429`, a `403` with reason `rateLimitExceeded` or `userRateLimitExceeded`, or a `5xx` is retried once after `Retry-After` seconds (1 s without the header, capped at 10 s).
- **Run limits:** at most 50 writes per run (`MAX_WRITES_PER_RUN = 50`); lock `LOCK_SECONDS = 120`; no new write after `MAX_RUN_MS = 40_000`; sync route `maxDuration = 60`.
- **Environment:**
  - `GOOGLE_CALENDAR_CLIENT_ID` and `GOOGLE_CALENDAR_CLIENT_SECRET` (server-only);
  - `NEXT_PUBLIC_APP_URL` (required; it builds the redirect URI `<NEXT_PUBLIC_APP_URL>/api/integrations/google-calendar/callback`);
  - plus the existing `INTEGRATIONS_ENCRYPTION_KEY` and Supabase service key.
- **Not configured:** missing any of the above → `503` `Google Calendar is not configured on this server.`
- **Secrets:** the refresh token is encrypted with `encryptSecret` from `src/lib/integrations/crypto.ts`. It is never logged, returned to the browser, or put in an error message or URL. Access tokens are never stored.
- **Cookie:** `lq_gcal_oauth`, `httpOnly`, `SameSite=Lax`, path `/api/integrations/google-calendar`, `maxAge` 600 s, `secure` outside development.
- **Event body:**
  - `summary` is the block title, or `Untitled block`;
  - `description` is the kind line plus `Planned in LifeQuest: <app URL>/plan`;
  - `reminders: { useDefault: true }`;
  - `extendedProperties.private` holds `lifequestBlockId` and `lifequestPlanDate`;
  - `status: "confirmed"`.
- **Plans synced:** `plan_date >= today`, with today taken in `profiles.timezone` (`UTC` when empty or invalid). Sync rows dated before today are deleted; their events stay.
- **Copy (exact):**
  - `Google Calendar access expired. Reconnect to continue.`
  - `The saved Google access can't be read. Reconnect to continue.`
  - `Choose a calendar first.`
  - `Choose one of your calendars.`
  - Planner: `Google Calendar access expired. Reconnect in Settings.` and `Calendar events couldn't be loaded. Your plan works without them.`
  - Event conflict: `Overlaps calendar event “<title>” (<start>–<end>).`
  - Banner: `A block overlaps a calendar event.`
  - Save refused: `A block overlaps a calendar event. Choose “Space them out”, or move the block.`
- **A save never waits on Google** and never fails because of it.
- **New tables:** RLS enabled, no policies, `revoke all ... from anon, authenticated`.
- **Docs:** every task that changes behaviour updates `docs/` in the same task (AGENTS.md); Task 10 and Task 15 finish the feature doc.
- **UI:** reuse `src/components/ui/` (`dialog`, `button`, `card`). Create and edit flows go in dialogs.
- **Commits:** `git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit`, with messages ending in `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Next.js 16:** read `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md` (cookies, redirects) before writing route handlers.

## File Structure

| File | Responsibility |
| --- | --- |
| `src/lib/integrations/types.ts` | `IntegrationProvider`, `ConnectionStatus` (shared, client-safe). |
| `src/lib/integrations/connection-store.ts` | `createConnectionStore(db, provider, settingsOf)`: connection row, secret, settings, status, lock, finish. |
| `src/lib/integrations/http.ts` | `integrationJson(body, status)`. |
| `src/lib/integrations/secret.ts` | `readStoredSecret(...)`: decrypt or mark broken and answer 409. |
| `src/lib/integrations/enabled.ts` | `integrationConnected(user, provider)`. |
| `supabase/migrations/20261211120000_google_calendar_sync.sql` | Provider check widened; `calendar_synced_blocks`. |
| `src/lib/integrations/google-calendar/types.ts` | Settings, view, rows, plans, busy events, reason messages (client-safe). |
| `src/lib/integrations/google-calendar/config.ts` | `oauthConfig()`, `googleCalendarConfigured()`, `GOOGLE_CALENDAR_NOT_CONFIGURED`. |
| `src/lib/integrations/google-calendar/oauth.ts` | PKCE, state cookie, auth URL, code exchange, refresh, revoke. |
| `src/lib/integrations/google-calendar/client.ts` | Calendar API client with timeout and retry. |
| `src/lib/integrations/google-calendar/events.ts` | Block → event body; `hashEvent`. |
| `src/lib/integrations/google-calendar/plan.ts` | `planCalendarSync` (pure). |
| `src/lib/integrations/google-calendar/plans.ts` | `loadUpcomingPlans`, `loadProfileTimeZone`. |
| `src/lib/integrations/google-calendar/store.ts` | Connection + `calendar_synced_blocks`. |
| `src/lib/integrations/google-calendar/sync.ts` | `runCalendarSync`. |
| `src/lib/integrations/google-calendar/route-context.ts` | Admin + configuration + store for the routes; token helpers; settings redirects. |
| `src/lib/integrations/google-calendar/enabled.ts` | `calendarSyncEnabled(user)`. |
| `src/lib/integrations/google-calendar/request-sync.ts` | Client fire-and-forget trigger and its flag. |
| `src/lib/integrations/google-calendar/busy.ts` | Phase 2: the day's events from visible calendars. |
| `src/components/integrations/CalendarSyncFlag.tsx` | Sets the trigger flag from the layout. |
| `src/app/api/integrations/google-calendar/route.ts` | `GET` view, `DELETE` disconnect. |
| `src/app/api/integrations/google-calendar/connect/route.ts` | `GET` → Google. |
| `src/app/api/integrations/google-calendar/callback/route.ts` | `GET` ← Google. |
| `src/app/api/integrations/google-calendar/calendars/route.ts` | `GET` writable calendars. |
| `src/app/api/integrations/google-calendar/calendar/route.ts` | `PUT` chosen calendar. |
| `src/app/api/integrations/google-calendar/sync/route.ts` | `POST` one run. |
| `src/app/api/integrations/google-calendar/events/route.ts` | Phase 2: `GET` the day's events. |
| `src/components/settings/GoogleCalendarCard.tsx` | Settings card. |
| `src/components/settings/GoogleCalendarDialog.tsx` | Calendar picker + save and sync. |
| `src/components/planning/useCalendarEvents.ts` | Phase 2: loads the day's events for the planner. |
| `src/lib/today-plan.ts` | Phase 2: fixed-span support in the overlap helpers. |
| `src/components/planning/PlanTimeline.tsx`, `BlockEditorDialog.tsx`, `AddToDayDialog.tsx`, `TodayPlanner.tsx`, `TodayPlanScreen.tsx` | Phase 2 wiring. |
| `docs/features/google-calendar-sync.md` | Feature doc. |

---

## Phase 1: Sync the plan to Google Calendar

### Task 1: Shared integration pieces

Moves what both integrations need out of the Notion code, with no behaviour change. Every existing Notion test must pass unchanged.

**Files:**
- Create: `src/lib/integrations/types.ts`, `src/lib/integrations/connection-store.ts`, `src/lib/integrations/http.ts`, `src/lib/integrations/secret.ts`, `src/lib/integrations/enabled.ts`
- Create: `src/lib/integrations/connection-store.test.ts`, `src/lib/integrations/enabled.test.ts`
- Modify: `src/lib/integrations/notion/types.ts:83`, `src/lib/integrations/notion/store.ts`, `src/lib/integrations/notion/route-context.ts`, `src/lib/integrations/notion/enabled.ts`
- Modify: `docs/features/notion-export.md` ("Source locations": add the shared files)

**Interfaces:**
- Produces:
  - `type IntegrationProvider = 'notion' | 'google_calendar'`
  - `type ConnectionStatus = 'setup' | 'connected' | 'error'`
  - `interface ConnectionRow<S> { id: string; userId: string; secretCiphertext: string; settings: S; status: ConnectionStatus; lastSyncedAt: string | null; lastError: string | null }`
  - `interface ConnectionStore<S>`, with:
    - `getConnection(userId): Promise<ConnectionRow<S> | null>`
    - `saveSecret(userId, secretCiphertext, settings: S): Promise<void>` (status `setup`, `last_error` cleared)
    - `saveSettings(userId, settings: S, status): Promise<void>`
    - `deleteConnection(userId): Promise<void>` (connection row only)
    - `markBroken(userId, message): Promise<void>`
    - `acquireLock(connectionId, seconds): Promise<string | null>`
    - `finishRun(connectionId, lockToken, { error, status? }): Promise<void>`
  - `createConnectionStore<S>(db: SupabaseClient, provider: IntegrationProvider, settingsOf: (raw: unknown) => S): ConnectionStore<S>`
  - `integrationJson(body: unknown, status?: number): Response`
  - `readStoredSecret(connection: { userId: string; secretCiphertext: string }, markBroken: (userId: string, message: string) => Promise<void>, message: string, label: string): Promise<{ secret: string; response?: never } | { secret?: never; response: Response }>`
  - `integrationConnected(user: User, provider: IntegrationProvider): Promise<boolean>`

- [ ] **Step 1: Write the failing tests**

`src/lib/integrations/connection-store.test.ts`:

```ts
// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { createConnectionStore } from './connection-store'

/** Records each query's chained calls; awaiting a query answers with `result`. */
function fakeDb(result: { data?: unknown; error?: { message: string } | null } = {}) {
  const queries: { table: string; calls: [string, ...unknown[]][] }[] = []
  const db = {
    from: (table: string) => {
      const query = { table, calls: [] as [string, ...unknown[]][] }
      queries.push(query)
      const builder: Record<string, unknown> = {}
      for (const method of ['select', 'eq', 'or', 'update', 'upsert', 'delete']) {
        builder[method] = (...args: unknown[]) => {
          query.calls.push([method, ...args])
          return builder
        }
      }
      builder.maybeSingle = async () => ({ data: result.data ?? null, error: result.error ?? null })
      builder.then = (resolve: (value: unknown) => unknown) =>
        resolve({ data: result.data ?? null, error: result.error ?? null })
      return builder
    },
  }
  return { db: db as unknown as SupabaseClient, queries }
}

const settingsOf = (raw: unknown) => ({ calendarId: (raw as { calendarId?: string } | null)?.calendarId ?? null })

describe('createConnectionStore', () => {
  it('reads the connection of its own provider', async () => {
    const { db, queries } = fakeDb({
      data: {
        id: 'c1',
        user_id: 'u1',
        secret_ciphertext: 'v1:x',
        settings: { calendarId: 'cal' },
        status: 'connected',
        last_synced_at: null,
        last_error: null,
      },
    })
    const row = await createConnectionStore(db, 'google_calendar', settingsOf).getConnection('u1')
    expect(row).toEqual({
      id: 'c1',
      userId: 'u1',
      secretCiphertext: 'v1:x',
      settings: { calendarId: 'cal' },
      status: 'connected',
      lastSyncedAt: null,
      lastError: null,
    })
    expect(queries[0].calls).toContainEqual(['eq', 'provider', 'google_calendar'])
  })

  it('stores a secret as setup with the given settings', async () => {
    const { db, queries } = fakeDb()
    await createConnectionStore(db, 'google_calendar', settingsOf).saveSecret('u1', 'v1:y', { calendarId: null })
    const [, values, options] = queries[0].calls.find(([method]) => method === 'upsert') as [string, Record<string, unknown>, unknown]
    expect(values).toMatchObject({
      user_id: 'u1',
      provider: 'google_calendar',
      secret_ciphertext: 'v1:y',
      settings: { calendarId: null },
      status: 'setup',
      last_error: null,
    })
    expect(options).toEqual({ onConflict: 'user_id,provider' })
  })

  it('takes the lock only when it is free and returns its token', async () => {
    const { db, queries } = fakeDb({ data: [{ id: 'c1' }] })
    const token = await createConnectionStore(db, 'notion', settingsOf).acquireLock('c1', 120)
    expect(typeof token).toBe('string')
    expect(queries[0].calls.find(([method]) => method === 'or')?.[1]).toMatch(/^sync_locked_until\.is\.null,sync_locked_until\.lt\./)
  })

  it('answers null when another run holds the lock', async () => {
    const { db } = fakeDb({ data: [] })
    expect(await createConnectionStore(db, 'notion', settingsOf).acquireLock('c1', 120)).toBeNull()
  })

  it('finishes only the run that owns the lock', async () => {
    const { db, queries } = fakeDb()
    await createConnectionStore(db, 'notion', settingsOf).finishRun('c1', 'token-1', { error: null })
    expect(queries[0].calls).toContainEqual(['eq', 'sync_locked_until', 'token-1'])
  })

  it('throws the database error', async () => {
    const { db } = fakeDb({ error: { message: 'boom' } })
    await expect(createConnectionStore(db, 'notion', settingsOf).markBroken('u1', 'x')).rejects.toThrow('boom')
  })
})
```

`src/lib/integrations/enabled.test.ts`:

```ts
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ createServiceClient: vi.fn(), isAdminUser: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: mocks.createServiceClient }))
vi.mock('@/lib/admin', () => ({ isAdminUser: mocks.isAdminUser }))

import type { User } from '@supabase/supabase-js'
import { integrationConnected } from './enabled'

const admin = { id: 'u1', app_metadata: { role: 'admin' } } as unknown as User

function db(status: string | null, error: { message: string } | null = null) {
  const calls: unknown[][] = []
  const builder: Record<string, unknown> = {}
  for (const method of ['from', 'select', 'eq']) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args])
      return builder
    }
  }
  builder.maybeSingle = async () => ({ data: status ? { status } : null, error })
  return { client: builder, calls }
}

describe('integrationConnected', () => {
  beforeEach(() => mocks.isAdminUser.mockReturnValue(true))

  it('is true for a trusted admin whose connection of that provider is connected', async () => {
    const { client, calls } = db('connected')
    mocks.createServiceClient.mockReturnValue(client)
    expect(await integrationConnected(admin, 'google_calendar')).toBe(true)
    expect(calls).toContainEqual(['eq', 'provider', 'google_calendar'])
  })

  it('is false without the trusted role, without a service client, or on any error', async () => {
    mocks.createServiceClient.mockReturnValue(db('connected').client)
    expect(await integrationConnected({ ...admin, app_metadata: {} } as User, 'notion')).toBe(false)
    mocks.createServiceClient.mockReturnValue(null)
    expect(await integrationConnected(admin, 'notion')).toBe(false)
    mocks.createServiceClient.mockReturnValue(db(null, { message: 'missing table' }).client)
    expect(await integrationConnected(admin, 'notion')).toBe(false)
    mocks.createServiceClient.mockReturnValue(db('setup').client)
    expect(await integrationConnected(admin, 'notion')).toBe(false)
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/lib/integrations/connection-store.test.ts src/lib/integrations/enabled.test.ts`
Expected: FAIL, because `./connection-store` and `./enabled` do not exist.

- [ ] **Step 3: Write the shared modules**

`src/lib/integrations/types.ts`:

```ts
/** Providers stored in integration_connections.provider. */
export type IntegrationProvider = 'notion' | 'google_calendar'

/** integration_connections.status */
export type ConnectionStatus = 'setup' | 'connected' | 'error'
```

`src/lib/integrations/http.ts`:

```ts
/** JSON for the integration routes: never cached, never shared. */
export const integrationJson = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
```

`src/lib/integrations/connection-store.ts`:

```ts
import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { ConnectionStatus, IntegrationProvider } from './types'

export interface ConnectionRow<S> {
  id: string
  userId: string
  secretCiphertext: string
  settings: S
  status: ConnectionStatus
  lastSyncedAt: string | null
  lastError: string | null
}

export interface ConnectionStore<S> {
  getConnection(userId: string): Promise<ConnectionRow<S> | null>
  /** A new or replaced secret: status 'setup', the last error cleared. */
  saveSecret(userId: string, secretCiphertext: string, settings: S): Promise<void>
  saveSettings(userId: string, settings: S, status: ConnectionStatus): Promise<void>
  /** Deletes the connection row only; each integration deletes its own sync rows first. */
  deleteConnection(userId: string): Promise<void>
  /** Status 'error' with `message` as the last error. */
  markBroken(userId: string, message: string): Promise<void>
  /** The lock token (the `sync_locked_until` value this run set), or null when another run holds the lock. */
  acquireLock(connectionId: string, seconds: number): Promise<string | null>
  /** Records the run's outcome and releases the lock, only while `lockToken` is still the stored lock. */
  finishRun(
    connectionId: string,
    lockToken: string,
    outcome: { error: string | null; status?: ConnectionStatus }
  ): Promise<void>
}

interface ConnectionRecord {
  id: string
  user_id: string
  secret_ciphertext: string
  settings: unknown
  status: ConnectionStatus
  last_synced_at: string | null
  last_error: string | null
}

export function checkDbError(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

/** One provider's row of integration_connections, through the service-role client. */
export function createConnectionStore<S>(
  db: SupabaseClient,
  provider: IntegrationProvider,
  settingsOf: (raw: unknown) => S
): ConnectionStore<S> {
  const connections = () => db.from('integration_connections')

  return {
    async getConnection(userId) {
      const { data, error } = await connections()
        .select('id, user_id, secret_ciphertext, settings, status, last_synced_at, last_error')
        .eq('user_id', userId)
        .eq('provider', provider)
        .maybeSingle()
      checkDbError(error)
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
    },

    async saveSecret(userId, secretCiphertext, settings) {
      const { error } = await connections().upsert(
        {
          user_id: userId,
          provider,
          secret_ciphertext: secretCiphertext,
          settings,
          status: 'setup',
          last_error: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,provider' }
      )
      checkDbError(error)
    },

    async saveSettings(userId, settings, status) {
      const { error } = await connections()
        .update({ settings, status, last_error: null, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('provider', provider)
      checkDbError(error)
    },

    async deleteConnection(userId) {
      const { error } = await connections().delete().eq('user_id', userId).eq('provider', provider)
      checkDbError(error)
    },

    async markBroken(userId, message) {
      const { error } = await connections()
        .update({ status: 'error', last_error: message, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('provider', provider)
      checkDbError(error)
    },

    async acquireLock(connectionId, seconds) {
      const now = new Date()
      const until = new Date(now.getTime() + seconds * 1000).toISOString()
      const { data, error } = await connections()
        .update({ sync_locked_until: until })
        .eq('id', connectionId)
        .or(`sync_locked_until.is.null,sync_locked_until.lt.${now.toISOString()}`)
        .select('id')
      checkDbError(error)
      return ((data as unknown[] | null) ?? []).length > 0 ? until : null
    },

    async finishRun(connectionId, lockToken, { error: runError, status }) {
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
        .eq('sync_locked_until', lockToken)
      checkDbError(error)
    },
  }
}
```

`src/lib/integrations/secret.ts`:

```ts
import 'server-only'

import { decryptSecret } from './crypto'
import { integrationJson } from './http'

/**
 * The connection's decrypted secret. When it cannot be decrypted (the key
 * changed, or the value was altered), the connection is marked broken with
 * `message`, so its card offers Reconnect, and the response is a 409 with
 * the message. `label` prefixes the log line, which never includes the secret.
 */
export async function readStoredSecret(
  connection: { userId: string; secretCiphertext: string },
  markBroken: (userId: string, message: string) => Promise<void>,
  message: string,
  label: string
): Promise<{ secret: string; response?: never } | { secret?: never; response: Response }> {
  try {
    return { secret: decryptSecret(connection.secretCiphertext) }
  } catch {
    try {
      await markBroken(connection.userId, message)
    } catch (error) {
      console.error(`${label}: could not mark the connection broken`, error instanceof Error ? error.message : 'unknown error')
    }
    return { response: integrationJson({ error: message }, 409) }
  }
}
```

`src/lib/integrations/enabled.ts`:

```ts
import 'server-only'

import type { User } from '@supabase/supabase-js'
import { isAdminUser } from '@/lib/admin'
import { createServiceClient } from '@/lib/supabase/service'
import type { IntegrationProvider } from './types'

/**
 * Whether a trusted admin has a `connected` connection of this provider. Any
 * failure (the table not migrated yet, no service key) means no, so the
 * layout never breaks over it.
 */
export async function integrationConnected(user: User, provider: IntegrationProvider): Promise<boolean> {
  if (!isAdminUser(user) || user.app_metadata?.role !== 'admin') return false
  const db = createServiceClient()
  if (!db) return false
  try {
    const { data, error } = await db
      .from('integration_connections')
      .select('status')
      .eq('user_id', user.id)
      .eq('provider', provider)
      .maybeSingle()
    if (error) return false
    return (data as { status?: string } | null)?.status === 'connected'
  } catch {
    return false
  }
}
```

- [ ] **Step 4: Run the new tests**

Run: `npx vitest run src/lib/integrations/connection-store.test.ts src/lib/integrations/enabled.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 5: Put the Notion code on the shared pieces**

In `src/lib/integrations/notion/types.ts`, replace line 83 (`export type ConnectionStatus = 'setup' | 'connected' | 'error'`) with:

```ts
export type { ConnectionStatus } from '../types'
import type { ConnectionStatus } from '../types'
```

(The local import keeps `NotionConnectionView.status: ConnectionStatus | 'none'` compiling.)

Replace the top of `src/lib/integrations/notion/store.ts`, from the imports down to the end of `createNotionStore`'s connection methods, so the file reads:

```ts
import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { checkDbError, createConnectionStore, type ConnectionRow, type ConnectionStore } from '../connection-store'
import { EMPTY_MAPPING, type NotionSettings, type SyncedRow } from './types'

/** Rows per read; PostgREST caps a response at its `max-rows` (1000 by default). */
export const SYNCED_PAGE_SIZE = 1000

export type NotionConnectionRow = ConnectionRow<NotionSettings>

export interface NotionStore extends Omit<ConnectionStore<NotionSettings>, 'saveSecret'> {
  /** A new or replaced secret: status 'setup', earlier settings kept. */
  saveSecret(userId: string, secretCiphertext: string, workspaceName: string | null): Promise<void>
  /** Every sync row, read in pages until a short page; throws when any page fails. */
  listSynced(userId: string): Promise<SyncedRow[]>
  countSynced(userId: string): Promise<number>
  upsertSynced(userId: string, row: SyncedRow): Promise<void>
  deleteSynced(userId: string, entryId: string, fieldId: string): Promise<void>
  deleteAllSynced(userId: string): Promise<void>
}

function settingsOf(raw: unknown): NotionSettings {
  const value = (raw ?? null) as Partial<NotionSettings> | null
  return {
    dataSourceId: value?.dataSourceId ?? null,
    dataSourceTitle: value?.dataSourceTitle ?? null,
    workspaceName: value?.workspaceName ?? null,
    mapping: { ...EMPTY_MAPPING, ...(value?.mapping ?? {}) },
  }
}

export function createNotionStore(db: SupabaseClient): NotionStore {
  const base = createConnectionStore(db, 'notion', settingsOf)
  const synced = () => db.from('notion_synced_insights')

  return {
    ...base,

    async saveSecret(userId, secretCiphertext, workspaceName) {
      const existing = await base.getConnection(userId)
      await base.saveSecret(userId, secretCiphertext, { ...(existing?.settings ?? settingsOf(null)), workspaceName })
    },

    async deleteConnection(userId) {
      const { error } = await synced().delete().eq('user_id', userId)
      checkDbError(error)
      await base.deleteConnection(userId)
    },
```

Then keep the existing `listSynced`, `countSynced`, `upsertSynced`, `deleteSynced` and `deleteAllSynced` methods as they are, but replace every `check(error)` in them with `checkDbError(error)`. Delete the old `PROVIDER` constant, the `NotionConnectionRow` interface, the `ConnectionRecord` interface, the old `settingsOf`, the old `check` function, and the old `getConnection`, `saveSettings`, `markBroken`, `acquireLock` and `finishRun` implementations. They now come from `base`.

In `src/lib/integrations/notion/route-context.ts`, replace `notionJson` and `readNotionSecret` with:

```ts
import { integrationJson } from '@/lib/integrations/http'
import { readStoredSecret } from '@/lib/integrations/secret'

export const notionJson = integrationJson

export const SECRET_UNREADABLE = "The saved secret can't be read. Reconnect to continue."

/** See readStoredSecret: decrypt, or mark the connection broken and answer 409. */
export function readNotionSecret(store: NotionStore, connection: NotionConnectionRow) {
  return readStoredSecret(connection, (userId, message) => store.markBroken(userId, message), SECRET_UNREADABLE, 'Notion')
}
```

Remove its now unused `decryptSecret` import. Keep `notionRouteContext` as it is.

Replace the body of `src/lib/integrations/notion/enabled.ts` with:

```ts
import 'server-only'

import type { User } from '@supabase/supabase-js'
import { integrationConnected } from '@/lib/integrations/enabled'

/** Whether this user's journal saves should trigger a Notion sync: a trusted admin with a connected Notion. */
export function notionSyncEnabled(user: User): Promise<boolean> {
  return integrationConnected(user, 'notion')
}
```

- [ ] **Step 6: Run every integration test and the type check**

Run: `npx vitest run src/lib/integrations src/app/api/integrations src/components/settings && npx tsc --noEmit -p .`
Expected: all PASS, including the unchanged Notion tests (`store.test.ts`, `route-context.test.ts`, `sync.test.ts`, `routes.test.ts`), and tsc clean.

- [ ] **Step 7: Document**

In `docs/features/notion-export.md`, "Source locations", add a bullet after the crypto one:

```markdown
- `src/lib/integrations/`: `connection-store.ts` (the connection row, lock and run outcome, shared with Google Calendar), `secret.ts` (decrypt or mark broken), `http.ts` (the JSON helper), `enabled.ts` (the "connected" check behind `notionSyncEnabled`), `types.ts`.
```

- [ ] **Step 8: Commit**

```bash
git add src/lib/integrations docs/features/notion-export.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "refactor(integrations): share the connection store, secret reader and connected check

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Table, types and configuration

**Files:**
- Create: `supabase/migrations/20261211120000_google_calendar_sync.sql`
- Create: `src/lib/integrations/google-calendar/types.ts`, `src/lib/integrations/google-calendar/config.ts`, `src/lib/integrations/google-calendar/config.test.ts`
- Modify: `docs/backend/data-model.md` (the `integration_connections` row: provider `google_calendar` and its settings; a new `calendar_synced_blocks` row)

**Interfaces:**
- Consumes: `ConnectionStatus` from `src/lib/integrations/types.ts`; `integrationsConfigured()` from `src/lib/integrations/crypto.ts`.
- Produces (in `types.ts`, client-safe, no `server-only`):
  - `CalendarSettings { calendarId: string | null; calendarTitle: string | null }`, `EMPTY_CALENDAR_SETTINGS`
  - `CalendarSummary { id: string; title: string; primary: boolean }`
  - `CalendarConnectionView { status: ConnectionStatus | 'none'; calendarId; calendarTitle; lastSyncedAt; lastError; syncedCount }`
  - `CalendarSyncedRow { planDate: string; blockId: string; calendarId: string; eventId: string; contentHash: string }`
  - `PlanForSync { planDate: string; blocks: DayPlanBlock[] }`
  - `BusyEvent { id: string; title: string; calendarTitle: string; startMinutes: number; endMinutes: number }`, `AllDayEvent { id: string; title: string }`
  - `ConnectReason` and `CONNECT_REASON_MESSAGES`
- Produces (in `config.ts`): `OAuthConfig { clientId; clientSecret; redirectUri; appUrl }`, `oauthConfig(): OAuthConfig | null`, `googleCalendarConfigured(): boolean`, and `GOOGLE_CALENDAR_NOT_CONFIGURED`.

- [ ] **Step 1: Write the migration** `supabase/migrations/20261211120000_google_calendar_sync.sql`

```sql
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
```

- [ ] **Step 2: Write the failing config test** `src/lib/integrations/google-calendar/config.test.ts`

```ts
// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { googleCalendarConfigured, oauthConfig } from './config'

function setAll() {
  vi.stubEnv('GOOGLE_CALENDAR_CLIENT_ID', 'client-id')
  vi.stubEnv('GOOGLE_CALENDAR_CLIENT_SECRET', 'client-secret')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://uselifequest.com/')
  vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', randomBytes(32).toString('base64'))
}

describe('Google Calendar configuration', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('builds the redirect URI from the app URL, without a double slash', () => {
    setAll()
    expect(oauthConfig()).toEqual({
      clientId: 'client-id',
      clientSecret: 'client-secret',
      appUrl: 'https://uselifequest.com',
      redirectUri: 'https://uselifequest.com/api/integrations/google-calendar/callback',
    })
    expect(googleCalendarConfigured()).toBe(true)
  })

  it.each(['GOOGLE_CALENDAR_CLIENT_ID', 'GOOGLE_CALENDAR_CLIENT_SECRET', 'NEXT_PUBLIC_APP_URL', 'INTEGRATIONS_ENCRYPTION_KEY'])(
    'is not configured without %s',
    (name) => {
      setAll()
      vi.stubEnv(name, '')
      expect(googleCalendarConfigured()).toBe(false)
    }
  )
})
```

- [ ] **Step 3: Run it to verify it fails**

Run: `npx vitest run src/lib/integrations/google-calendar/config.test.ts`
Expected: FAIL, because `./config` does not exist.

- [ ] **Step 4: Write `types.ts` and `config.ts`**

`src/lib/integrations/google-calendar/types.ts`:

```ts
import type { DayPlanBlock } from '@/lib/types'
import type { ConnectionStatus } from '../types'

export type { ConnectionStatus }

export interface CalendarSettings {
  calendarId: string | null
  calendarTitle: string | null
}

export const EMPTY_CALENDAR_SETTINGS: CalendarSettings = { calendarId: null, calendarTitle: null }

/** A calendar the admin can write to, for the picker. */
export interface CalendarSummary {
  id: string
  title: string
  primary: boolean
}

/** What GET /api/integrations/google-calendar returns; never the token. */
export interface CalendarConnectionView {
  status: ConnectionStatus | 'none'
  calendarId: string | null
  calendarTitle: string | null
  lastSyncedAt: string | null
  lastError: string | null
  syncedCount: number
}

/** One row of calendar_synced_blocks. */
export interface CalendarSyncedRow {
  planDate: string
  blockId: string
  calendarId: string
  eventId: string
  contentHash: string
}

/** A day_plans row as the sync reads it. */
export interface PlanForSync {
  planDate: string
  blocks: DayPlanBlock[]
}

/** A timed Google event on the planned day, in minutes from 00:00 (0..1440) in the profile timezone. */
export interface BusyEvent {
  id: string
  title: string
  calendarTitle: string
  startMinutes: number
  endMinutes: number
}

export interface AllDayEvent {
  id: string
  title: string
}

export type ConnectReason = 'denied' | 'state' | 'scopes' | 'exchange' | 'config' | 'forbidden' | 'failed'

/** The card's sentence for /settings?google-calendar=error&reason=<code>. */
export const CONNECT_REASON_MESSAGES: Record<ConnectReason, string> = {
  denied: 'Google Calendar was not connected: access was cancelled at Google.',
  state: 'The Google sign-in expired or did not match. Try connecting again.',
  scopes: 'Google did not grant access to your calendars. Connect again and allow both permissions.',
  exchange: 'Google did not accept the sign-in. Try connecting again.',
  config: 'Google Calendar is not configured on this server.',
  forbidden: 'Only a trusted admin can connect Google Calendar.',
  failed: 'Connecting Google Calendar failed. Try again.',
}
```

`src/lib/integrations/google-calendar/config.ts`:

```ts
import 'server-only'

import { integrationsConfigured } from '@/lib/integrations/crypto'

export const GOOGLE_CALENDAR_NOT_CONFIGURED = 'Google Calendar is not configured on this server.'

export interface OAuthConfig {
  clientId: string
  clientSecret: string
  /** NEXT_PUBLIC_APP_URL without a trailing slash. */
  appUrl: string
  /** Must match a redirect URI registered on the Google OAuth client exactly. */
  redirectUri: string
}

/** The OAuth client and the app URL, or null when any is missing. */
export function oauthConfig(): OAuthConfig | null {
  const clientId = process.env.GOOGLE_CALENDAR_CLIENT_ID?.trim()
  const clientSecret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim()
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, '')
  if (!clientId || !clientSecret || !appUrl) return null
  return { clientId, clientSecret, appUrl, redirectUri: `${appUrl}/api/integrations/google-calendar/callback` }
}

/** The OAuth client, the app URL and the encryption key are all set. The service key is checked by the route context. */
export function googleCalendarConfigured(): boolean {
  return oauthConfig() !== null && integrationsConfigured()
}
```

- [ ] **Step 5: Run the test**

Run: `npx vitest run src/lib/integrations/google-calendar/config.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 6: Document the data model**

In `docs/backend/data-model.md`, in the `integration_connections` row, change "(`notion` only)" to "(`notion` or `google_calendar`)" and append before "Unique on": "For `google_calendar`, `secret_ciphertext` is the OAuth refresh token and `settings` holds `calendarId` and `calendarTitle` ([Google Calendar sync](../features/google-calendar-sync.md)); the provider check was widened by `supabase/migrations/20261211120000_google_calendar_sync.sql`." Add a row after `notion_synced_insights`:

```markdown
| `calendar_synced_blocks` | One row per plan block that has an event in Google Calendar: `user_id`, `plan_date`, `block_id` (primary key together), `calendar_id` (where the event is), `event_id`, `content_hash`, `synced_at`. No foreign key to `day_plans`, so the row outlives a removed block and its event can still be deleted; rows dated before today are deleted by the next sync run (their events stay). Service-only like `integration_connections`. Migration `supabase/migrations/20261211120000_google_calendar_sync.sql` |
```

(The link to `google-calendar-sync.md` resolves once Task 10 creates it.)

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20261211120000_google_calendar_sync.sql src/lib/integrations/google-calendar docs/backend/data-model.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(google-calendar): sync table, shared types and configuration check

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: OAuth

**Files:**
- Create: `src/lib/integrations/google-calendar/oauth.ts`, `src/lib/integrations/google-calendar/oauth.test.ts`

**Interfaces:**
- Consumes: `OAuthConfig` from `config.ts`.
- Produces:
  - Constants: `GOOGLE_AUTH_URL`, `GOOGLE_TOKEN_URL`, `GOOGLE_REVOKE_URL`, `CALENDAR_SCOPES` (readonly tuple), `OAUTH_COOKIE = 'lq_gcal_oauth'`, `OAUTH_COOKIE_PATH = '/api/integrations/google-calendar'`, `OAUTH_COOKIE_SECONDS = 600`, `OAUTH_TIMEOUT_MS = 15_000`
  - `class GoogleOAuthError extends Error { code: string }`
  - `createOAuthState(): { state: string; verifier: string; challenge: string }` and `codeChallenge(verifier: string): string`
  - `encodeOAuthCookie(value: { state: string; verifier: string }): string` and `decodeOAuthCookie(raw: string | undefined): { state: string; verifier: string } | null`
  - `buildAuthUrl(config: OAuthConfig, state: string, challenge: string): string`
  - `exchangeCode(config, code, verifier, fetcher?): Promise<{ refreshToken: string; scopes: string[] }>`
  - `hasCalendarScopes(scopes: string[]): boolean`
  - `refreshAccessToken(config, refreshToken, fetcher?): Promise<string>`
  - `revokeToken(token, fetcher?): Promise<void>`

- [ ] **Step 1: Write the failing tests** `src/lib/integrations/google-calendar/oauth.test.ts`

```ts
// @vitest-environment node
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import {
  CALENDAR_SCOPES,
  GoogleOAuthError,
  buildAuthUrl,
  codeChallenge,
  createOAuthState,
  decodeOAuthCookie,
  encodeOAuthCookie,
  exchangeCode,
  hasCalendarScopes,
  refreshAccessToken,
  revokeToken,
} from './oauth'

const config = {
  clientId: 'client-id',
  clientSecret: 'client-secret',
  appUrl: 'https://uselifequest.com',
  redirectUri: 'https://uselifequest.com/api/integrations/google-calendar/callback',
}

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

describe('Google OAuth', () => {
  it('makes a fresh state and an S256 challenge that matches its verifier', () => {
    const a = createOAuthState()
    const b = createOAuthState()
    expect(a.state).not.toBe(b.state)
    expect(a.verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/)
    expect(a.challenge).toBe(createHash('sha256').update(a.verifier).digest('base64url'))
    expect(codeChallenge(a.verifier)).toBe(a.challenge)
  })

  it('round-trips the cookie and rejects anything else', () => {
    const value = encodeOAuthCookie({ state: 's1', verifier: 'v1' })
    expect(decodeOAuthCookie(value)).toEqual({ state: 's1', verifier: 'v1' })
    expect(decodeOAuthCookie(undefined)).toBeNull()
    expect(decodeOAuthCookie('not-base64-json')).toBeNull()
    expect(decodeOAuthCookie(Buffer.from('{"state":1}').toString('base64url'))).toBeNull()
  })

  it('builds the consent URL with offline access, both scopes and PKCE', () => {
    const url = new URL(buildAuthUrl(config, 'state-1', 'challenge-1'))
    expect(`${url.origin}${url.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'client-id',
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: CALENDAR_SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'false',
      state: 'state-1',
      code_challenge: 'challenge-1',
      code_challenge_method: 'S256',
    })
  })

  it('exchanges the code for a refresh token and the granted scopes', async () => {
    const fetcher = vi.fn(async () => reply(200, { access_token: 'a', refresh_token: 'r', scope: CALENDAR_SCOPES.join(' ') }))
    const result = await exchangeCode(config, 'code-1', 'verifier-1', fetcher as unknown as typeof fetch)
    expect(result).toEqual({ refreshToken: 'r', scopes: [...CALENDAR_SCOPES] })
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://oauth2.googleapis.com/token')
    expect(Object.fromEntries(new URLSearchParams(init.body as string))).toEqual({
      grant_type: 'authorization_code',
      code: 'code-1',
      code_verifier: 'verifier-1',
      redirect_uri: config.redirectUri,
      client_id: 'client-id',
      client_secret: 'client-secret',
    })
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('fails the exchange without a refresh token, or when Google refuses', async () => {
    const noRefresh = vi.fn(async () => reply(200, { access_token: 'a', scope: '' }))
    await expect(exchangeCode(config, 'c', 'v', noRefresh as unknown as typeof fetch)).rejects.toMatchObject({ code: 'no_refresh_token' })
    const refused = vi.fn(async () => reply(400, { error: 'invalid_grant', error_description: 'Bad Request' }))
    const error = await exchangeCode(config, 'c', 'v', refused as unknown as typeof fetch).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(GoogleOAuthError)
    expect((error as GoogleOAuthError).code).toBe('invalid_grant')
  })

  it('needs both scopes', () => {
    expect(hasCalendarScopes([...CALENDAR_SCOPES, 'openid'])).toBe(true)
    expect(hasCalendarScopes([CALENDAR_SCOPES[1]])).toBe(false)
  })

  it('refreshes an access token, and reports invalid_grant by its code', async () => {
    const ok = vi.fn(async () => reply(200, { access_token: 'fresh', expires_in: 3599 }))
    expect(await refreshAccessToken(config, 'r', ok as unknown as typeof fetch)).toBe('fresh')
    const body = Object.fromEntries(new URLSearchParams((ok.mock.calls[0] as unknown as [string, RequestInit])[1].body as string))
    expect(body).toEqual({ grant_type: 'refresh_token', refresh_token: 'r', client_id: 'client-id', client_secret: 'client-secret' })

    const expired = vi.fn(async () => reply(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }))
    await expect(refreshAccessToken(config, 'r', expired as unknown as typeof fetch)).rejects.toMatchObject({ code: 'invalid_grant' })
  })

  it('never puts the token in an error message', async () => {
    const refused = vi.fn(async () => reply(400, { error: 'invalid_grant', error_description: 'bad' }))
    const error = (await refreshAccessToken(config, 'secret-refresh-token', refused as unknown as typeof fetch).catch((e: unknown) => e)) as Error
    expect(error.message).not.toContain('secret-refresh-token')
  })

  it('revokes with the token in the form body', async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 200 }))
    await revokeToken('r', fetcher as unknown as typeof fetch)
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://oauth2.googleapis.com/revoke')
    expect(init.body).toBe('token=r')
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/lib/integrations/google-calendar/oauth.test.ts`
Expected: FAIL, because `./oauth` does not exist.

- [ ] **Step 3: Write `oauth.ts`**

```ts
import 'server-only'

import { createHash, randomBytes } from 'node:crypto'
import type { OAuthConfig } from './config'

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
export const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke'

/** List the calendars, and create, change and delete events. */
export const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
] as const

export const OAUTH_COOKIE = 'lq_gcal_oauth'
export const OAUTH_COOKIE_PATH = '/api/integrations/google-calendar'
export const OAUTH_COOKIE_SECONDS = 600
export const OAUTH_TIMEOUT_MS = 15_000

/** Google's token endpoint said no. `code` is Google's `error` value; the message never contains a token. */
export class GoogleOAuthError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'GoogleOAuthError'
  }
}

export function codeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url')
}

/** A random state for CSRF and a PKCE verifier (43 base64url characters) with its S256 challenge. */
export function createOAuthState(): { state: string; verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url')
  return { state: randomBytes(24).toString('base64url'), verifier, challenge: codeChallenge(verifier) }
}

export function encodeOAuthCookie(value: { state: string; verifier: string }): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url')
}

export function decodeOAuthCookie(raw: string | undefined): { state: string; verifier: string } | null {
  if (!raw) return null
  try {
    const value = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as { state?: unknown; verifier?: unknown }
    if (typeof value.state !== 'string' || typeof value.verifier !== 'string') return null
    return { state: value.state, verifier: value.verifier }
  } catch {
    return null
  }
}

export function buildAuthUrl(config: OAuthConfig, state: string, challenge: string): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: CALENDAR_SCOPES.join(' '),
    access_type: 'offline',
    // Always show consent, so Google returns a refresh token on every connect.
    prompt: 'consent',
    include_granted_scopes: 'false',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  })
  return `${GOOGLE_AUTH_URL}?${params}`
}

type TokenReply = { access_token?: string; refresh_token?: string; scope?: string; error?: string; error_description?: string }

async function tokenRequest(form: Record<string, string>, fetcher: typeof fetch): Promise<TokenReply> {
  const response = await fetcher(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
    cache: 'no-store',
    signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
  })
  const data = (await response.json().catch(() => ({}))) as TokenReply
  if (!response.ok) {
    throw new GoogleOAuthError(data.error ?? 'unknown', `Google refused the request (${data.error ?? response.status}).`)
  }
  return data
}

export async function exchangeCode(
  config: OAuthConfig,
  code: string,
  verifier: string,
  fetcher: typeof fetch = fetch
): Promise<{ refreshToken: string; scopes: string[] }> {
  const data = await tokenRequest(
    {
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: config.redirectUri,
      client_id: config.clientId,
      client_secret: config.clientSecret,
    },
    fetcher
  )
  if (!data.refresh_token) throw new GoogleOAuthError('no_refresh_token', 'Google returned no refresh token.')
  return { refreshToken: data.refresh_token, scopes: (data.scope ?? '').split(' ').filter(Boolean) }
}

export function hasCalendarScopes(scopes: string[]): boolean {
  return CALENDAR_SCOPES.every((scope) => scopes.includes(scope))
}

/** A fresh access token (about an hour). `invalid_grant` means expired or revoked. */
export async function refreshAccessToken(config: OAuthConfig, refreshToken: string, fetcher: typeof fetch = fetch): Promise<string> {
  const data = await tokenRequest(
    { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: config.clientId, client_secret: config.clientSecret },
    fetcher
  )
  if (!data.access_token) throw new GoogleOAuthError('no_access_token', 'Google returned no access token.')
  return data.access_token
}

/** Best effort: the caller decides what a failure means. */
export async function revokeToken(token: string, fetcher: typeof fetch = fetch): Promise<void> {
  const response = await fetcher(GOOGLE_REVOKE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }).toString(),
    cache: 'no-store',
    signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
  })
  if (!response.ok) throw new GoogleOAuthError('revoke_failed', `Google answered ${response.status} to the revoke.`)
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/lib/integrations/google-calendar/oauth.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/integrations/google-calendar/oauth.ts src/lib/integrations/google-calendar/oauth.test.ts
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(google-calendar): OAuth with PKCE, state cookie, refresh and revoke

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: The Calendar API client

**Files:**
- Create: `src/lib/integrations/google-calendar/client.ts`, `src/lib/integrations/google-calendar/client.test.ts`

**Interfaces:**
- Produces:
  - `CALENDAR_API`, `REQUEST_TIMEOUT_MS = 15_000`
  - `class GoogleApiError extends Error { status: number; reason: string }`
  - `class GoogleTimeoutError extends Error` (message `Google Calendar did not answer within 15 seconds. Try again later.`)
  - `interface CalendarListEntry { id: string; summary?: string; summaryOverride?: string; primary?: boolean; accessRole?: string; selected?: boolean }`
  - `createCalendarClient(accessToken: string, options?: { fetch?; sleep?; timeoutMs? })`, which returns:
    - `listCalendars(minAccessRole?: 'writer'): Promise<CalendarListEntry[]>`
    - `insertEvent(calendarId: string, body: object): Promise<{ id: string }>`
    - `patchEvent(calendarId: string, eventId: string, body: object): Promise<void>`
    - `deleteEvent(calendarId: string, eventId: string): Promise<void>`
  - `type CalendarClient = ReturnType<typeof createCalendarClient>`
  - Phase 2 (Task 11) adds `listEvents`.

- [ ] **Step 1: Write the failing tests** `src/lib/integrations/google-calendar/client.test.ts`

```ts
// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { GoogleApiError, GoogleTimeoutError, createCalendarClient } from './client'

function reply(status: number, body?: unknown, headers: Record<string, string> = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })
}

function setup(replies: Response[]) {
  const fetch = vi.fn(async () => replies.shift() ?? reply(500, {}))
  const sleep = vi.fn(async () => {})
  const client = createCalendarClient('access-1', { fetch: fetch as unknown as typeof globalThis.fetch, sleep })
  return { client, fetch, sleep }
}

const call = (fetch: ReturnType<typeof vi.fn>, n = 0) => fetch.mock.calls[n] as unknown as [string, RequestInit]

describe('createCalendarClient', () => {
  it('sends the access token and a timeout signal', async () => {
    const { client, fetch } = setup([reply(200, { items: [] })])
    await client.listCalendars()
    const [, init] = call(fetch)
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer access-1')
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('lists calendars across pages, filtered by access role', async () => {
    const { client, fetch } = setup([
      reply(200, { items: [{ id: 'a', summary: 'A', accessRole: 'owner', primary: true }], nextPageToken: 'p2' }),
      reply(200, { items: [{ id: 'b', summary: 'B', accessRole: 'writer' }] }),
    ])
    expect((await client.listCalendars('writer')).map((entry) => entry.id)).toEqual(['a', 'b'])
    expect(call(fetch, 0)[0]).toBe('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=writer')
    expect(call(fetch, 1)[0]).toBe('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=writer&pageToken=p2')
  })

  it('inserts, patches and deletes events, encoding the calendar id', async () => {
    const { client, fetch } = setup([reply(200, { id: 'ev1' }), reply(200, { id: 'ev1' }), reply(204)])
    expect(await client.insertEvent('me@example.com', { summary: 'A' })).toEqual({ id: 'ev1' })
    await client.patchEvent('me@example.com', 'ev1', { summary: 'B' })
    await client.deleteEvent('me@example.com', 'ev1')
    expect(call(fetch, 0)[0]).toBe('https://www.googleapis.com/calendar/v3/calendars/me%40example.com/events')
    expect(call(fetch, 0)[1].method).toBe('POST')
    expect(JSON.parse(call(fetch, 0)[1].body as string)).toEqual({ summary: 'A' })
    expect(call(fetch, 1)[0]).toBe('https://www.googleapis.com/calendar/v3/calendars/me%40example.com/events/ev1')
    expect(call(fetch, 1)[1].method).toBe('PATCH')
    expect(call(fetch, 2)[1].method).toBe('DELETE')
  })

  it('retries a 429 once after Retry-After, capped at 10 s', async () => {
    const { client, sleep } = setup([reply(429, {}, { 'retry-after': '30' }), reply(200, { id: 'ev1' })])
    expect(await client.insertEvent('c', {})).toEqual({ id: 'ev1' })
    expect(sleep).toHaveBeenCalledWith(10_000)
  })

  it('retries a rate-limit 403 and a 5xx, but not another 403', async () => {
    const rateLimited = { error: { code: 403, message: 'Rate Limit Exceeded', errors: [{ reason: 'rateLimitExceeded' }] } }
    const first = setup([reply(403, rateLimited), reply(200, { id: 'x' })])
    expect(await first.client.insertEvent('c', {})).toEqual({ id: 'x' })
    expect(first.sleep).toHaveBeenCalledWith(1000)

    const second = setup([reply(503, {}), reply(200, { id: 'y' })])
    expect(await second.client.insertEvent('c', {})).toEqual({ id: 'y' })

    const forbidden = { error: { code: 403, message: 'Forbidden', errors: [{ reason: 'forbidden' }] } }
    const third = setup([reply(403, forbidden)])
    const error = await third.client.insertEvent('c', {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(GoogleApiError)
    expect(error).toMatchObject({ status: 403, reason: 'forbidden', message: 'Forbidden' })
    expect(third.fetch).toHaveBeenCalledTimes(1)
  })

  it('gives up after the second failure', async () => {
    const { client, fetch } = setup([reply(500, {}), reply(500, { error: { message: 'Backend Error' } })])
    await expect(client.deleteEvent('c', 'e')).rejects.toMatchObject({ status: 500, message: 'Backend Error' })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('reports a 410 for an event already deleted', async () => {
    const { client } = setup([reply(410, { error: { code: 410, message: 'Resource has been deleted', errors: [{ reason: 'deleted' }] } })])
    await expect(client.deleteEvent('c', 'e')).rejects.toMatchObject({ status: 410, reason: 'deleted' })
  })

  it('turns a request that times out into GoogleTimeoutError', async () => {
    const fetch = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        })
    )
    const client = createCalendarClient('a', { fetch: fetch as unknown as typeof globalThis.fetch, timeoutMs: 20 })
    const error = await client.insertEvent('c', {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(GoogleTimeoutError)
    expect(new GoogleTimeoutError(15_000).message).toBe('Google Calendar did not answer within 15 seconds. Try again later.')
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/lib/integrations/google-calendar/client.test.ts`
Expected: FAIL, because `./client` does not exist.

- [ ] **Step 3: Write `client.ts`**

```ts
import 'server-only'

export const CALENDAR_API = 'https://www.googleapis.com/calendar/v3'
/** One request (sending and reading the answer) is given up after this long. */
export const REQUEST_TIMEOUT_MS = 15_000
const MAX_RETRY_WAIT_SECONDS = 10
const RATE_LIMIT_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded'])

export class GoogleApiError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
    message: string
  ) {
    super(message)
    this.name = 'GoogleApiError'
  }
}

export class GoogleTimeoutError extends Error {
  constructor(ms: number) {
    super(`Google Calendar did not answer within ${ms / 1000} seconds. Try again later.`)
    this.name = 'GoogleTimeoutError'
  }
}

export interface CalendarListEntry {
  id: string
  summary?: string
  summaryOverride?: string
  primary?: boolean
  accessRole?: string
  /** Ticked as visible in Google Calendar. */
  selected?: boolean
}

interface ClientOptions {
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  /** Per-request timeout in ms; defaults to REQUEST_TIMEOUT_MS. */
  timeoutMs?: number
}

type ErrorBody = { error?: { message?: string; errors?: { reason?: string }[] } } | null

export function createCalendarClient(accessToken: string, options: ClientOptions = {}) {
  const doFetch = options.fetch ?? fetch
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS
  const enc = encodeURIComponent

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      let response: Response
      let data: unknown
      try {
        response = await doFetch(`${CALENDAR_API}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${accessToken}`,
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
        })
        data = response.status === 204 ? null : await response.json().catch(() => null)
      } catch (error) {
        // AbortSignal.timeout rejects with a DOMException named TimeoutError.
        if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
          throw new GoogleTimeoutError(timeoutMs)
        }
        throw error
      }
      if (response.ok) return data as T

      const failure = (data as ErrorBody)?.error
      const reason = failure?.errors?.[0]?.reason ?? ''
      const retryable =
        response.status === 429 || response.status >= 500 || (response.status === 403 && RATE_LIMIT_REASONS.has(reason))
      if (retryable && attempt === 0) {
        const seconds = Number(response.headers.get('retry-after'))
        const waitSeconds = Number.isFinite(seconds) && seconds > 0 ? seconds : 1
        await sleep(Math.min(waitSeconds, MAX_RETRY_WAIT_SECONDS) * 1000)
        continue
      }
      throw new GoogleApiError(response.status, reason, failure?.message ?? `Google answered ${response.status}.`)
    }
  }

  return {
    async listCalendars(minAccessRole?: 'writer'): Promise<CalendarListEntry[]> {
      const entries: CalendarListEntry[] = []
      let pageToken: string | undefined
      do {
        const params = new URLSearchParams()
        if (minAccessRole) params.set('minAccessRole', minAccessRole)
        if (pageToken) params.set('pageToken', pageToken)
        const query = params.toString()
        const page = await request<{ items?: CalendarListEntry[]; nextPageToken?: string }>(
          'GET',
          `/users/me/calendarList${query ? `?${query}` : ''}`
        )
        entries.push(...(page?.items ?? []))
        pageToken = page?.nextPageToken
      } while (pageToken)
      return entries
    },

    insertEvent(calendarId: string, body: object): Promise<{ id: string }> {
      return request<{ id: string }>('POST', `/calendars/${enc(calendarId)}/events`, body)
    },

    async patchEvent(calendarId: string, eventId: string, body: object): Promise<void> {
      await request('PATCH', `/calendars/${enc(calendarId)}/events/${enc(eventId)}`, body)
    },

    async deleteEvent(calendarId: string, eventId: string): Promise<void> {
      await request('DELETE', `/calendars/${enc(calendarId)}/events/${enc(eventId)}`)
    },
  }
}

export type CalendarClient = ReturnType<typeof createCalendarClient>
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/lib/integrations/google-calendar/client.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/integrations/google-calendar/client.ts src/lib/integrations/google-calendar/client.test.ts
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(google-calendar): Calendar API client with timeout and one retry

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Event content and the sync planner

**Files:**
- Create: `src/lib/integrations/google-calendar/events.ts`, `src/lib/integrations/google-calendar/events.test.ts`
- Create: `src/lib/integrations/google-calendar/plan.ts`, `src/lib/integrations/google-calendar/plan.test.ts`

**Interfaces:**
- Consumes: `DayPlanBlock` (`src/lib/types.ts`); `addDays(dateKey, amount)` (`src/lib/dates.ts`); `PlanForSync` and `CalendarSyncedRow` (`types.ts`).
- Produces:
  - `interface CalendarEventBody { summary: string; description: string; start: { dateTime: string; timeZone: string }; end: { dateTime: string; timeZone: string }; reminders: { useDefault: true }; extendedProperties: { private: { lifequestBlockId: string; lifequestPlanDate: string } }; status: 'confirmed' }`
  - `blockKind(block: DayPlanBlock): string`
  - `buildEvent(block, planDate, timeZone, appUrl): CalendarEventBody | null`
  - `hashEvent(event: CalendarEventBody): string`
  - `type CalendarOperation`, one of:
    - `{ kind: 'create'; planDate; blockId; event; hash }`
    - `{ kind: 'update'; planDate; blockId; eventId; event; hash }`
    - `{ kind: 'move'; planDate; blockId; fromCalendarId; eventId; event; hash }`
    - `{ kind: 'delete'; planDate; blockId; calendarId; eventId }`
  - `planCalendarSync(input: { plans: PlanForSync[]; rows: CalendarSyncedRow[]; calendarId: string; today: string; timeZone: string; appUrl: string }): CalendarOperation[]`

- [ ] **Step 1: Write the failing tests**

`src/lib/integrations/google-calendar/events.test.ts`:

```ts
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { DayPlanBlock } from '@/lib/types'
import { blockKind, buildEvent, hashEvent } from './events'

function block(overrides: Partial<DayPlanBlock> = {}): DayPlanBlock {
  return { id: 'b1', start_time: '09:00', end_time: '10:30', title: 'Write brief', category: 'deep_work', ...overrides }
}

const APP = 'https://uselifequest.com'

describe('buildEvent', () => {
  it('places the block on its date in the profile timezone', () => {
    expect(buildEvent(block({ outcome_role: 'must_win', source_type: 'task' }), '2026-12-11', 'Europe/Berlin', APP)).toEqual({
      summary: 'Write brief',
      description: 'Main focus\n\nPlanned in LifeQuest: https://uselifequest.com/plan',
      start: { dateTime: '2026-12-11T09:00:00', timeZone: 'Europe/Berlin' },
      end: { dateTime: '2026-12-11T10:30:00', timeZone: 'Europe/Berlin' },
      reminders: { useDefault: true },
      extendedProperties: { private: { lifequestBlockId: 'b1', lifequestPlanDate: '2026-12-11' } },
      status: 'confirmed',
    })
  })

  it('ends on the next day at 24:00 or when the end is not after the start', () => {
    expect(buildEvent(block({ start_time: '23:00', end_time: '24:00' }), '2026-12-31', 'UTC', APP)?.end).toEqual({
      dateTime: '2027-01-01T00:00:00',
      timeZone: 'UTC',
    })
    expect(buildEvent(block({ start_time: '23:30', end_time: '00:30' }), '2026-12-11', 'UTC', APP)?.end.dateTime).toBe(
      '2026-12-12T00:30:00'
    )
  })

  it('skips a block whose times are not valid', () => {
    expect(buildEvent(block({ start_time: '9:00' }), '2026-12-11', 'UTC', APP)).toBeNull()
    expect(buildEvent(block({ end_time: '25:00' }), '2026-12-11', 'UTC', APP)).toBeNull()
    expect(buildEvent(block({ start_time: '24:00' }), '2026-12-11', 'UTC', APP)).toBeNull()
  })

  it('names an empty title', () => {
    expect(buildEvent(block({ title: '   ' }), '2026-12-11', 'UTC', APP)?.summary).toBe('Untitled block')
  })
})

describe('blockKind', () => {
  it('prefers the priority, then the source, then a plain block', () => {
    expect(blockKind(block({ outcome_role: 'progress', source_type: 'task' }))).toBe('Second task')
    expect(blockKind(block({ outcome_role: 'health' }))).toBe('Recharge')
    expect(blockKind(block({ source_type: 'habit' }))).toBe('Habit')
    expect(blockKind(block({ source_type: 'journal' }))).toBe('Reflection')
    expect(blockKind(block({ source_type: 'workout' }))).toBe('Training')
    expect(blockKind(block({ source_type: 'task' }))).toBe('Task')
    expect(blockKind(block({ source_type: 'manual' }))).toBe('Plan block')
    expect(blockKind(block())).toBe('Plan block')
  })
})

describe('hashEvent', () => {
  it('changes with the title, the times or the timezone, and only then', () => {
    const base = buildEvent(block(), '2026-12-11', 'UTC', APP)!
    expect(hashEvent(base)).toBe(hashEvent(buildEvent(block(), '2026-12-11', 'UTC', APP)!))
    expect(hashEvent(base)).not.toBe(hashEvent(buildEvent(block({ title: 'Other' }), '2026-12-11', 'UTC', APP)!))
    expect(hashEvent(base)).not.toBe(hashEvent(buildEvent(block({ end_time: '11:00' }), '2026-12-11', 'UTC', APP)!))
    expect(hashEvent(base)).not.toBe(hashEvent(buildEvent(block(), '2026-12-11', 'Europe/Berlin', APP)!))
  })
})
```

`src/lib/integrations/google-calendar/plan.test.ts`:

```ts
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { DayPlanBlock } from '@/lib/types'
import { buildEvent, hashEvent } from './events'
import { planCalendarSync } from './plan'
import type { CalendarSyncedRow, PlanForSync } from './types'

const APP = 'https://uselifequest.com'
const TODAY = '2026-12-11'

function block(id: string, start: string, end: string, title = id): DayPlanBlock {
  return { id, start_time: start, end_time: end, title, category: 'other' }
}

function rowFor(planDate: string, b: DayPlanBlock, overrides: Partial<CalendarSyncedRow> = {}): CalendarSyncedRow {
  return {
    planDate,
    blockId: b.id,
    calendarId: 'cal',
    eventId: `ev-${b.id}`,
    contentHash: hashEvent(buildEvent(b, planDate, 'UTC', APP)!),
    ...overrides,
  }
}

const run = (plans: PlanForSync[], rows: CalendarSyncedRow[], calendarId = 'cal') =>
  planCalendarSync({ plans, rows, calendarId, today: TODAY, timeZone: 'UTC', appUrl: APP })

describe('planCalendarSync', () => {
  it('creates an event for a block without one', () => {
    const ops = run([{ planDate: TODAY, blocks: [block('a', '09:00', '10:00')] }], [])
    expect(ops).toHaveLength(1)
    expect(ops[0]).toMatchObject({ kind: 'create', planDate: TODAY, blockId: 'a' })
  })

  it('leaves an unchanged block alone and updates a changed one', () => {
    const a = block('a', '09:00', '10:00')
    const b = block('b', '11:00', '12:00')
    const ops = run(
      [{ planDate: TODAY, blocks: [a, { ...b, title: 'Renamed' }] }],
      [rowFor(TODAY, a), rowFor(TODAY, b)]
    )
    expect(ops).toEqual([expect.objectContaining({ kind: 'update', blockId: 'b', eventId: 'ev-b' })])
  })

  it('deletes the event of a removed block, or of a whole removed plan, last', () => {
    const a = block('a', '09:00', '10:00')
    const gone = block('gone', '08:00', '08:30')
    const tomorrow = block('t', '09:00', '10:00')
    const ops = run(
      [{ planDate: TODAY, blocks: [a] }],
      [rowFor(TODAY, gone), rowFor('2026-12-12', tomorrow)]
    )
    expect(ops.map((op) => [op.kind, op.blockId])).toEqual([
      ['create', 'a'],
      ['delete', 'gone'],
      ['delete', 't'],
    ])
  })

  it('moves an event that is still in a previously chosen calendar', () => {
    const a = block('a', '09:00', '10:00')
    const ops = run([{ planDate: TODAY, blocks: [a] }], [rowFor(TODAY, a, { calendarId: 'old' })], 'new')
    expect(ops).toEqual([expect.objectContaining({ kind: 'move', fromCalendarId: 'old', eventId: 'ev-a' })])
  })

  it('ignores plans and rows dated before today', () => {
    const old = block('old', '09:00', '10:00')
    expect(run([{ planDate: '2026-12-10', blocks: [old] }], [rowFor('2026-12-09', old)])).toEqual([])
  })

  it('goes by date, then by start time', () => {
    const ops = run(
      [
        { planDate: '2026-12-12', blocks: [block('x', '08:00', '09:00')] },
        { planDate: TODAY, blocks: [block('late', '15:00', '16:00'), block('early', '07:00', '08:00')] },
      ],
      []
    )
    expect(ops.map((op) => op.blockId)).toEqual(['early', 'late', 'x'])
  })

  it('keeps the first of two blocks with the same id and skips invalid ones', () => {
    const ops = run(
      [{ planDate: TODAY, blocks: [block('dup', '09:00', '10:00'), block('dup', '11:00', '12:00'), block('bad', 'x', '10:00')] }],
      []
    )
    expect(ops).toHaveLength(1)
    expect(ops[0]).toMatchObject({ blockId: 'dup' })
    expect(ops[0].kind === 'create' && ops[0].event.start.dateTime).toBe(`${TODAY}T09:00:00`)
  })

  it('deletes the event of a block that became invalid', () => {
    const a = block('a', '09:00', '10:00')
    const ops = run([{ planDate: TODAY, blocks: [{ ...a, end_time: '' }] }], [rowFor(TODAY, a)])
    expect(ops).toEqual([expect.objectContaining({ kind: 'delete', blockId: 'a' })])
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/lib/integrations/google-calendar/events.test.ts src/lib/integrations/google-calendar/plan.test.ts`
Expected: FAIL, because `./events` and `./plan` do not exist.

- [ ] **Step 3: Write `events.ts`**

```ts
import { createHash } from 'node:crypto'
import { addDays } from '@/lib/dates'
import type { DayPlanBlock, DayPlanOutcomeRole, DayPlanSourceType } from '@/lib/types'

export interface EventTime {
  dateTime: string
  timeZone: string
}

/** What LifeQuest sends for one plan block; the same body is used to create and to update. */
export interface CalendarEventBody {
  summary: string
  description: string
  start: EventTime
  end: EventTime
  reminders: { useDefault: true }
  extendedProperties: { private: { lifequestBlockId: string; lifequestPlanDate: string } }
  /** Restores an event that was deleted in Google but still exists as cancelled. */
  status: 'confirmed'
}

const PRIORITY: Record<DayPlanOutcomeRole, string> = { must_win: 'Main focus', progress: 'Second task', health: 'Recharge' }
const SOURCE: Partial<Record<DayPlanSourceType, string>> = {
  task: 'Task',
  habit: 'Habit',
  journal: 'Reflection',
  workout: 'Training',
}

/** The first line of the event's description. */
export function blockKind(block: DayPlanBlock): string {
  if (block.outcome_role && PRIORITY[block.outcome_role]) return PRIORITY[block.outcome_role]
  if (block.source_type && SOURCE[block.source_type]) return SOURCE[block.source_type] as string
  return 'Plan block'
}

/** Minutes of a valid "HH:mm"; "24:00" only where `allowMidnight`. */
function clock(value: unknown, allowMidnight: boolean): number | null {
  if (typeof value !== 'string' || !/^\d{2}:\d{2}$/.test(value)) return null
  const [hours, minutes] = value.split(':').map(Number)
  if (allowMidnight && hours === 24 && minutes === 0) return 24 * 60
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

const pad = (n: number) => String(n).padStart(2, '0')
const hhmm = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`

/** The event for one block, or null when its times cannot be read. */
export function buildEvent(block: DayPlanBlock, planDate: string, timeZone: string, appUrl: string): CalendarEventBody | null {
  const start = clock(block.start_time, false)
  const end = clock(block.end_time, true)
  if (start === null || end === null) return null
  // "24:00", or an end not after the start, is the next day.
  const nextDay = end === 24 * 60 || end <= start
  const endDate = nextDay ? addDays(planDate, 1) : planDate
  const endClock = end === 24 * 60 ? '00:00' : hhmm(end)
  return {
    summary: block.title?.trim() || 'Untitled block',
    description: `${blockKind(block)}\n\nPlanned in LifeQuest: ${appUrl}/plan`,
    start: { dateTime: `${planDate}T${hhmm(start)}:00`, timeZone },
    end: { dateTime: `${endDate}T${endClock}:00`, timeZone },
    reminders: { useDefault: true },
    extendedProperties: { private: { lifequestBlockId: block.id, lifequestPlanDate: planDate } },
    status: 'confirmed',
  }
}

/** SHA-256 over what the event shows; a different hash means the event needs an update. */
export function hashEvent(event: CalendarEventBody): string {
  return createHash('sha256')
    .update(JSON.stringify([event.summary, event.description, event.start, event.end]))
    .digest('hex')
}
```

- [ ] **Step 4: Write `plan.ts`**

```ts
import type { DayPlanBlock } from '@/lib/types'
import { buildEvent, hashEvent, type CalendarEventBody } from './events'
import type { CalendarSyncedRow, PlanForSync } from './types'

export type CalendarOperation =
  | { kind: 'create'; planDate: string; blockId: string; event: CalendarEventBody; hash: string }
  | { kind: 'update'; planDate: string; blockId: string; eventId: string; event: CalendarEventBody; hash: string }
  | {
      kind: 'move'
      planDate: string
      blockId: string
      fromCalendarId: string
      eventId: string
      event: CalendarEventBody
      hash: string
    }
  | { kind: 'delete'; planDate: string; blockId: string; calendarId: string; eventId: string }

interface PlanInput {
  plans: PlanForSync[]
  rows: CalendarSyncedRow[]
  calendarId: string
  /** YYYY-MM-DD in the profile timezone; earlier plans and rows are not touched. */
  today: string
  timeZone: string
  appUrl: string
}

const keyOf = (planDate: string, blockId: string) => `${planDate}|${blockId}`

/**
 * What to change in Google so the calendar matches the plans: creates,
 * updates and moves by date and start time, deletes last. Pure.
 */
export function planCalendarSync({ plans, rows, calendarId, today, timeZone, appUrl }: PlanInput): CalendarOperation[] {
  const byKey = new Map(rows.map((row) => [keyOf(row.planDate, row.blockId), row]))
  const wanted = new Set<string>()
  const writes: CalendarOperation[] = []

  const upcoming = plans.filter((plan) => plan.planDate >= today).sort((a, b) => a.planDate.localeCompare(b.planDate))
  for (const plan of upcoming) {
    const blocks = (Array.isArray(plan.blocks) ? plan.blocks : [])
      .filter((block): block is DayPlanBlock => Boolean(block) && typeof block.id === 'string' && block.id.length > 0)
      .slice()
      .sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)))

    for (const block of blocks) {
      const key = keyOf(plan.planDate, block.id)
      if (wanted.has(key)) continue // a second block with the same id
      const event = buildEvent(block, plan.planDate, timeZone, appUrl)
      if (!event) continue
      wanted.add(key)
      const hash = hashEvent(event)
      const row = byKey.get(key)
      const base = { planDate: plan.planDate, blockId: block.id }
      if (!row) {
        writes.push({ kind: 'create', ...base, event, hash })
      } else if (row.calendarId !== calendarId) {
        writes.push({ kind: 'move', ...base, fromCalendarId: row.calendarId, eventId: row.eventId, event, hash })
      } else if (row.contentHash !== hash) {
        writes.push({ kind: 'update', ...base, eventId: row.eventId, event, hash })
      }
    }
  }

  const deletes: CalendarOperation[] = rows
    .filter((row) => row.planDate >= today && !wanted.has(keyOf(row.planDate, row.blockId)))
    .sort((a, b) => a.planDate.localeCompare(b.planDate) || a.blockId.localeCompare(b.blockId))
    .map((row) => ({ kind: 'delete', planDate: row.planDate, blockId: row.blockId, calendarId: row.calendarId, eventId: row.eventId }))

  return [...writes, ...deletes]
}
```

Note on the sort: blocks are sorted before the duplicate check, so "the first of two blocks with the same id" is the earlier-starting one. `Array.prototype.sort` is stable, so equal start times keep their stored order.

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/lib/integrations/google-calendar/events.test.ts src/lib/integrations/google-calendar/plan.test.ts`
Expected: PASS (6 + 8 tests).

- [ ] **Step 6: Commit**

```bash
git add src/lib/integrations/google-calendar/events.ts src/lib/integrations/google-calendar/events.test.ts src/lib/integrations/google-calendar/plan.ts src/lib/integrations/google-calendar/plan.test.ts
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(google-calendar): plan blocks as event bodies and the reconcile planner

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Store, plan reading and the sync run

**Files:**
- Create: `src/lib/integrations/google-calendar/store.ts`, `src/lib/integrations/google-calendar/store.test.ts`
- Create: `src/lib/integrations/google-calendar/plans.ts`, `src/lib/integrations/google-calendar/plans.test.ts`
- Create: `src/lib/integrations/google-calendar/sync.ts`, `src/lib/integrations/google-calendar/sync.test.ts`

**Interfaces:**
- Consumes:
  - `createConnectionStore`, `checkDbError`, `ConnectionRow` and `ConnectionStore` (Task 1)
  - `CalendarSettings`, `EMPTY_CALENDAR_SETTINGS`, `CalendarSyncedRow`, `PlanForSync` and `ConnectionStatus` (Task 2)
  - `GoogleOAuthError` (Task 3)
  - `GoogleApiError`, `GoogleTimeoutError` and `CalendarClient` (Task 4)
  - `planCalendarSync` (Task 5)
- Produces:
  - `type CalendarConnectionRow = ConnectionRow<CalendarSettings>`
  - `interface CalendarStore extends ConnectionStore<CalendarSettings>`, adding:
    - `listSynced(userId): Promise<CalendarSyncedRow[]>`
    - `countSynced(userId): Promise<number>`
    - `upsertSynced(userId, row): Promise<void>`
    - `deleteSynced(userId, planDate, blockId): Promise<void>`
    - `pruneSynced(userId, today): Promise<void>`
    - `deleteConnection(userId)`, which also deletes the sync rows
  - `createCalendarStore(db): CalendarStore`, `SYNCED_PAGE_SIZE = 1000`
  - `loadUpcomingPlans(supabase, userId, today): Promise<PlanForSync[]>`, `PLANS_PAGE_SIZE = 1000`
  - `validTimeZone(value: unknown): string`, `loadProfileTimeZone(supabase, userId): Promise<string>`
  - Constants `MAX_WRITES_PER_RUN = 50`, `LOCK_SECONDS = 120`, `MAX_RUN_MS = 40_000`, `ACCESS_EXPIRED`, `NO_CALENDAR`
  - `CalendarSyncResult { created; updated; deleted; remaining; error }`
  - `describeCalendarError(error): string`, `accessLost(error): boolean`
  - `runCalendarSync(deps): Promise<CalendarSyncResult>`, where `deps` is `{ userId, connection, store, getAccessToken: () => Promise<string>, createClient: (accessToken) => Pick<CalendarClient, 'insertEvent' | 'patchEvent' | 'deleteEvent'>, loadPlans: () => Promise<{ timeZone: string; today: string; plans: PlanForSync[] }>, appUrl: string, now?: () => number }`

- [ ] **Step 1: Write the failing store and plan-reading tests**

`src/lib/integrations/google-calendar/store.test.ts`:

```ts
// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { SYNCED_PAGE_SIZE, createCalendarStore } from './store'

type Page = { data?: unknown[]; error?: { message: string } }

function fakeDb(pages: Page[] = []) {
  const queries: { table: string; calls: [string, ...unknown[]][] }[] = []
  const db = {
    from: (table: string) => {
      const query = { table, calls: [] as [string, ...unknown[]][] }
      queries.push(query)
      const builder: Record<string, unknown> = {}
      for (const method of ['select', 'eq', 'lt', 'order', 'update', 'upsert', 'delete']) {
        builder[method] = (...args: unknown[]) => {
          query.calls.push([method, ...args])
          return builder
        }
      }
      builder.range = (...args: unknown[]) => {
        query.calls.push(['range', ...args])
        const page = pages.shift() ?? { data: [] }
        return Promise.resolve({ data: page.data ?? null, error: page.error ?? null })
      }
      builder.then = (resolve: (value: unknown) => unknown) => resolve({ data: null, error: null, count: 4 })
      return builder
    },
  }
  return { db: db as unknown as SupabaseClient, queries }
}

const row = (n: number) => ({
  plan_date: '2026-12-11',
  block_id: `b${String(n).padStart(5, '0')}`,
  calendar_id: 'cal',
  event_id: `ev${n}`,
  content_hash: `h${n}`,
})

describe('createCalendarStore', () => {
  it('lists the sync rows page after page, ordered, until a short page', async () => {
    const full = Array.from({ length: SYNCED_PAGE_SIZE }, (_, n) => row(n))
    const { db, queries } = fakeDb([{ data: full }, { data: [row(SYNCED_PAGE_SIZE)] }])
    const rows = await createCalendarStore(db).listSynced('u1')
    expect(rows).toHaveLength(SYNCED_PAGE_SIZE + 1)
    expect(rows[0]).toEqual({ planDate: '2026-12-11', blockId: 'b00000', calendarId: 'cal', eventId: 'ev0', contentHash: 'h0' })
    expect(queries[0].table).toBe('calendar_synced_blocks')
    expect(queries[0].calls.filter(([method]) => method === 'order')).toEqual([
      ['order', 'plan_date', { ascending: true }],
      ['order', 'block_id', { ascending: true }],
    ])
  })

  it('throws when a later page fails', async () => {
    const full = Array.from({ length: SYNCED_PAGE_SIZE }, (_, n) => row(n))
    const { db } = fakeDb([{ data: full }, { error: { message: 'timeout' } }])
    await expect(createCalendarStore(db).listSynced('u1')).rejects.toThrow('timeout')
  })

  it('upserts a row on its key and prunes rows before today', async () => {
    const { db, queries } = fakeDb()
    const store = createCalendarStore(db)
    await store.upsertSynced('u1', { planDate: '2026-12-11', blockId: 'b1', calendarId: 'cal', eventId: 'ev1', contentHash: 'h' })
    await store.pruneSynced('u1', '2026-12-11')
    const [, values, options] = queries[0].calls.find(([method]) => method === 'upsert') as [string, Record<string, unknown>, unknown]
    expect(values).toMatchObject({ user_id: 'u1', plan_date: '2026-12-11', block_id: 'b1', calendar_id: 'cal', event_id: 'ev1', content_hash: 'h' })
    expect(options).toEqual({ onConflict: 'user_id,plan_date,block_id' })
    expect(queries[1].calls).toContainEqual(['lt', 'plan_date', '2026-12-11'])
  })

  it('deletes the sync rows before the connection', async () => {
    const { db, queries } = fakeDb()
    await createCalendarStore(db).deleteConnection('u1')
    expect(queries.map((query) => query.table)).toEqual(['calendar_synced_blocks', 'integration_connections'])
  })
})
```

`src/lib/integrations/google-calendar/plans.test.ts`:

```ts
// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { PLANS_PAGE_SIZE, loadProfileTimeZone, loadUpcomingPlans, validTimeZone } from './plans'

function client(pages: { data?: unknown; error?: { message: string } }[]) {
  const calls: unknown[][] = []
  const builder: Record<string, unknown> = {}
  for (const method of ['from', 'select', 'eq', 'gte', 'order']) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args])
      return builder
    }
  }
  builder.range = (...args: unknown[]) => {
    calls.push(['range', ...args])
    const page = pages.shift() ?? { data: [] }
    return Promise.resolve({ data: page.data ?? null, error: page.error ?? null })
  }
  builder.maybeSingle = async () => {
    const page = pages.shift() ?? { data: null }
    return { data: page.data ?? null, error: page.error ?? null }
  }
  return { supabase: builder as unknown as SupabaseClient, calls }
}

describe('loadUpcomingPlans', () => {
  it('reads plans from today on, in pages, ordered by date', async () => {
    const full = Array.from({ length: PLANS_PAGE_SIZE }, () => ({ plan_date: '2026-12-11', blocks: [] }))
    const { supabase, calls } = client([{ data: full }, { data: [{ plan_date: '2026-12-31', blocks: null }] }])
    const plans = await loadUpcomingPlans(supabase, 'u1', '2026-12-11')
    expect(plans).toHaveLength(PLANS_PAGE_SIZE + 1)
    expect(plans[PLANS_PAGE_SIZE]).toEqual({ planDate: '2026-12-31', blocks: [] })
    expect(calls).toContainEqual(['gte', 'plan_date', '2026-12-11'])
    expect(calls).toContainEqual(['order', 'plan_date', { ascending: true }])
  })

  it('throws on a failed page', async () => {
    const { supabase } = client([{ error: { message: 'denied' } }])
    await expect(loadUpcomingPlans(supabase, 'u1', '2026-12-11')).rejects.toThrow('Could not read your plans: denied')
  })
})

describe('profile timezone', () => {
  it('falls back to UTC for an empty or unknown zone', () => {
    expect(validTimeZone('Europe/Berlin')).toBe('Europe/Berlin')
    expect(validTimeZone(null)).toBe('UTC')
    expect(validTimeZone('Mars/Olympus')).toBe('UTC')
  })

  it('reads it from the profile and throws when the read fails', async () => {
    expect(await loadProfileTimeZone(client([{ data: { timezone: 'Asia/Tokyo' } }]).supabase, 'u1')).toBe('Asia/Tokyo')
    await expect(loadProfileTimeZone(client([{ error: { message: 'x' } }]).supabase, 'u1')).rejects.toThrow('Could not read your profile: x')
  })
})
```

`day_plans` has one row per user and date (`upsertDayPlan` writes with `onConflict: "user_id,plan_date"`, `src/lib/day-plans.ts:53`), so paging by `plan_date` alone is a stable order.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/lib/integrations/google-calendar/store.test.ts src/lib/integrations/google-calendar/plans.test.ts`
Expected: FAIL, because the modules do not exist.

- [ ] **Step 3: Write `store.ts` and `plans.ts`**

`src/lib/integrations/google-calendar/store.ts`:

```ts
import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { checkDbError, createConnectionStore, type ConnectionRow, type ConnectionStore } from '../connection-store'
import { EMPTY_CALENDAR_SETTINGS, type CalendarSettings, type CalendarSyncedRow } from './types'

/** Rows per read; PostgREST caps a response at its `max-rows` (1000 by default). */
export const SYNCED_PAGE_SIZE = 1000

export type CalendarConnectionRow = ConnectionRow<CalendarSettings>

export interface CalendarStore extends ConnectionStore<CalendarSettings> {
  /** Every sync row, read in pages until a short page; throws when any page fails. */
  listSynced(userId: string): Promise<CalendarSyncedRow[]>
  countSynced(userId: string): Promise<number>
  upsertSynced(userId: string, row: CalendarSyncedRow): Promise<void>
  deleteSynced(userId: string, planDate: string, blockId: string): Promise<void>
  /** Rows of past days; their events stay in Google. */
  pruneSynced(userId: string, today: string): Promise<void>
}

function settingsOf(raw: unknown): CalendarSettings {
  const value = (raw ?? null) as Partial<CalendarSettings> | null
  return {
    calendarId: value?.calendarId ?? EMPTY_CALENDAR_SETTINGS.calendarId,
    calendarTitle: value?.calendarTitle ?? EMPTY_CALENDAR_SETTINGS.calendarTitle,
  }
}

export function createCalendarStore(db: SupabaseClient): CalendarStore {
  const base = createConnectionStore(db, 'google_calendar', settingsOf)
  const synced = () => db.from('calendar_synced_blocks')

  return {
    ...base,

    async deleteConnection(userId) {
      const { error } = await synced().delete().eq('user_id', userId)
      checkDbError(error)
      await base.deleteConnection(userId)
    },

    async listSynced(userId) {
      type Row = { plan_date: string; block_id: string; calendar_id: string; event_id: string; content_hash: string }
      const rows: CalendarSyncedRow[] = []
      // A missing page would look like blocks never sent and create duplicate events.
      for (let from = 0; ; from += SYNCED_PAGE_SIZE) {
        const { data, error } = await synced()
          .select('plan_date, block_id, calendar_id, event_id, content_hash')
          .eq('user_id', userId)
          .order('plan_date', { ascending: true })
          .order('block_id', { ascending: true })
          .range(from, from + SYNCED_PAGE_SIZE - 1)
        checkDbError(error)
        const page = (data ?? []) as Row[]
        rows.push(
          ...page.map((row) => ({
            planDate: row.plan_date,
            blockId: row.block_id,
            calendarId: row.calendar_id,
            eventId: row.event_id,
            contentHash: row.content_hash,
          }))
        )
        if (page.length < SYNCED_PAGE_SIZE) break
      }
      return rows
    },

    async countSynced(userId) {
      const { count, error } = await synced().select('block_id', { count: 'exact', head: true }).eq('user_id', userId)
      checkDbError(error)
      return count ?? 0
    },

    async upsertSynced(userId, row) {
      const { error } = await synced().upsert(
        {
          user_id: userId,
          plan_date: row.planDate,
          block_id: row.blockId,
          calendar_id: row.calendarId,
          event_id: row.eventId,
          content_hash: row.contentHash,
          synced_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,plan_date,block_id' }
      )
      checkDbError(error)
    },

    async deleteSynced(userId, planDate, blockId) {
      const { error } = await synced().delete().eq('user_id', userId).eq('plan_date', planDate).eq('block_id', blockId)
      checkDbError(error)
    },

    async pruneSynced(userId, today) {
      const { error } = await synced().delete().eq('user_id', userId).lt('plan_date', today)
      checkDbError(error)
    },
  }
}
```

`src/lib/integrations/google-calendar/plans.ts`:

```ts
import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { DayPlanBlock } from '@/lib/types'
import type { PlanForSync } from './types'

/** Rows per read; PostgREST caps a response at its `max-rows` (1000 by default). */
export const PLANS_PAGE_SIZE = 1000

/** The user's plans dated `today` or later. Throws on any failed read: missing plans would delete their events. */
export async function loadUpcomingPlans(supabase: SupabaseClient, userId: string, today: string): Promise<PlanForSync[]> {
  const plans: PlanForSync[] = []
  for (let from = 0; ; from += PLANS_PAGE_SIZE) {
    const { data, error } = await supabase
      .from('day_plans')
      .select('plan_date, blocks')
      .eq('user_id', userId)
      .gte('plan_date', today)
      .order('plan_date', { ascending: true })
      .range(from, from + PLANS_PAGE_SIZE - 1)
    if (error) throw new Error(`Could not read your plans: ${error.message}`)
    const page = (data ?? []) as { plan_date: string; blocks: unknown }[]
    plans.push(
      ...page.map((row) => ({ planDate: row.plan_date, blocks: (Array.isArray(row.blocks) ? row.blocks : []) as DayPlanBlock[] }))
    )
    if (page.length < PLANS_PAGE_SIZE) break
  }
  return plans
}

/** An IANA time zone the runtime knows, else UTC. */
export function validTimeZone(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return 'UTC'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return value
  } catch {
    return 'UTC'
  }
}

export async function loadProfileTimeZone(supabase: SupabaseClient, userId: string): Promise<string> {
  const { data, error } = await supabase.from('profiles').select('timezone').eq('id', userId).maybeSingle()
  if (error) throw new Error(`Could not read your profile: ${error.message}`)
  return validTimeZone((data as { timezone?: unknown } | null)?.timezone)
}
```

- [ ] **Step 4: Run them**

Run: `npx vitest run src/lib/integrations/google-calendar/store.test.ts src/lib/integrations/google-calendar/plans.test.ts`
Expected: PASS (4 + 4 tests).

- [ ] **Step 5: Write the failing sync tests** `src/lib/integrations/google-calendar/sync.test.ts`

```ts
// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import type { DayPlanBlock } from '@/lib/types'
import { GoogleApiError, GoogleTimeoutError } from './client'
import { buildEvent, hashEvent } from './events'
import { GoogleOAuthError } from './oauth'
import type { CalendarConnectionRow, CalendarStore } from './store'
import { ACCESS_EXPIRED, MAX_RUN_MS, MAX_WRITES_PER_RUN, runCalendarSync } from './sync'
import type { CalendarSyncedRow, PlanForSync } from './types'

const TODAY = '2026-12-11'
const APP = 'https://uselifequest.com'

const connection: CalendarConnectionRow = {
  id: 'c1',
  userId: 'u1',
  secretCiphertext: 'v1:x',
  settings: { calendarId: 'cal', calendarTitle: 'Work' },
  status: 'connected',
  lastSyncedAt: null,
  lastError: null,
}

function block(id: string, start = '09:00', end = '10:00'): DayPlanBlock {
  return { id, start_time: start, end_time: end, title: id, category: 'other' }
}

function fakeStore(initial: CalendarSyncedRow[] = [], lock: string | null = 'token-1') {
  const rows = [...initial]
  const finished: { error: string | null; status?: string }[] = []
  const store = {
    acquireLock: vi.fn(async () => lock),
    finishRun: vi.fn(async (_id: string, _token: string, outcome: { error: string | null; status?: string }) => {
      finished.push(outcome)
    }),
    listSynced: vi.fn(async () => [...rows]),
    upsertSynced: vi.fn(async (_u: string, row: CalendarSyncedRow) => {
      const at = rows.findIndex((r) => r.planDate === row.planDate && r.blockId === row.blockId)
      if (at >= 0) rows[at] = row
      else rows.push(row)
    }),
    deleteSynced: vi.fn(async (_u: string, planDate: string, blockId: string) => {
      const at = rows.findIndex((r) => r.planDate === planDate && r.blockId === blockId)
      if (at >= 0) rows.splice(at, 1)
    }),
    pruneSynced: vi.fn(async (_u: string, today: string) => {
      for (let i = rows.length - 1; i >= 0; i--) if (rows[i].planDate < today) rows.splice(i, 1)
    }),
  }
  return { store: store as unknown as CalendarStore, raw: store, rows, finished }
}

function fakeClient() {
  let n = 0
  return {
    insertEvent: vi.fn(async () => ({ id: `new-${++n}` })),
    patchEvent: vi.fn(async () => {}),
    deleteEvent: vi.fn(async () => {}),
  }
}

function run(
  store: CalendarStore,
  client: ReturnType<typeof fakeClient>,
  plans: PlanForSync[],
  overrides: Partial<Parameters<typeof runCalendarSync>[0]> = {}
) {
  return runCalendarSync({
    userId: 'u1',
    connection,
    store,
    getAccessToken: async () => 'access',
    createClient: () => client,
    loadPlans: async () => ({ timeZone: 'UTC', today: TODAY, plans }),
    appUrl: APP,
    ...overrides,
  })
}

const synced = (planDate: string, b: DayPlanBlock, overrides: Partial<CalendarSyncedRow> = {}): CalendarSyncedRow => ({
  planDate,
  blockId: b.id,
  calendarId: 'cal',
  eventId: `ev-${b.id}`,
  contentHash: hashEvent(buildEvent(b, planDate, 'UTC', APP)!),
  ...overrides,
})

describe('runCalendarSync', () => {
  it('creates events and records them', async () => {
    const { store, rows, finished } = fakeStore()
    const client = fakeClient()
    const result = await run(store, client, [{ planDate: TODAY, blocks: [block('a'), block('b', '11:00', '12:00')] }])
    expect(result).toEqual({ created: 2, updated: 0, deleted: 0, remaining: 0, error: null })
    expect(client.insertEvent).toHaveBeenCalledWith('cal', expect.objectContaining({ summary: 'a' }))
    expect(rows.map((r) => [r.blockId, r.eventId, r.calendarId])).toEqual([
      ['a', 'new-1', 'cal'],
      ['b', 'new-2', 'cal'],
    ])
    expect(finished).toEqual([{ error: null, status: undefined }])
  })

  it('answers -1 and touches nothing when another run holds the lock', async () => {
    const { store, raw } = fakeStore([], null)
    const client = fakeClient()
    expect(await run(store, client, [{ planDate: TODAY, blocks: [block('a')] }])).toMatchObject({ remaining: -1 })
    expect(client.insertEvent).not.toHaveBeenCalled()
    expect(raw.finishRun).not.toHaveBeenCalled()
  })

  it('applies at most 50 writes and counts the rest', async () => {
    const blocks = Array.from({ length: MAX_WRITES_PER_RUN + 3 }, (_, n) => block(`b${String(n).padStart(3, '0')}`))
    const { store } = fakeStore()
    const result = await run(store, fakeClient(), [{ planDate: TODAY, blocks }])
    expect(result).toMatchObject({ created: MAX_WRITES_PER_RUN, remaining: 3 })
  })

  it('stops starting writes after the time budget', async () => {
    let clock = 0
    const { store } = fakeStore()
    const client = fakeClient()
    client.insertEvent.mockImplementation(async () => {
      clock += MAX_RUN_MS
      return { id: 'x' }
    })
    const result = await run(store, client, [{ planDate: TODAY, blocks: [block('a'), block('b'), block('c')] }], { now: () => clock })
    expect(result).toMatchObject({ created: 1, remaining: 2 })
  })

  it('updates a changed block and recreates an event deleted in Google', async () => {
    const a = block('a')
    const b = block('b', '11:00', '12:00')
    const { store, rows } = fakeStore([synced(TODAY, a, { contentHash: 'old' }), synced(TODAY, b, { contentHash: 'old' })])
    const client = fakeClient()
    client.patchEvent.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new GoogleApiError(404, 'notFound', 'Not Found'))
    const result = await run(store, client, [{ planDate: TODAY, blocks: [a, b] }])
    expect(result).toMatchObject({ created: 0, updated: 2, error: null })
    expect(client.patchEvent).toHaveBeenCalledWith('cal', 'ev-a', expect.objectContaining({ status: 'confirmed' }))
    expect(rows.find((r) => r.blockId === 'b')?.eventId).toBe('new-1')
  })

  it('deletes events of removed blocks, also when Google already deleted them', async () => {
    const gone = block('gone')
    const other = block('other')
    const { store, rows } = fakeStore([synced(TODAY, gone), synced(TODAY, other)])
    const client = fakeClient()
    client.deleteEvent.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new GoogleApiError(410, 'deleted', 'Resource has been deleted'))
    const result = await run(store, client, [{ planDate: TODAY, blocks: [] }])
    expect(result).toMatchObject({ deleted: 2, error: null })
    expect(rows).toEqual([])
  })

  it('moves events to the chosen calendar, even when the old one refuses the delete', async () => {
    const a = block('a')
    const { store, rows } = fakeStore([synced(TODAY, a, { calendarId: 'old' })])
    const client = fakeClient()
    client.deleteEvent.mockRejectedValueOnce(new GoogleApiError(403, 'forbidden', 'Forbidden'))
    const result = await run(store, client, [{ planDate: TODAY, blocks: [a] }])
    expect(result).toMatchObject({ updated: 1, error: null })
    expect(client.deleteEvent).toHaveBeenCalledWith('old', 'ev-a')
    expect(rows).toEqual([expect.objectContaining({ blockId: 'a', calendarId: 'cal', eventId: 'new-1' })])
  })

  it('prunes rows of past days without touching their events', async () => {
    const old = block('old')
    const { store, rows } = fakeStore([synced('2026-12-01', old)])
    const client = fakeClient()
    await run(store, client, [])
    expect(rows).toEqual([])
    expect(client.deleteEvent).not.toHaveBeenCalled()
  })

  it('marks the connection broken when the access expired', async () => {
    const { store, finished } = fakeStore()
    const result = await run(store, fakeClient(), [], {
      getAccessToken: async () => {
        throw new GoogleOAuthError('invalid_grant', 'Google refused the request (invalid_grant).')
      },
    })
    expect(result.error).toBe(ACCESS_EXPIRED)
    expect(finished).toEqual([{ error: ACCESS_EXPIRED, status: 'error' }])
  })

  it('treats a 401 from the Calendar API the same way', async () => {
    const { store, finished } = fakeStore()
    const client = fakeClient()
    client.insertEvent.mockRejectedValueOnce(new GoogleApiError(401, 'authError', 'Invalid Credentials'))
    await run(store, client, [{ planDate: TODAY, blocks: [block('a')] }])
    expect(finished).toEqual([{ error: ACCESS_EXPIRED, status: 'error' }])
  })

  it('stops at the first failing write and keeps what was applied', async () => {
    const { store, rows, finished } = fakeStore()
    const client = fakeClient()
    client.insertEvent.mockResolvedValueOnce({ id: 'first' }).mockRejectedValueOnce(new GoogleTimeoutError(15_000))
    const result = await run(store, client, [{ planDate: TODAY, blocks: [block('a'), block('b', '11:00', '12:00')] }])
    expect(result).toMatchObject({ created: 1, error: 'Google Calendar did not answer within 15 seconds. Try again later.' })
    expect(rows).toHaveLength(1)
    expect(finished[0].status).toBeUndefined()
  })

  it('changes nothing when the plans cannot be read', async () => {
    const { store, raw } = fakeStore()
    const client = fakeClient()
    const result = await run(store, client, [], {
      loadPlans: async () => {
        throw new Error('Could not read your plans: denied')
      },
    })
    expect(result.error).toBe('Could not read your plans: denied')
    expect(client.insertEvent).not.toHaveBeenCalled()
    expect(raw.pruneSynced).not.toHaveBeenCalled()
  })

  it('asks for a calendar first', async () => {
    const { store } = fakeStore()
    const result = await run(store, fakeClient(), [], { connection: { ...connection, settings: { calendarId: null, calendarTitle: null } } })
    expect(result.error).toBe('Choose a calendar first.')
  })

  it('returns the result even when recording it fails', async () => {
    const { store, raw } = fakeStore()
    raw.finishRun.mockRejectedValueOnce(new Error('db down'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await run(store, fakeClient(), [])
    expect(result.error).toBeNull()
    expect(spy).toHaveBeenCalledWith('Google Calendar sync: could not record the run', 'db down')
    spy.mockRestore()
  })
})
```

- [ ] **Step 6: Run them to verify they fail**

Run: `npx vitest run src/lib/integrations/google-calendar/sync.test.ts`
Expected: FAIL, because `./sync` does not exist.

- [ ] **Step 7: Write `sync.ts`**

```ts
import 'server-only'

import { GoogleApiError, type CalendarClient } from './client'
import { GoogleOAuthError } from './oauth'
import { planCalendarSync } from './plan'
import type { CalendarConnectionRow, CalendarStore } from './store'
import type { ConnectionStatus, PlanForSync } from './types'

export const MAX_WRITES_PER_RUN = 50
export const LOCK_SECONDS = 120
/** Stop starting new writes after this long, so the run ends well inside the lock. */
export const MAX_RUN_MS = 40_000

export const ACCESS_EXPIRED = 'Google Calendar access expired. Reconnect to continue.'
export const NO_CALENDAR = 'Choose a calendar first.'

export interface CalendarSyncResult {
  created: number
  updated: number
  deleted: number
  /** Planned writes not started (cap or time budget); -1 when another run held the lock. */
  remaining: number
  error: string | null
}

/** Google no longer accepts the stored access: expired (7 days in Testing) or revoked. */
export function accessLost(error: unknown): boolean {
  return (
    (error instanceof GoogleOAuthError && error.code === 'invalid_grant') ||
    (error instanceof GoogleApiError && error.status === 401)
  )
}

/** Plain words for the card; never includes a token. */
export function describeCalendarError(error: unknown): string {
  if (accessLost(error)) return ACCESS_EXPIRED
  if (error instanceof GoogleApiError || error instanceof GoogleOAuthError) return `Google Calendar: ${error.message}`
  return error instanceof Error ? error.message : 'Sending to Google Calendar failed.'
}

function isGone(error: unknown): boolean {
  return error instanceof GoogleApiError && (error.status === 404 || error.status === 410)
}

interface SyncDeps {
  userId: string
  connection: CalendarConnectionRow
  store: CalendarStore
  getAccessToken: () => Promise<string>
  createClient: (accessToken: string) => Pick<CalendarClient, 'insertEvent' | 'patchEvent' | 'deleteEvent'>
  loadPlans: () => Promise<{ timeZone: string; today: string; plans: PlanForSync[] }>
  appUrl: string
  /** Clock in ms; injectable for tests. */
  now?: () => number
}

/** One reconcile run: see docs/features/google-calendar-sync.md#sync. */
export async function runCalendarSync({
  userId,
  connection,
  store,
  getAccessToken,
  createClient,
  loadPlans,
  appUrl,
  now = Date.now,
}: SyncDeps): Promise<CalendarSyncResult> {
  const result: CalendarSyncResult = { created: 0, updated: 0, deleted: 0, remaining: 0, error: null }
  const lockToken = await store.acquireLock(connection.id, LOCK_SECONDS)
  if (!lockToken) return { ...result, remaining: -1 }
  const startedAt = now()

  let status: ConnectionStatus | undefined
  try {
    const { calendarId } = connection.settings
    if (!calendarId) throw new Error(NO_CALENDAR)
    const client = createClient(await getAccessToken())
    const [{ timeZone, today, plans }, rows] = await Promise.all([loadPlans(), store.listSynced(userId)])

    const operations = planCalendarSync({ plans, rows, calendarId, today, timeZone, appUrl })
    const batch = operations.slice(0, MAX_WRITES_PER_RUN)
    result.remaining = operations.length - batch.length

    let started = 0
    for (const operation of batch) {
      if (now() - startedAt >= MAX_RUN_MS) break
      started++
      const { planDate, blockId } = operation

      if (operation.kind === 'delete') {
        try {
          await client.deleteEvent(operation.calendarId, operation.eventId)
        } catch (error) {
          if (!isGone(error)) throw error
        }
        await store.deleteSynced(userId, planDate, blockId)
        result.deleted++
        continue
      }

      if (operation.kind === 'move') {
        try {
          await client.deleteEvent(operation.fromCalendarId, operation.eventId)
        } catch (error) {
          // The old calendar may be gone or no longer writable; the event then stays there.
          if (!isGone(error) && !(error instanceof GoogleApiError && error.status === 403)) throw error
        }
      }

      if (operation.kind === 'update') {
        let gone = false
        try {
          await client.patchEvent(calendarId, operation.eventId, operation.event)
        } catch (error) {
          if (!isGone(error)) throw error
          gone = true // deleted in Google: created again below
        }
        if (!gone) {
          await store.upsertSynced(userId, { planDate, blockId, calendarId, eventId: operation.eventId, contentHash: operation.hash })
          result.updated++
          continue
        }
      }

      const created = await client.insertEvent(calendarId, operation.event)
      await store.upsertSynced(userId, { planDate, blockId, calendarId, eventId: created.id, contentHash: operation.hash })
      if (operation.kind === 'create') result.created++
      else result.updated++
    }
    result.remaining += batch.length - started
    await store.pruneSynced(userId, today)
  } catch (error) {
    result.error = describeCalendarError(error)
    if (accessLost(error)) status = 'error'
  } finally {
    try {
      await store.finishRun(connection.id, lockToken, { error: result.error, status })
    } catch (error) {
      console.error('Google Calendar sync: could not record the run', error instanceof Error ? error.message : 'unknown error')
    }
  }
  return result
}
```

- [ ] **Step 8: Run the tests**

Run: `npx vitest run src/lib/integrations/google-calendar`
Expected: PASS (every file in the folder so far).

- [ ] **Step 9: Commit**

```bash
git add src/lib/integrations/google-calendar
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(google-calendar): sync store, plan reading and the reconcile run

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Route context and the routes

**Files:**
- Create: `src/lib/integrations/google-calendar/route-context.ts`
- Create: `src/app/api/integrations/google-calendar/route.ts`, `connect/route.ts`, `callback/route.ts`, `calendars/route.ts`, `calendar/route.ts`, `sync/route.ts`
- Create: `src/app/api/integrations/google-calendar/routes.test.ts`
- Modify: `docs/backend/api.md` (new section after the Notion one), `docs/routes.md` (API table rows after the Notion rows)

Read `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md` and `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/next-response.md` first: cookies are set on a `NextResponse` (`response.cookies.set`) and read from `request.cookies` of a `NextRequest`.

**Interfaces:**
- Consumes: `authenticatedAdminApi` (`src/lib/admin-api.ts`), `createServiceClient` (`src/lib/supabase/service.ts`), `encryptSecret`/`decryptSecret` (`src/lib/integrations/crypto.ts`), `integrationJson`, `readStoredSecret`, Tasks 2 to 6, `dateInTimezone(date, timezone)` (`src/lib/dates.ts:30`).
- Produces (in `route-context.ts`):
  - `calendarJson = integrationJson`
  - Copy constants `TOKEN_UNREADABLE = "The saved Google access can't be read. Reconnect to continue."`, `NOT_CONNECTED = 'Connect Google Calendar first.'`, `CHOOSE_CALENDAR = 'Choose one of your calendars.'`
  - `type CalendarRouteContext = { user: User; supabase: SupabaseClient; store: CalendarStore; config: OAuthConfig }`
  - `calendarRouteContext(): Promise<({ response: Response } & { [K in keyof CalendarRouteContext]?: never }) | ({ response?: never } & CalendarRouteContext)>`
  - `readCalendarToken(store, connection)` (the `readStoredSecret` result)
  - `calendarFailure(store, userId, error): Promise<Response>` (409 with `ACCESS_EXPIRED` and the connection marked broken when access was lost, else 502)
  - `calendarClientFor(context, connection): Promise<{ client: CalendarClient; response?: never } | { client?: never; response: Response }>`
  - `calendarSummaries(entries: CalendarListEntry[]): CalendarSummary[]` (primary first, then by title)
  - `oauthCookieOptions(maxAge: number)` and `settingsRedirect(base: string, outcome: 'connected' | ConnectReason): NextResponse` (303)

- [ ] **Step 1: Write the failing route tests** `src/app/api/integrations/google-calendar/routes.test.ts`

```ts
// @vitest-environment node
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  service: vi.fn(),
  store: {} as Record<string, ReturnType<typeof vi.fn>>,
  exchangeCode: vi.fn(),
  refreshAccessToken: vi.fn(),
  revokeToken: vi.fn(),
  listCalendars: vi.fn(),
  runCalendarSync: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/admin-api', () => ({ authenticatedAdminApi: mocks.admin }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: mocks.service }))
vi.mock('@/lib/integrations/crypto', () => ({
  encryptSecret: (plain: string) => `enc(${plain})`,
  decryptSecret: (stored: string) => {
    if (!/^enc\(.*\)$/.test(stored)) throw new Error('Unreadable stored secret.')
    return stored.slice(4, -1)
  },
  integrationsConfigured: () => true,
  INTEGRATIONS_NOT_CONFIGURED: 'Integrations are not configured on this server.',
}))
vi.mock('@/lib/integrations/google-calendar/store', () => ({ createCalendarStore: () => mocks.store }))
vi.mock('@/lib/integrations/google-calendar/oauth', async () => {
  const actual = await vi.importActual<typeof import('@/lib/integrations/google-calendar/oauth')>(
    '@/lib/integrations/google-calendar/oauth'
  )
  return { ...actual, exchangeCode: mocks.exchangeCode, refreshAccessToken: mocks.refreshAccessToken, revokeToken: mocks.revokeToken }
})
vi.mock('@/lib/integrations/google-calendar/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/integrations/google-calendar/client')>(
    '@/lib/integrations/google-calendar/client'
  )
  return { ...actual, createCalendarClient: () => ({ listCalendars: mocks.listCalendars }) }
})
vi.mock('@/lib/integrations/google-calendar/sync', async () => {
  const actual = await vi.importActual<typeof import('@/lib/integrations/google-calendar/sync')>(
    '@/lib/integrations/google-calendar/sync'
  )
  return { ...actual, runCalendarSync: mocks.runCalendarSync }
})

import { GoogleApiError } from '@/lib/integrations/google-calendar/client'
import { GoogleOAuthError, OAUTH_COOKIE, encodeOAuthCookie } from '@/lib/integrations/google-calendar/oauth'
import { DELETE, GET } from './route'
import { GET as connect } from './connect/route'
import { GET as callback } from './callback/route'
import { GET as calendars } from './calendars/route'
import { PUT as chooseCalendar } from './calendar/route'
import { POST as sync, maxDuration } from './sync/route'

const APP = 'https://uselifequest.com'
const SETTINGS = `${APP}/settings`
const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
]

function makeStore(connection: unknown = null) {
  return {
    getConnection: vi.fn(async () => connection),
    saveSecret: vi.fn(async () => {}),
    saveSettings: vi.fn(async () => {}),
    deleteConnection: vi.fn(async () => {}),
    markBroken: vi.fn(async () => {}),
    countSynced: vi.fn(async () => 7),
  }
}

const connected = {
  id: 'c1',
  userId: 'u1',
  secretCiphertext: 'enc(refresh-1)',
  settings: { calendarId: 'cal', calendarTitle: 'Work' },
  status: 'connected',
  lastSyncedAt: '2026-12-11T08:00:00Z',
  lastError: null,
}

function callbackRequest(query: string, cookie?: string) {
  return new NextRequest(`${APP}/api/integrations/google-calendar/callback?${query}`, {
    headers: cookie ? { cookie: `${OAUTH_COOKIE}=${cookie}` } : {},
  })
}

const connectRequest = () => new NextRequest(`${APP}/api/integrations/google-calendar/connect`)
const put = (body: unknown) =>
  new Request(`${APP}/api/integrations/google-calendar/calendar`, { method: 'PUT', body: JSON.stringify(body) })

beforeEach(() => {
  vi.stubEnv('GOOGLE_CALENDAR_CLIENT_ID', 'client-id')
  vi.stubEnv('GOOGLE_CALENDAR_CLIENT_SECRET', 'client-secret')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', APP)
  mocks.admin.mockResolvedValue({ user: { id: 'u1' }, supabase: {} })
  mocks.service.mockReturnValue({})
  mocks.store = makeStore()
  mocks.refreshAccessToken.mockResolvedValue('access-1')
  mocks.revokeToken.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe('shared checks', () => {
  it('answers 503 when Google Calendar is not configured', async () => {
    vi.stubEnv('GOOGLE_CALENDAR_CLIENT_SECRET', '')
    const response = await GET()
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'Google Calendar is not configured on this server.' })
  })

  it('passes the admin check response through', async () => {
    mocks.admin.mockResolvedValue({ response: Response.json({ error: 'Trusted admin access required.' }, { status: 403 }) })
    expect((await GET()).status).toBe(403)
    expect((await sync()).status).toBe(403)
  })
})

describe('GET and DELETE /api/integrations/google-calendar', () => {
  it('returns the view and never the token', async () => {
    mocks.store = makeStore(connected)
    const response = await GET()
    const body = await response.json()
    expect(body).toEqual({
      status: 'connected',
      calendarId: 'cal',
      calendarTitle: 'Work',
      lastSyncedAt: '2026-12-11T08:00:00Z',
      lastError: null,
      syncedCount: 7,
    })
    expect(JSON.stringify(body)).not.toContain('refresh-1')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  })

  it('returns status none without a connection', async () => {
    expect(await (await GET()).json()).toMatchObject({ status: 'none', syncedCount: 0 })
  })

  it('revokes the token, best effort, and deletes the connection', async () => {
    mocks.store = makeStore(connected)
    mocks.revokeToken.mockRejectedValueOnce(new GoogleOAuthError('revoke_failed', 'no'))
    const response = await DELETE()
    expect(await response.json()).toEqual({ ok: true })
    expect(mocks.revokeToken).toHaveBeenCalledWith('refresh-1')
    expect(mocks.store.deleteConnection).toHaveBeenCalledWith('u1')
  })
})

describe('GET /connect', () => {
  it('sets the state cookie and redirects to Google', async () => {
    const response = await connect(connectRequest())
    expect(response.status).toBe(303)
    const location = new URL(response.headers.get('location') ?? '')
    expect(`${location.origin}${location.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    const cookie = response.cookies.get(OAUTH_COOKIE)
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/api/integrations/google-calendar', maxAge: 600 })
    const stored = JSON.parse(Buffer.from(cookie?.value ?? '', 'base64url').toString('utf8'))
    expect(location.searchParams.get('state')).toBe(stored.state)
  })

  it('redirects to Settings instead of answering JSON', async () => {
    mocks.admin.mockResolvedValue({ response: Response.json({ error: 'Authentication required.' }, { status: 401 }) })
    expect((await connect(connectRequest())).headers.get('location')).toBe(`${SETTINGS}?google-calendar=error&reason=forbidden`)

    mocks.admin.mockResolvedValue({ user: { id: 'u1' }, supabase: {} })
    vi.stubEnv('GOOGLE_CALENDAR_CLIENT_ID', '')
    const response = await connect(connectRequest())
    expect(response.headers.get('location')).toBe(`${SETTINGS}?google-calendar=error&reason=config`)
    expect(response.cookies.get(OAUTH_COOKIE)).toBeUndefined()
  })
})

describe('GET /callback', () => {
  const cookie = encodeOAuthCookie({ state: 'state-1', verifier: 'verifier-1' })

  it('rejects a missing or different state and clears the cookie', async () => {
    for (const request of [callbackRequest('state=state-1&code=c'), callbackRequest('state=other&code=c', cookie)]) {
      const response = await callback(request)
      expect(response.headers.get('location')).toBe(`${SETTINGS}?google-calendar=error&reason=state`)
      expect(response.cookies.get(OAUTH_COOKIE)).toMatchObject({ value: '', maxAge: 0 })
    }
    expect(mocks.exchangeCode).not.toHaveBeenCalled()
  })

  it('reports access cancelled at Google', async () => {
    const response = await callback(callbackRequest('state=state-1&error=access_denied', cookie))
    expect(response.headers.get('location')).toBe(`${SETTINGS}?google-calendar=error&reason=denied`)
  })

  it('reports a refused code exchange', async () => {
    mocks.exchangeCode.mockRejectedValueOnce(new GoogleOAuthError('invalid_grant', 'Google refused the request (invalid_grant).'))
    const response = await callback(callbackRequest('state=state-1&code=c', cookie))
    expect(response.headers.get('location')).toBe(`${SETTINGS}?google-calendar=error&reason=exchange`)
  })

  it('revokes and stores nothing when a scope was not granted', async () => {
    mocks.exchangeCode.mockResolvedValueOnce({ refreshToken: 'refresh-new', scopes: [CALENDAR_SCOPES[1]] })
    const response = await callback(callbackRequest('state=state-1&code=c', cookie))
    expect(response.headers.get('location')).toBe(`${SETTINGS}?google-calendar=error&reason=scopes`)
    expect(mocks.revokeToken).toHaveBeenCalledWith('refresh-new')
    expect(mocks.store.saveSecret).not.toHaveBeenCalled()
  })

  it('stores the refresh token encrypted, keeps the chosen calendar, and redirects', async () => {
    mocks.store = makeStore(connected)
    mocks.exchangeCode.mockResolvedValueOnce({ refreshToken: 'refresh-new', scopes: CALENDAR_SCOPES })
    const response = await callback(callbackRequest('state=state-1&code=code-1', cookie))
    expect(mocks.exchangeCode).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'client-id' }), 'code-1', 'verifier-1')
    expect(mocks.store.saveSecret).toHaveBeenCalledWith('u1', 'enc(refresh-new)', { calendarId: 'cal', calendarTitle: 'Work' })
    const location = response.headers.get('location') ?? ''
    expect(location).toBe(`${SETTINGS}?google-calendar=connected`)
    expect(location).not.toContain('refresh')
    expect(response.cookies.get(OAUTH_COOKIE)).toMatchObject({ value: '', maxAge: 0 })
  })

  it('reports a failed save as failed', async () => {
    mocks.store.saveSecret.mockRejectedValueOnce(new Error('db down'))
    mocks.exchangeCode.mockResolvedValueOnce({ refreshToken: 'refresh-new', scopes: CALENDAR_SCOPES })
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const response = await callback(callbackRequest('state=state-1&code=c', cookie))
    expect(response.headers.get('location')).toBe(`${SETTINGS}?google-calendar=error&reason=failed`)
    expect(spy).toHaveBeenCalledWith('Google Calendar: could not store the connection', 'db down')
    spy.mockRestore()
  })
})

describe('GET /calendars and PUT /calendar', () => {
  it('answers 409 without a connection', async () => {
    expect((await calendars()).status).toBe(409)
    expect((await chooseCalendar(put({ calendarId: 'cal' }))).status).toBe(409)
  })

  it('lists the writable calendars, primary first', async () => {
    mocks.store = makeStore(connected)
    mocks.listCalendars.mockResolvedValueOnce([
      { id: 'b', summary: 'Team', accessRole: 'writer' },
      { id: 'me@example.com', summary: 'me@example.com', summaryOverride: 'Personal', primary: true, accessRole: 'owner' },
    ])
    expect(await (await calendars()).json()).toEqual({
      calendars: [
        { id: 'me@example.com', title: 'Personal', primary: true },
        { id: 'b', title: 'Team', primary: false },
      ],
    })
    expect(mocks.refreshAccessToken).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'client-id' }), 'refresh-1')
    expect(mocks.listCalendars).toHaveBeenCalledWith('writer')
  })

  it('marks the connection broken when the token cannot be read', async () => {
    mocks.store = makeStore({ ...connected, secretCiphertext: 'garbage' })
    const response = await calendars()
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: "The saved Google access can't be read. Reconnect to continue." })
    expect(mocks.store.markBroken).toHaveBeenCalledWith('u1', "The saved Google access can't be read. Reconnect to continue.")
  })

  it('marks the connection broken when Google no longer accepts it', async () => {
    mocks.store = makeStore(connected)
    mocks.refreshAccessToken.mockRejectedValueOnce(new GoogleOAuthError('invalid_grant', 'Google refused the request (invalid_grant).'))
    const response = await calendars()
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'Google Calendar access expired. Reconnect to continue.' })
    expect(mocks.store.markBroken).toHaveBeenCalledWith('u1', 'Google Calendar access expired. Reconnect to continue.')
  })

  it('answers 502 for another Google failure', async () => {
    mocks.store = makeStore(connected)
    mocks.listCalendars.mockRejectedValueOnce(new GoogleApiError(500, '', 'Backend Error'))
    const response = await calendars()
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: 'Google Calendar: Backend Error' })
  })

  it('saves only a writable calendar', async () => {
    mocks.store = makeStore({ ...connected, status: 'setup', settings: { calendarId: null, calendarTitle: null } })
    mocks.listCalendars.mockResolvedValue([{ id: 'b', summary: 'Team', accessRole: 'writer' }])
    const refused = await chooseCalendar(put({ calendarId: 'someone-else' }))
    expect(refused.status).toBe(400)
    expect(await refused.json()).toEqual({ error: 'Choose one of your calendars.' })
    expect((await chooseCalendar(put({}))).status).toBe(400)

    const saved = await chooseCalendar(put({ calendarId: 'b' }))
    expect(await saved.json()).toEqual({ ok: true, calendarId: 'b', calendarTitle: 'Team' })
    expect(mocks.store.saveSettings).toHaveBeenCalledWith('u1', { calendarId: 'b', calendarTitle: 'Team' }, 'connected')
  })
})

describe('POST /sync', () => {
  it('allows 60 seconds', () => {
    expect(maxDuration).toBe(60)
  })

  it('answers 204 when not connected', async () => {
    mocks.store = makeStore({ ...connected, status: 'setup' })
    expect((await sync()).status).toBe(204)
    expect(mocks.runCalendarSync).not.toHaveBeenCalled()
  })

  it('runs one reconcile with a fresh access token', async () => {
    mocks.store = makeStore(connected)
    const result = { created: 1, updated: 0, deleted: 0, remaining: 0, error: null }
    mocks.runCalendarSync.mockResolvedValueOnce(result)
    const response = await sync()
    expect(await response.json()).toEqual(result)
    const deps = mocks.runCalendarSync.mock.calls[0][0]
    expect(deps).toMatchObject({ userId: 'u1', connection: connected, appUrl: APP })
    expect(await deps.getAccessToken()).toBe('access-1')
    expect(mocks.refreshAccessToken).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'client-id' }), 'refresh-1')
  })

  it('answers 409 when the token cannot be read', async () => {
    mocks.store = makeStore({ ...connected, secretCiphertext: 'garbage' })
    expect((await sync()).status).toBe(409)
    expect(mocks.runCalendarSync).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/app/api/integrations/google-calendar/routes.test.ts`
Expected: FAIL, because the route modules do not exist.

- [ ] **Step 3: Write `route-context.ts`**

```ts
import 'server-only'

import { NextResponse } from 'next/server'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { authenticatedAdminApi } from '@/lib/admin-api'
import { integrationJson } from '@/lib/integrations/http'
import { readStoredSecret } from '@/lib/integrations/secret'
import { createServiceClient } from '@/lib/supabase/service'
import { createCalendarClient, type CalendarClient, type CalendarListEntry } from './client'
import { GOOGLE_CALENDAR_NOT_CONFIGURED, googleCalendarConfigured, oauthConfig, type OAuthConfig } from './config'
import { OAUTH_COOKIE_PATH, refreshAccessToken } from './oauth'
import { createCalendarStore, type CalendarConnectionRow, type CalendarStore } from './store'
import { ACCESS_EXPIRED, accessLost, describeCalendarError } from './sync'
import type { CalendarSummary, ConnectReason } from './types'

export const calendarJson = integrationJson

export const TOKEN_UNREADABLE = "The saved Google access can't be read. Reconnect to continue."
export const NOT_CONNECTED = 'Connect Google Calendar first.'
export const CHOOSE_CALENDAR = 'Choose one of your calendars.'

export type CalendarRouteContext = { user: User; supabase: SupabaseClient; store: CalendarStore; config: OAuthConfig }

/** The trusted admin, their session client, the store and the OAuth client, or the response to send. */
export async function calendarRouteContext(): Promise<
  ({ response: Response } & { [K in keyof CalendarRouteContext]?: never }) | ({ response?: never } & CalendarRouteContext)
> {
  const auth = await authenticatedAdminApi()
  if (auth.response) return { response: auth.response }
  const config = oauthConfig()
  const db = config && googleCalendarConfigured() ? createServiceClient() : null
  if (!config || !db) return { response: calendarJson({ error: GOOGLE_CALENDAR_NOT_CONFIGURED }, 503) }
  return { user: auth.user, supabase: auth.supabase, store: createCalendarStore(db), config }
}

/** See readStoredSecret: decrypt the refresh token, or mark the connection broken and answer 409. */
export function readCalendarToken(store: CalendarStore, connection: CalendarConnectionRow) {
  return readStoredSecret(connection, (userId, message) => store.markBroken(userId, message), TOKEN_UNREADABLE, 'Google Calendar')
}

/** 409 (and the connection marked broken) when Google no longer accepts the access; 502 otherwise. */
export async function calendarFailure(store: CalendarStore, userId: string, error: unknown): Promise<Response> {
  if (accessLost(error)) {
    try {
      await store.markBroken(userId, ACCESS_EXPIRED)
    } catch (markError) {
      console.error('Google Calendar: could not mark the connection broken', markError instanceof Error ? markError.message : 'unknown error')
    }
    return calendarJson({ error: ACCESS_EXPIRED }, 409)
  }
  return calendarJson({ error: describeCalendarError(error) }, 502)
}

/** A Calendar client with a fresh access token, or the response to send. */
export async function calendarClientFor(
  context: CalendarRouteContext,
  connection: CalendarConnectionRow
): Promise<{ client: CalendarClient; response?: never } | { client?: never; response: Response }> {
  const token = await readCalendarToken(context.store, connection)
  if (token.response) return { response: token.response }
  try {
    return { client: createCalendarClient(await refreshAccessToken(context.config, token.secret)) }
  } catch (error) {
    return { response: await calendarFailure(context.store, connection.userId, error) }
  }
}

/** The picker's list: the calendar's own name for the user first, primary first, then by title. */
export function calendarSummaries(entries: CalendarListEntry[]): CalendarSummary[] {
  return entries
    .map((entry) => ({ id: entry.id, title: entry.summaryOverride || entry.summary || entry.id, primary: entry.primary === true }))
    .sort((a, b) => Number(b.primary) - Number(a.primary) || a.title.localeCompare(b.title))
}

/** The state cookie's options; `maxAge: 0` clears it. */
export function oauthCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV !== 'development',
    path: OAUTH_COOKIE_PATH,
    maxAge,
  }
}

/** Back to Settings after connect or callback; the card reads the query. Never carries a token. */
export function settingsRedirect(base: string, outcome: 'connected' | ConnectReason): NextResponse {
  const query = outcome === 'connected' ? 'google-calendar=connected' : `google-calendar=error&reason=${outcome}`
  return NextResponse.redirect(`${base}/settings?${query}`, 303)
}
```

- [ ] **Step 4: Write the routes**

`src/app/api/integrations/google-calendar/route.ts`:

```ts
import { decryptSecret } from '@/lib/integrations/crypto'
import { revokeToken } from '@/lib/integrations/google-calendar/oauth'
import { calendarJson, calendarRouteContext } from '@/lib/integrations/google-calendar/route-context'
import type { CalendarConnectionView } from '@/lib/integrations/google-calendar/types'

/** The admin's Google Calendar connection, never its token. */
export async function GET() {
  const context = await calendarRouteContext()
  if (context.response) return context.response
  const { store, user } = context

  const connection = await store.getConnection(user.id)
  if (!connection) {
    const none: CalendarConnectionView = {
      status: 'none',
      calendarId: null,
      calendarTitle: null,
      lastSyncedAt: null,
      lastError: null,
      syncedCount: 0,
    }
    return calendarJson(none)
  }

  const view: CalendarConnectionView = {
    status: connection.status,
    calendarId: connection.settings.calendarId,
    calendarTitle: connection.settings.calendarTitle,
    lastSyncedAt: connection.lastSyncedAt,
    lastError: connection.lastError,
    syncedCount: await store.countSynced(user.id),
  }
  return calendarJson(view)
}

/** Disconnect: revoke at Google (best effort), then the token and the sync rows go. Events stay in Google. */
export async function DELETE() {
  const context = await calendarRouteContext()
  if (context.response) return context.response
  const { store, user } = context

  const connection = await store.getConnection(user.id)
  if (connection) {
    try {
      await revokeToken(decryptSecret(connection.secretCiphertext))
    } catch {
      // Unreadable or already revoked: deleting the connection is what matters.
    }
  }
  await store.deleteConnection(user.id)
  return calendarJson({ ok: true })
}
```

`src/app/api/integrations/google-calendar/connect/route.ts`:

```ts
import { NextResponse, type NextRequest } from 'next/server'
import { authenticatedAdminApi } from '@/lib/admin-api'
import { googleCalendarConfigured, oauthConfig } from '@/lib/integrations/google-calendar/config'
import { OAUTH_COOKIE, OAUTH_COOKIE_SECONDS, buildAuthUrl, createOAuthState, encodeOAuthCookie } from '@/lib/integrations/google-calendar/oauth'
import { oauthCookieOptions, settingsRedirect } from '@/lib/integrations/google-calendar/route-context'
import { createServiceClient } from '@/lib/supabase/service'

/** Starts the Google sign-in. A full page navigation from the Settings card, so failures redirect back there. */
export async function GET(request: NextRequest) {
  const config = oauthConfig()
  const base = config?.appUrl ?? request.nextUrl.origin

  const auth = await authenticatedAdminApi()
  if (auth.response) return settingsRedirect(base, 'forbidden')
  if (!config || !googleCalendarConfigured() || !createServiceClient()) return settingsRedirect(base, 'config')

  const { state, verifier, challenge } = createOAuthState()
  const response = NextResponse.redirect(buildAuthUrl(config, state, challenge), 303)
  response.cookies.set(OAUTH_COOKIE, encodeOAuthCookie({ state, verifier }), oauthCookieOptions(OAUTH_COOKIE_SECONDS))
  return response
}
```

`src/app/api/integrations/google-calendar/callback/route.ts`:

```ts
import type { NextRequest } from 'next/server'
import { authenticatedAdminApi } from '@/lib/admin-api'
import { encryptSecret } from '@/lib/integrations/crypto'
import { googleCalendarConfigured, oauthConfig, type OAuthConfig } from '@/lib/integrations/google-calendar/config'
import {
  OAUTH_COOKIE,
  decodeOAuthCookie,
  exchangeCode,
  hasCalendarScopes,
  revokeToken,
} from '@/lib/integrations/google-calendar/oauth'
import { oauthCookieOptions, settingsRedirect } from '@/lib/integrations/google-calendar/route-context'
import { createCalendarStore } from '@/lib/integrations/google-calendar/store'
import { EMPTY_CALENDAR_SETTINGS, type ConnectReason } from '@/lib/integrations/google-calendar/types'
import { createServiceClient } from '@/lib/supabase/service'

/** Google sends the admin back here. Always clears the state cookie and redirects to Settings. */
export async function GET(request: NextRequest) {
  const config = oauthConfig()
  const base = config?.appUrl ?? request.nextUrl.origin
  const response = settingsRedirect(base, await connect(request, config))
  response.cookies.set(OAUTH_COOKIE, '', oauthCookieOptions(0))
  return response
}

async function connect(request: NextRequest, config: OAuthConfig | null): Promise<'connected' | ConnectReason> {
  const auth = await authenticatedAdminApi()
  if (auth.response) return 'forbidden'
  const db = config && googleCalendarConfigured() ? createServiceClient() : null
  if (!config || !db) return 'config'

  const params = request.nextUrl.searchParams
  const saved = decodeOAuthCookie(request.cookies.get(OAUTH_COOKIE)?.value)
  const state = params.get('state')
  if (!saved || !state || state !== saved.state) return 'state'
  if (params.get('error')) return 'denied'
  const code = params.get('code')
  if (!code) return 'exchange'

  let refreshToken: string
  try {
    const exchanged = await exchangeCode(config, code, saved.verifier)
    refreshToken = exchanged.refreshToken
    if (!hasCalendarScopes(exchanged.scopes)) {
      await revokeToken(refreshToken).catch(() => {})
      return 'scopes'
    }
  } catch {
    return 'exchange'
  }

  try {
    const store = createCalendarStore(db)
    const existing = await store.getConnection(auth.user.id)
    // A reconnect keeps the chosen calendar and the sync rows, so it continues where it was.
    await store.saveSecret(auth.user.id, encryptSecret(refreshToken), existing?.settings ?? EMPTY_CALENDAR_SETTINGS)
  } catch (error) {
    console.error('Google Calendar: could not store the connection', error instanceof Error ? error.message : 'unknown error')
    return 'failed'
  }
  return 'connected'
}
```

`src/app/api/integrations/google-calendar/calendars/route.ts`:

```ts
import {
  NOT_CONNECTED,
  calendarClientFor,
  calendarFailure,
  calendarJson,
  calendarRouteContext,
  calendarSummaries,
} from '@/lib/integrations/google-calendar/route-context'

/** The calendars the admin can write to, for the picker. */
export async function GET() {
  const context = await calendarRouteContext()
  if (context.response) return context.response
  const connection = await context.store.getConnection(context.user.id)
  if (!connection) return calendarJson({ error: NOT_CONNECTED }, 409)

  const access = await calendarClientFor(context, connection)
  if (access.response) return access.response
  try {
    return calendarJson({ calendars: calendarSummaries(await access.client.listCalendars('writer')) })
  } catch (error) {
    return calendarFailure(context.store, context.user.id, error)
  }
}
```

`src/app/api/integrations/google-calendar/calendar/route.ts`:

```ts
import {
  CHOOSE_CALENDAR,
  NOT_CONNECTED,
  calendarClientFor,
  calendarFailure,
  calendarJson,
  calendarRouteContext,
  calendarSummaries,
} from '@/lib/integrations/google-calendar/route-context'

/** Saves the calendar the plan goes to, after checking the admin can write to it. The connection becomes `connected`. */
export async function PUT(request: Request) {
  const context = await calendarRouteContext()
  if (context.response) return context.response
  const { store, user } = context

  const body = (await request.json().catch(() => null)) as { calendarId?: unknown } | null
  const calendarId = typeof body?.calendarId === 'string' ? body.calendarId.trim() : ''

  const connection = await store.getConnection(user.id)
  if (!connection) return calendarJson({ error: NOT_CONNECTED }, 409)
  if (!calendarId) return calendarJson({ error: CHOOSE_CALENDAR }, 400)

  const access = await calendarClientFor(context, connection)
  if (access.response) return access.response
  let chosen
  try {
    chosen = calendarSummaries(await access.client.listCalendars('writer')).find((calendar) => calendar.id === calendarId)
  } catch (error) {
    return calendarFailure(store, user.id, error)
  }
  if (!chosen) return calendarJson({ error: CHOOSE_CALENDAR }, 400)

  await store.saveSettings(user.id, { calendarId: chosen.id, calendarTitle: chosen.title }, 'connected')
  return calendarJson({ ok: true, calendarId: chosen.id, calendarTitle: chosen.title })
}
```

`src/app/api/integrations/google-calendar/sync/route.ts`:

```ts
import { dateInTimezone } from '@/lib/dates'
import { createCalendarClient } from '@/lib/integrations/google-calendar/client'
import { refreshAccessToken } from '@/lib/integrations/google-calendar/oauth'
import { loadProfileTimeZone, loadUpcomingPlans } from '@/lib/integrations/google-calendar/plans'
import { calendarJson, calendarRouteContext, readCalendarToken } from '@/lib/integrations/google-calendar/route-context'
import { runCalendarSync } from '@/lib/integrations/google-calendar/sync'

/**
 * Seconds the platform lets this function run. A run starts no write after
 * 40 s (MAX_RUN_MS) and each Google request gives up after 15 s, so a write
 * started late can still be cut off; its row is then not saved and the next
 * run repeats it.
 */
export const maxDuration = 60

/** One reconcile run. 204 when there is nothing connected to sync to. */
export async function POST() {
  const context = await calendarRouteContext()
  if (context.response) return context.response
  const { store, user, supabase, config } = context

  const connection = await store.getConnection(user.id)
  if (!connection || connection.status !== 'connected') return new Response(null, { status: 204 })

  const token = await readCalendarToken(store, connection)
  if (token.response) return token.response

  const result = await runCalendarSync({
    userId: user.id,
    connection,
    store,
    getAccessToken: () => refreshAccessToken(config, token.secret),
    createClient: (accessToken) => createCalendarClient(accessToken),
    loadPlans: async () => {
      const timeZone = await loadProfileTimeZone(supabase, user.id)
      const today = dateInTimezone(new Date(), timeZone)
      return { timeZone, today, plans: await loadUpcomingPlans(supabase, user.id, today) }
    },
    appUrl: config.appUrl,
  })
  return calendarJson(result)
}
```

A create whose insert succeeded but whose row was not saved (cut off, or the database failed) leaves an event without a row; the next run creates a second one. The feature doc states this under limitations (Task 10).

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/app/api/integrations/google-calendar/routes.test.ts`
Expected: PASS (23 tests).

- [ ] **Step 6: Document the API**

In `docs/backend/api.md`, insert after the `### POST /api/integrations/notion/sync` section (before `## External service configuration`):

```markdown
## Google Calendar integration (`/api/integrations/google-calendar`)

Admin-only routes behind the Settings card that connects Google Calendar and keeps the daily plan as events there ([Google Calendar sync](../features/google-calendar-sync.md)). Implemented under `src/app/api/integrations/google-calendar/`; the shared admin, configuration, token and redirect helpers are in `src/lib/integrations/google-calendar/route-context.ts`.

Shared behaviour:

- `401` / `403` come from `authenticatedAdminApi`, except on `connect` and `callback`, which redirect to Settings instead (see below).
- `503` `{ "error": "Google Calendar is not configured on this server." }` when `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`, `NEXT_PUBLIC_APP_URL`, `INTEGRATIONS_ENCRYPTION_KEY` or the Supabase service key is missing.
- Responses use `Cache-Control: private, no-store`. The refresh token is never returned; access tokens are never stored.
- `409` `{ "error": "The saved Google access can't be read. Reconnect to continue." }` when the stored token cannot be decrypted, and `409` `{ "error": "Google Calendar access expired. Reconnect to continue." }` when Google answers `invalid_grant` or `401` (the refresh token expires after 7 days while the consent screen is in Testing). Either way the connection is set to status `error` with that message first.
- Any other Google failure answers `502` with `{ "error": "Google Calendar: <Google's message>" }`, except on `POST /sync`, which reports failures in the body. Each Google request times out after 15 s; a `429`, a rate-limit `403` or a `5xx` is retried once.

### `GET /api/integrations/google-calendar`

Returns a `CalendarConnectionView`: `status` (`none`, `setup`, `connected` or `error`), `calendarId`, `calendarTitle`, `lastSyncedAt`, `lastError` and `syncedCount` (blocks with an event). Without a connection: `status: "none"`, the rest `null` and `syncedCount: 0`.

### `DELETE /api/integrations/google-calendar`

Revokes the refresh token at Google (best effort), then deletes the connection and its sync rows. The events already in Google stay. Returns `{ "ok": true }`.

### `GET /api/integrations/google-calendar/connect`

Opened as a page, not with `fetch`. Sets the `lq_gcal_oauth` cookie (`httpOnly`, `SameSite=Lax`, path `/api/integrations/google-calendar`, 10 minutes, `Secure` outside development) holding a random `state` and the PKCE verifier, then answers `303` to Google's consent screen (offline access, consent always shown, both scopes). A signed-out or non-admin request redirects to `/settings?google-calendar=error&reason=forbidden`; missing configuration to `…&reason=config`.

### `GET /api/integrations/google-calendar/callback`

Google's redirect target. Always clears the cookie and answers `303` to `/settings?google-calendar=connected`, or to `/settings?google-calendar=error&reason=<code>`: `forbidden`, `config`, `state` (cookie missing or expired, or a different `state`), `denied` (cancelled at Google), `exchange` (Google refused the code), `scopes` (a scope was not granted; the token is revoked) or `failed` (storing it failed). On success the refresh token is stored encrypted with status `setup`; a reconnect keeps the chosen calendar and the sync rows.

### `GET /api/integrations/google-calendar/calendars`

`{ "calendars": [{ "id", "title", "primary" }] }`: the calendars the admin can write to (`minAccessRole=writer`), primary first. `409` `Connect Google Calendar first.` without a connection.

### `PUT /api/integrations/google-calendar/calendar`

Request `{ "calendarId" }`. The id must be one of the writable calendars, else `400` `Choose one of your calendars.` Saves `calendarId` and `calendarTitle`, sets the status to `connected`, and returns `{ "ok": true, "calendarId", "calendarTitle" }`. `409` without a connection.

### `POST /api/integrations/google-calendar/sync`

Runs one reconcile (`runCalendarSync` in `src/lib/integrations/google-calendar/sync.ts`) and returns `{ "created", "updated", "deleted", "remaining", "error" }`. `remaining` is the number of writes left for a further run, or `-1` when another run holds the lock. `204` with no body when there is no connection or it is not `connected`. The route exports `maxDuration = 60`. A Google failure does not change the status code: the run stops at the first failing write and the message is in `error`.
```

In `docs/routes.md`, add after the `POST /api/integrations/notion/sync` row:

```markdown
| `GET`/`DELETE /api/integrations/google-calendar` | Trusted admin | Reads the Google Calendar connection (never its token) / disconnects it ([API](backend/api.md#google-calendar-integration-apiintegrationsgoogle-calendar)) |
| `GET /api/integrations/google-calendar/connect` | Trusted admin | Starts the Google sign-in (redirect) |
| `GET /api/integrations/google-calendar/callback` | Trusted admin | Google's redirect target; stores the token and returns to Settings |
| `GET /api/integrations/google-calendar/calendars` | Trusted admin | The calendars the admin can write to |
| `PUT /api/integrations/google-calendar/calendar` | Trusted admin | Saves the calendar the plan goes to |
| `POST /api/integrations/google-calendar/sync` | Trusted admin | Runs one Google Calendar reconcile |
```

- [ ] **Step 7: Run the folder's tests and the type check**

Run: `npx vitest run src/lib/integrations src/app/api/integrations && npx tsc --noEmit -p .`
Expected: PASS, tsc clean.

- [ ] **Step 8: Commit**

```bash
git add src/lib/integrations/google-calendar/route-context.ts src/app/api/integrations/google-calendar docs/backend/api.md docs/routes.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(google-calendar): connect, callback, calendar choice and sync routes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: The after-save trigger

**Files:**
- Create: `src/lib/integrations/google-calendar/request-sync.ts`, `src/lib/integrations/google-calendar/request-sync.test.ts`
- Create: `src/lib/integrations/google-calendar/enabled.ts`, `src/lib/integrations/google-calendar/enabled.test.ts`
- Create: `src/components/integrations/CalendarSyncFlag.tsx`
- Modify: `src/app/(app)/layout.tsx`
- Modify: `src/components/planning/TodayPlanner.tsx` (`savePlanEdits` ~line 759, `commitPlan` ~line 815), `src/components/planning/TodayPlanner.test.tsx`
- Modify: `src/components/journal/entry-form.tsx` (Day planner loop ~line 656), `src/components/journal/entry-form.test.tsx`
- Modify: `docs/features/planning-tasks-habits.md` ("Persistence and drafts"), `docs/features/journal.md` (after line 147)

**Interfaces:**
- Consumes: `integrationConnected(user, provider)` (Task 1).
- Produces:
  - `setCalendarSyncEnabled(value: boolean): void`, `requestCalendarSync(fetcher?: typeof fetch): void` (client-safe, no `server-only`)
  - `calendarSyncEnabled(user: User): Promise<boolean>` (server)
  - `<CalendarSyncFlag enabled />`
  - Phase 2 (Task 15) reuses `calendarSyncEnabled` to decide whether `/plan` loads calendar events.

- [ ] **Step 1: Write the failing tests**

`src/lib/integrations/google-calendar/request-sync.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestCalendarSync, setCalendarSyncEnabled } from './request-sync'

afterEach(() => setCalendarSyncEnabled(false))

describe('requestCalendarSync', () => {
  it('sends nothing while switched off', () => {
    const fetcher = vi.fn()
    requestCalendarSync(fetcher as unknown as typeof fetch)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('posts to the sync route with keepalive, without waiting', () => {
    setCalendarSyncEnabled(true)
    const fetcher = vi.fn(() => new Promise(() => {}))
    requestCalendarSync(fetcher as unknown as typeof fetch)
    expect(fetcher).toHaveBeenCalledWith('/api/integrations/google-calendar/sync', { method: 'POST', keepalive: true })
  })

  it('never throws', async () => {
    setCalendarSyncEnabled(true)
    expect(() => requestCalendarSync((() => { throw new Error('offline') }) as unknown as typeof fetch)).not.toThrow()
    const rejecting = vi.fn(() => Promise.reject(new Error('offline')))
    expect(() => requestCalendarSync(rejecting as unknown as typeof fetch)).not.toThrow()
    await Promise.resolve()
  })
})
```

`src/lib/integrations/google-calendar/enabled.test.ts`:

```ts
// @vitest-environment node
import type { User } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
const { integrationConnected } = vi.hoisted(() => ({ integrationConnected: vi.fn(async () => true) }))
vi.mock('@/lib/integrations/enabled', () => ({ integrationConnected }))
import { calendarSyncEnabled } from './enabled'

describe('calendarSyncEnabled', () => {
  it('asks for a connected google_calendar connection', async () => {
    const user = { id: 'u1' } as User
    expect(await calendarSyncEnabled(user)).toBe(true)
    expect(integrationConnected).toHaveBeenCalledWith(user, 'google_calendar')
  })
})
```

In `src/components/planning/TodayPlanner.test.tsx`, add next to the other `vi.mock` calls at the top:

```tsx
const requestCalendarSync = vi.fn();
vi.mock("@/lib/integrations/google-calendar/request-sync", () => ({
  requestCalendarSync: () => requestCalendarSync(),
}));
```

and, inside `describe("TodayPlanner", ...)`, these tests (they reuse `pickMood`, `next`, `pickMainTask` and `timelineProps` from the file):

```tsx
  it("asks for a calendar sync once the ritual's plan is saved", async () => {
    render(<TodayPlanner {...defaultProps} />);
    pickMood();
    next();
    pickMainTask();
    next();
    fireEvent.click(screen.getByRole("button", { name: "Save plan" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard"));
    expect(requestCalendarSync).toHaveBeenCalledTimes(1);
  });

  it("asks for a calendar sync after saving edits, and not after a failed save", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    upsertDayPlan.mockRejectedValueOnce(new Error("offline"));
    render(<TodayPlanner {...timelineProps} startAt="timeline" />);
    fireEvent.keyDown(screen.getByLabelText("Write launch brief, 08:00 to 09:00"), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("button", { name: "Save plan" }));
    await waitFor(() => expect(screen.getByText(/Not saved\./)).toBeTruthy());
    expect(requestCalendarSync).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Save plan" }));
    await waitFor(() => expect(screen.getByText(/Saved at/)).toBeTruthy());
    expect(requestCalendarSync).toHaveBeenCalledTimes(1);
    quiet.mockRestore();
  });
```

In `src/components/journal/entry-form.test.tsx`, add next to the Notion mock:

```tsx
const { requestCalendarSync } = vi.hoisted(() => ({ requestCalendarSync: vi.fn() }))
vi.mock('@/lib/integrations/google-calendar/request-sync', () => ({ requestCalendarSync }))
```

add `requestCalendarSync.mockReset()` to the existing `beforeEach`, and this block at the end of the file:

```tsx
describe('EntryForm Google Calendar sync', () => {
  const plannerField = {
    ...numberField,
    id: 'field-plan',
    field_type: 'day_planner',
    label: 'Plan',
  } as TemplateField

  it('asks for a calendar sync when a Day planner field with blocks is saved', async () => {
    renderForm({
      fields: [plannerField],
      existingResponses: {
        'field-plan': {
          field_id: 'field-plan',
          value_json: {
            plan_date: '2026-11-01',
            blocks: [{ id: 'b1', start_time: '09:00', end_time: '10:00', title: 'Write', category: 'deep_work' }],
          },
        },
      } as unknown as React.ComponentProps<typeof EntryForm>['existingResponses'],
    })
    await save()
    expect(await screen.findByText('Reflection saved')).toBeTruthy()
    expect(requestCalendarSync).toHaveBeenCalledTimes(1)
  })

  it('does not ask without a Day planner field', async () => {
    renderForm()
    fireEvent.change(stepsInput(), { target: { value: '8200' } })
    await save()
    expect(await screen.findByText('Reflection saved')).toBeTruthy()
    expect(requestCalendarSync).not.toHaveBeenCalled()
  })
})
```

A one-field template has a single wizard step, so `save()` finds "Save reflection" as in the number-field tests. `upsertDayPlan` runs against the file's fake client (`upsert().select().single()` resolves without an error), so `@/lib/day-plans` needs no mock.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/lib/integrations/google-calendar/request-sync.test.ts src/lib/integrations/google-calendar/enabled.test.ts src/components/planning/TodayPlanner.test.tsx src/components/journal/entry-form.test.tsx`
Expected: FAIL: the two new modules do not exist, and the planner and form tests see no `requestCalendarSync` call.

- [ ] **Step 3: Write the trigger, the switch and the flag**

`src/lib/integrations/google-calendar/request-sync.ts`:

```ts
// Fire-and-forget Google Calendar sync after a plan save. Switched on by
// <CalendarSyncFlag> in the (app) layout, only for an admin with a connected
// Google Calendar, so nobody else's save sends an extra request.

let enabled = false

export function setCalendarSyncEnabled(value: boolean): void {
  enabled = value
}

/** Asks the server to bring Google Calendar up to date. Never awaited, never throws. */
export function requestCalendarSync(fetcher: typeof fetch = fetch): void {
  if (!enabled) return
  try {
    void fetcher('/api/integrations/google-calendar/sync', { method: 'POST', keepalive: true }).catch(() => {})
  } catch {
    // A save must never fail because of Google Calendar.
  }
}
```

`src/lib/integrations/google-calendar/enabled.ts`:

```ts
import 'server-only'

import type { User } from '@supabase/supabase-js'
import { integrationConnected } from '@/lib/integrations/enabled'

/** A trusted admin with a connected Google Calendar: plan saves trigger a sync and /plan shows calendar events. */
export function calendarSyncEnabled(user: User): Promise<boolean> {
  return integrationConnected(user, 'google_calendar')
}
```

`src/components/integrations/CalendarSyncFlag.tsx`:

```tsx
'use client'

import { useEffect } from 'react'
import { setCalendarSyncEnabled } from '@/lib/integrations/google-calendar/request-sync'

/** Turns the after-save Google Calendar sync on for this session; renders nothing. */
export function CalendarSyncFlag({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    setCalendarSyncEnabled(enabled)
    return () => setCalendarSyncEnabled(false)
  }, [enabled])
  return null
}
```

- [ ] **Step 4: Wire it in**

In `src/app/(app)/layout.tsx`, add the imports

```tsx
import { CalendarSyncFlag } from '@/components/integrations/CalendarSyncFlag'
import { calendarSyncEnabled } from '@/lib/integrations/google-calendar/enabled'
```

extend the `Promise.all` to

```tsx
  const [showAdmin, previewing, stats, notionSync, calendarSync] = await Promise.all([
    showAdminUi(user),
    isPreviewingAsUser(),
    fetchShellStats(supabase, user.id),
    notionSyncEnabled(user),
    calendarSyncEnabled(user),
  ])
```

and render `<CalendarSyncFlag enabled={calendarSync} />` right after `<NotionSyncFlag enabled={notionSync} />`.

In `src/components/planning/TodayPlanner.tsx`, import `requestCalendarSync` from `@/lib/integrations/google-calendar/request-sync`. In `savePlanEdits`, after `window.dispatchEvent(new CustomEvent("lifequest-data-updated"));` and before `router.refresh();`, add:

```tsx
      // The plan's blocks go to Google Calendar for an admin who connected it
      // (docs/features/google-calendar-sync.md); never awaited.
      requestCalendarSync();
```

In `commitPlan`, add the same call (with the same comment) right after `sessionStorage.removeItem(draftKey(userId, date));`, which runs only once the plan is stored.

In `src/components/journal/entry-form.tsx`, import `requestCalendarSync` from `@/lib/integrations/google-calendar/request-sync` and change the Day planner loop to:

```tsx
      // Persist any Day Planner fields
      let savedDayPlan = false
      for (const field of fields) {
        if (field.field_type !== 'day_planner') continue
        const planValue =
          (values[field.id]?.value_json as { plan_date: string; blocks: DayPlanBlock[] } | null) ??
          null
        if (!planValue || !planValue.plan_date || (planValue.blocks?.length ?? 0) === 0) continue

        await upsertDayPlan(supabase, user.id, {
          plan_date: planValue.plan_date,
          blocks: planValue.blocks,
          entry_id: entryId!,
          field_id: field.id,
        })
        savedDayPlan = true
      }
      // The plan is stored now, whatever happens to the rest of the save;
      // Google Calendar follows for an admin who connected it. Never awaited.
      if (savedDayPlan) requestCalendarSync()
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/lib/integrations/google-calendar src/components/planning/TodayPlanner.test.tsx src/components/journal/entry-form.test.tsx`
Expected: PASS.

- [ ] **Step 6: Document**

In `docs/features/planning-tasks-habits.md`, "Persistence and drafts", append to the paragraph that starts "Saving is guarded against double taps":

```markdown
After a successful save, both `savePlanEdits` and `commitPlan` call `requestCalendarSync()` (`src/lib/integrations/google-calendar/request-sync.ts`). For a trusted admin with a connected Google Calendar it sends one fire-and-forget request that brings the calendar up to date ([Google Calendar sync](./google-calendar-sync.md)); for everyone else it does nothing. The save never waits for it.
```

In `docs/features/journal.md`, after line 147 (the Notion sentence), add:

```markdown
For admins who connected Google Calendar, saving an entry with a filled Day planner field also updates the calendar; see [Google Calendar sync](./google-calendar-sync.md).
```

- [ ] **Step 7: Commit**

```bash
git add src/lib/integrations/google-calendar/request-sync.ts src/lib/integrations/google-calendar/request-sync.test.ts src/lib/integrations/google-calendar/enabled.ts src/lib/integrations/google-calendar/enabled.test.ts src/components/integrations/CalendarSyncFlag.tsx "src/app/(app)/layout.tsx" src/components/planning/TodayPlanner.tsx src/components/planning/TodayPlanner.test.tsx src/components/journal/entry-form.tsx src/components/journal/entry-form.test.tsx docs/features/planning-tasks-habits.md docs/features/journal.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(google-calendar): sync after a plan or Day planner save

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: The Settings card and the calendar picker

**Files:**
- Create: `src/components/settings/GoogleCalendarCard.tsx`, `src/components/settings/GoogleCalendarDialog.tsx`, `src/components/settings/GoogleCalendarCard.test.tsx`
- Modify: `src/components/settings/settings-form.tsx:246`

**Interfaces:**
- Consumes: `CalendarConnectionView`, `CalendarSummary`, `CONNECT_REASON_MESSAGES`, `ConnectReason` (Task 2); the routes of Task 7; `Button`, `buttonVariants` (`src/components/ui/button.tsx`); `Card*` (`src/components/ui/card.tsx`); `Dialog*` (`src/components/ui/dialog.tsx`).
- Produces: `<GoogleCalendarCard />`; `<GoogleCalendarDialog currentCalendarId={string | null} onClose={() => void} />`.

- [ ] **Step 1: Write the failing tests** `src/components/settings/GoogleCalendarCard.test.tsx`

```tsx
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { router } = vi.hoisted(() => ({ router: { refresh: vi.fn(), replace: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

import { GoogleCalendarCard } from './GoogleCalendarCard'

function view(overrides: Record<string, unknown> = {}) {
  return {
    status: 'none',
    calendarId: null,
    calendarTitle: null,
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

const CALENDARS = {
  calendars: [
    { id: 'me@example.com', title: 'Personal', primary: true },
    { id: 'team', title: 'Team', primary: false },
  ],
}

beforeEach(() => {
  vi.unstubAllGlobals()
  router.refresh.mockReset()
  router.replace.mockReset()
  window.history.replaceState({}, '', '/settings')
})
afterEach(cleanup)

describe('GoogleCalendarCard', () => {
  it('links to the Google sign-in when nothing is connected', async () => {
    mockFetch(() => ({ body: view() }))
    render(<GoogleCalendarCard />)
    const link = await screen.findByRole('link', { name: 'Connect Google Calendar' })
    expect(link.getAttribute('href')).toBe('/api/integrations/google-calendar/connect')
  })

  it('says when the server is not configured', async () => {
    mockFetch(() => ({ status: 503, body: { error: 'Google Calendar is not configured on this server.' } }))
    render(<GoogleCalendarCard />)
    expect(await screen.findByText('Google Calendar is not configured on this server.')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Connect Google Calendar' })).toBeNull()
  })

  it('shows a connection with its calendar and block count', async () => {
    mockFetch(() => ({ body: view({ status: 'connected', calendarId: 'team', calendarTitle: 'Team', syncedCount: 12, lastSyncedAt: '2026-12-11T08:00:00Z' }) }))
    render(<GoogleCalendarCard />)
    expect(await screen.findByText('Team')).toBeTruthy()
    expect(screen.getByText(/12 blocks/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Change calendar' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeTruthy()
  })

  it('offers Reconnect after the access expired', async () => {
    mockFetch(() => ({ body: view({ status: 'error', calendarTitle: 'Team', lastError: 'Google Calendar access expired. Reconnect to continue.' }) }))
    render(<GoogleCalendarCard />)
    expect(await screen.findByText('Google Calendar access expired. Reconnect to continue.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Reconnect' }).getAttribute('href')).toBe('/api/integrations/google-calendar/connect')
  })

  it('shows why connecting failed and cleans the address', async () => {
    window.history.replaceState({}, '', '/settings?google-calendar=error&reason=denied')
    mockFetch(() => ({ body: view() }))
    render(<GoogleCalendarCard />)
    expect(await screen.findByText('Google Calendar was not connected: access was cancelled at Google.')).toBeTruthy()
    expect(router.replace).toHaveBeenCalledWith('/settings', { scroll: false })
  })

  it('opens the picker after connecting, saves and syncs until nothing is left', async () => {
    window.history.replaceState({}, '', '/settings?google-calendar=connected')
    let syncs = 0
    const fetchMock = mockFetch((url, init) => {
      if (url === '/api/integrations/google-calendar') return { body: view({ status: 'setup' }) }
      if (url.endsWith('/calendars')) return { body: CALENDARS }
      if (url.endsWith('/calendar')) return { body: { ok: true, calendarId: 'team', calendarTitle: 'Team' } }
      if (url.endsWith('/sync') && init?.method === 'POST') {
        syncs++
        return { body: { created: 50, updated: 0, deleted: 0, remaining: syncs === 1 ? 7 : 0, error: null } }
      }
      return { status: 404 }
    })
    render(<GoogleCalendarCard />)

    expect(await screen.findByRole('dialog')).toBeTruthy()
    const personal = (await screen.findByRole('radio', { name: /Personal/ })) as HTMLInputElement
    expect(personal.checked).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: /Team/ }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save and sync' }))
    })

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const put = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/calendar'))
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({ calendarId: 'team' })
    expect(syncs).toBe(2)
    expect(router.refresh).toHaveBeenCalled()
  })

  it('shows a sync error in the picker and keeps it open', async () => {
    mockFetch((url, init) => {
      if (url === '/api/integrations/google-calendar') return { body: view({ status: 'setup' }) }
      if (url.endsWith('/calendars')) return { body: CALENDARS }
      if (url.endsWith('/calendar')) return { body: { ok: true } }
      if (url.endsWith('/sync') && init?.method === 'POST') return { body: { remaining: 0, error: 'Google Calendar: Forbidden' } }
      return { status: 404 }
    })
    render(<GoogleCalendarCard />)
    fireEvent.click(await screen.findByRole('button', { name: 'Choose a calendar' }))
    await screen.findByRole('radio', { name: /Personal/ })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save and sync' }))
    })
    expect(await screen.findByText('Google Calendar: Forbidden')).toBeTruthy()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('disconnects after a confirmation and refreshes the layout', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const fetchMock = mockFetch((_url, init) =>
      init?.method === 'DELETE' ? { body: { ok: true } } : { body: view({ status: 'connected', calendarTitle: 'Team' }) }
    )
    render(<GoogleCalendarCard />)
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }))
    })
    expect(fetchMock).toHaveBeenCalledWith('/api/integrations/google-calendar', { method: 'DELETE' })
    expect(router.refresh).toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/components/settings/GoogleCalendarCard.test.tsx`
Expected: FAIL, because `./GoogleCalendarCard` does not exist.

- [ ] **Step 3: Write `GoogleCalendarDialog.tsx`**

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
import type { CalendarSummary } from '@/lib/integrations/google-calendar/types'

/** How long to wait before asking again when another sync run holds the lock. */
const LOCKED_RETRY_MS = 3000

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init })
  const body = response.status === 204 ? {} : await response.json().catch(() => ({}))
  if (!response.ok) throw new Error((body as { error?: string }).error ?? 'Something went wrong. Please try again.')
  return body as T
}

interface GoogleCalendarDialogProps {
  currentCalendarId: string | null
  /** Closed by the user or after the sync finished; the card reloads its status. */
  onClose: () => void
}

/**
 * Picks the calendar the plan goes to, then sends everything once. Mounted
 * only while open, so every opening starts fresh; state is set in effects
 * only after an await (react-hooks/set-state-in-effect).
 */
export function GoogleCalendarDialog({ currentCalendarId, onClose }: GoogleCalendarDialogProps) {
  const [calendars, setCalendars] = useState<CalendarSummary[]>([])
  const [selected, setSelected] = useState<string | null>(currentCalendarId)
  const [busy, setBusy] = useState(true)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cancelled = useRef(false)

  useEffect(() => {
    cancelled.current = false
    async function load() {
      try {
        const result = await call<{ calendars: CalendarSummary[] }>('/api/integrations/google-calendar/calendars')
        if (cancelled.current) return
        setCalendars(result.calendars)
        // Keep the saved calendar if it is still writable, else start on the primary one.
        setSelected((current) =>
          current && result.calendars.some((calendar) => calendar.id === current)
            ? current
            : (result.calendars.find((calendar) => calendar.primary)?.id ?? result.calendars[0]?.id ?? null)
        )
      } catch (e) {
        if (!cancelled.current) setError((e as Error).message)
      } finally {
        if (!cancelled.current) setBusy(false)
      }
    }
    void load()
    return () => {
      cancelled.current = true
    }
  }, [])

  function close() {
    cancelled.current = true
    onClose()
  }

  async function saveAndSync() {
    if (!selected) return
    setBusy(true)
    setError(null)
    try {
      await call('/api/integrations/google-calendar/calendar', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ calendarId: selected }),
      })
      setProgress('Sending to Google Calendar…')
      // Every block from today on, 50 writes a run, until nothing is left.
      for (;;) {
        if (cancelled.current) break
        const result = await call<{ remaining?: unknown; error?: string | null }>('/api/integrations/google-calendar/sync', {
          method: 'POST',
        })
        if (result.error) throw new Error(result.error)
        // A 204 (nothing connected to sync to) or any answer without a count: nothing more to ask for.
        if (typeof result.remaining !== 'number' || result.remaining === 0) break
        if (result.remaining > 0) {
          setProgress(`Sending to Google Calendar… ${result.remaining} left`)
        } else {
          // -1: another sync run holds the lock; give it a moment before asking again.
          setProgress('Sending to Google Calendar…')
          if (!cancelled.current) await new Promise((resolve) => setTimeout(resolve, LOCKED_RETRY_MS))
        }
      }
      if (!cancelled.current) close()
    } catch (e) {
      setError((e as Error).message)
      setProgress(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) close()
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Choose a calendar</DialogTitle>
          <DialogDescription>
            Your plan blocks from today on become events in this calendar. Events you add there yourself are left alone.
          </DialogDescription>
        </DialogHeader>

        {calendars.length > 0 && (
          <fieldset className="space-y-2" disabled={busy}>
            <legend className="sr-only">Calendar</legend>
            {calendars.map((calendar) => (
              <label key={calendar.id} className="flex items-center gap-3 rounded-xl border px-3 py-2 text-sm">
                <input
                  type="radio"
                  name="google-calendar"
                  value={calendar.id}
                  checked={selected === calendar.id}
                  onChange={() => setSelected(calendar.id)}
                />
                <span className="font-medium">{calendar.title}</span>
                {calendar.primary && <span className="text-muted-foreground">Primary</span>}
              </label>
            ))}
          </fieldset>
        )}
        {busy && calendars.length === 0 && !error && (
          <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading" />
        )}
        {progress && <p className="text-sm text-muted-foreground">{progress}</p>}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button type="button" onClick={() => void saveAndSync()} disabled={busy || !selected}>
            {busy && calendars.length > 0 && <Loader2 className="size-4 animate-spin" />}
            Save and sync
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
```

- [ ] **Step 4: Write `GoogleCalendarCard.tsx`**

```tsx
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarDays, Loader2 } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CONNECT_REASON_MESSAGES, type CalendarConnectionView, type ConnectReason } from '@/lib/integrations/google-calendar/types'
import { GoogleCalendarDialog } from './GoogleCalendarDialog'

/** A full page navigation, not fetch: the server redirects to Google. */
const CONNECT_URL = '/api/integrations/google-calendar/connect'

type Load =
  | { state: 'loading' }
  | { state: 'unavailable'; message: string }
  | { state: 'ready'; view: CalendarConnectionView }

function formatTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
}

/** What the callback put on the address: `?google-calendar=connected` or `=error&reason=<code>`. */
function returnFromGoogle(): { connected: boolean; message: string | null } | null {
  const params = new URLSearchParams(window.location.search)
  const outcome = params.get('google-calendar')
  if (!outcome) return null
  if (outcome === 'connected') return { connected: true, message: null }
  const reason = params.get('reason') ?? ''
  const message = Object.hasOwn(CONNECT_REASON_MESSAGES, reason)
    ? CONNECT_REASON_MESSAGES[reason as ConnectReason]
    : CONNECT_REASON_MESSAGES.failed
  return { connected: false, message }
}

/** Admin-only Settings card: connect Google Calendar and see how the sync is doing. */
export function GoogleCalendarCard() {
  const router = useRouter()
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [notice, setNotice] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const started = useRef(false)

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/integrations/google-calendar', { cache: 'no-store' })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) {
        setLoad({ state: 'unavailable', message: (body as { error?: string }).error ?? 'Google Calendar is unavailable right now.' })
        return
      }
      setLoad({ state: 'ready', view: body as CalendarConnectionView })
    } catch {
      setLoad({ state: 'unavailable', message: 'Google Calendar is unavailable right now.' })
    }
  }, [])

  // Once per mount: load the status and handle a return from Google.
  useEffect(() => {
    if (started.current) return
    started.current = true
    const returned = returnFromGoogle()
    if (returned) router.replace('/settings', { scroll: false })
    void refresh().then(() => {
      if (returned?.message) setNotice(returned.message)
      if (returned?.connected) setPicking(true)
    })
  }, [refresh, router])

  async function disconnect() {
    if (!window.confirm('Disconnect Google Calendar? Events already in your calendar stay there.')) return
    setDisconnecting(true)
    try {
      await fetch('/api/integrations/google-calendar', { method: 'DELETE' })
    } finally {
      setDisconnecting(false)
      void refresh()
      // Re-renders the (app) layout, which switches the after-save sync off.
      router.refresh()
    }
  }

  const view = load.state === 'ready' ? load.view : null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarDays className="size-4" aria-hidden="true" />
          Google Calendar (experiment)
        </CardTitle>
        <CardDescription>Keeps the blocks of your plan from today on as events in a calendar you choose.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {load.state === 'loading' && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading" />}
        {load.state === 'unavailable' && <p className="text-muted-foreground">{load.message}</p>}

        {notice && (
          <p role="alert" className="text-destructive">
            {notice}
          </p>
        )}

        {view?.status === 'none' && (
          <a href={CONNECT_URL} className={buttonVariants()}>
            Connect Google Calendar
          </a>
        )}

        {view?.status === 'setup' && (
          <Button type="button" onClick={() => setPicking(true)}>
            Choose a calendar
          </Button>
        )}

        {view?.status === 'connected' && (
          <>
            <p className="font-medium">{view.calendarTitle ?? 'Google Calendar'}</p>
            <p className="text-muted-foreground">
              {view.syncedCount} blocks
              {view.lastSyncedAt ? ` · Last synced ${formatTime(view.lastSyncedAt)}` : ''}
            </p>
          </>
        )}

        {view?.lastError && (
          <p role="alert" className="text-destructive">
            {view.lastError}
          </p>
        )}

        {view && (view.status === 'connected' || view.status === 'error') && (
          <div className="flex flex-wrap gap-2">
            {view.status === 'connected' ? (
              <Button type="button" variant="outline" onClick={() => setPicking(true)}>
                Change calendar
              </Button>
            ) : (
              <a href={CONNECT_URL} className={buttonVariants()}>
                Reconnect
              </a>
            )}
            <Button type="button" variant="ghost" onClick={() => void disconnect()} disabled={disconnecting}>
              Disconnect
            </Button>
          </div>
        )}
      </CardContent>

      {view && picking && (
        <GoogleCalendarDialog
          currentCalendarId={view.calendarId}
          onClose={() => {
            setPicking(false)
            void refresh()
            // Re-renders the (app) layout, so the after-save sync follows the new status.
            router.refresh()
          }}
        />
      )}
    </Card>
  )
}
```

`buttonVariants` is exported from `src/components/ui/button.tsx`, and the `lib` in `tsconfig.json` includes `esnext`, so `Object.hasOwn` type-checks.

- [ ] **Step 5: Show it in Settings**

In `src/components/settings/settings-form.tsx`, import `GoogleCalendarCard` from `./GoogleCalendarCard` and add `{isAdmin && <GoogleCalendarCard />}` on the line after `{isAdmin && <NotionConnectionCard />}`.

- [ ] **Step 6: Run the tests and lint**

Run: `npx vitest run src/components/settings && npx eslint src/components/settings`
Expected: PASS, no lint errors.

- [ ] **Step 7: Commit**

```bash
git add src/components/settings/GoogleCalendarCard.tsx src/components/settings/GoogleCalendarDialog.tsx src/components/settings/GoogleCalendarCard.test.tsx src/components/settings/settings-form.tsx
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(google-calendar): Settings card and calendar picker

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

The card is documented in Task 10's feature doc, which lands before this branch is reviewed; the commit message of Task 10 names it.

---

### Task 10: Phase 1 documentation

**Files:**
- Create: `docs/features/google-calendar-sync.md`
- Modify: `docs/README.md` (feature list), `docs/backend/auth-security.md`, `docs/operations/testing.md`, `docs/operations/deployment.md`, `docs/getting-started.md`, `docs/reference/known-limitations.md`, `docs/reference/repository-map.md`

Every statement below must match the code of Tasks 1 to 9. Where the code ended up different (a renamed constant, a changed message), document the code, not this plan.

- [ ] **Step 1: Write `docs/features/google-calendar-sync.md`**

````markdown
# Google Calendar sync

An admin-only experiment: a trusted admin connects Google Calendar in Settings, and every block of their plans dated today or later is kept as an event in a calendar they choose. It is one way, from LifeQuest to Google. Phase 2 adds the reverse view on `/plan`; see [Calendar events on the timeline](#calendar-events-on-the-timeline) (added with phase 2).

Design: `docs/superpowers/specs/2026-12-11-google-calendar-sync-design.md`.

## Who can use it

Only a trusted admin: a signed-in user who is `isAdminUser` and has `app_metadata.role === 'admin'`. Every route checks this through `authenticatedAdminApi()` (`src/lib/admin-api.ts`). The Settings card is shown when `showAdminUi` is true, so an admin who is only on the `ADMIN_EMAILS` / `ADMIN_USER_IDS` allowlists sees it, but every call answers 403 and connecting returns to Settings with "Only a trusted admin can connect Google Calendar."

## Connecting

1. **Connect Google Calendar** on the Settings card is a link to `GET /api/integrations/google-calendar/connect`. The route stores a random `state` and a PKCE verifier in the `lq_gcal_oauth` cookie (httpOnly, `SameSite=Lax`, path `/api/integrations/google-calendar`, 10 minutes) and sends the browser to Google's consent screen.
2. Google asks for two permissions: see the list of calendars (`calendar.calendarlist.readonly`) and manage events (`calendar.events`).
3. Google sends the browser to `GET /api/integrations/google-calendar/callback`. The route clears the cookie, checks `state`, exchanges the code with the verifier, checks that both permissions were granted, and stores the refresh token encrypted (`encryptSecret`, `src/lib/integrations/crypto.ts`) with status `setup`. It then returns to `/settings?google-calendar=connected`.
4. The card opens **Choose a calendar**: the calendars the admin can write to, the primary one first and preselected. **Save and sync** saves the choice (`PUT /calendar`, status `connected`) and runs the sync until nothing is left, showing "Sending to Google Calendar… N left".

When connecting fails, the callback returns to `/settings?google-calendar=error&reason=<code>` and the card shows one sentence (`CONNECT_REASON_MESSAGES` in `src/lib/integrations/google-calendar/types.ts`):

| Reason | The card says |
| --- | --- |
| `denied` | Google Calendar was not connected: access was cancelled at Google. |
| `state` | The Google sign-in expired or did not match. Try connecting again. |
| `scopes` | Google did not grant access to your calendars. Connect again and allow both permissions. |
| `exchange` | Google did not accept the sign-in. Try connecting again. |
| `config` | Google Calendar is not configured on this server. |
| `forbidden` | Only a trusted admin can connect Google Calendar. |
| `failed` | Connecting Google Calendar failed. Try again. |

The card removes the query from the address (`router.replace('/settings')`) after reading it.

While the Google Cloud consent screen is in **Testing**, Google lets a refresh token live 7 days. After that the next sync or calendar list fails with `invalid_grant`, the connection becomes `error` with "Google Calendar access expired. Reconnect to continue.", and the card offers **Reconnect**, which runs the same flow and keeps the chosen calendar and the sync rows.

## What is sent

One event per plan block, for every `day_plans` row dated today or later, today taken in `profiles.timezone` (`UTC` when empty or unknown). `buildEvent` in `src/lib/integrations/google-calendar/events.ts`:

- **Title:** the block title, or "Untitled block".
- **Time:** the block's start and end on the plan's date, as local times in the profile timezone. An end of `24:00`, or an end not after the start, is on the next day. A block whose times cannot be read is skipped.
- **Description:** what the block is (Main focus, Second task, Recharge, Task, Habit, Reflection, Training or Plan block), then "Planned in LifeQuest: <app URL>/plan".
- **Reminders:** the calendar's default.
- **Marker:** `extendedProperties.private` holds `lifequestBlockId` and `lifequestPlanDate`.

LifeQuest only changes events it created itself. It knows them by the event ids in `calendar_synced_blocks`; other events in the chosen calendar are never read or changed by the sync.

## Sync

`runCalendarSync` (`src/lib/integrations/google-calendar/sync.ts`) is one reconcile run:

1. **Lock** the connection for 120 s. Another run holding it: the run answers `remaining: -1` and does nothing.
2. **Refresh** the access token. Access tokens are never stored.
3. **Read** the plans dated today or later and all sync rows. A failed read ends the run and changes nothing.
4. **Plan** (`planCalendarSync`, pure): a block without a row gets a create; a row in another calendar than the chosen one gets a move (delete there, create here); a row whose content hash differs gets an update; a row whose block or plan is gone gets a delete. Creates, moves and updates go by date and start time, deletes last.
5. **Apply** at most 50 writes, one after another, and start none after 40 s. The rest is counted in `remaining`.
   - An update or delete of an event that is gone in Google (`404`/`410`) creates the event again or just drops the row.
   - A move whose old calendar refuses the delete (`403`) or no longer has the event leaves it there and creates the new one.
6. **Prune** sync rows dated before today. Their events stay in Google as a record of past days.
7. **Finish:** store the time of the run, or the first error. `invalid_grant` or a `401` also sets status `error`.

Each Google request gives up after 15 s; a `429`, a rate-limit `403` or a `5xx` is retried once after `Retry-After` (1 s without it, at most 10 s).

**When it runs:**

- after a plan is saved on `/plan` (`savePlanEdits` and `commitPlan` in `src/components/planning/TodayPlanner.tsx`);
- after a journal entry with a filled Day planner field is saved (`src/components/journal/entry-form.tsx`);
- from the picker's **Save and sync**.

The first two call `requestCalendarSync()` (`src/lib/integrations/google-calendar/request-sync.ts`), a `keepalive` POST that is never awaited and never fails the save. It is switched on by `<CalendarSyncFlag>` in the `(app)` layout only when `calendarSyncEnabled(user)` is true: a trusted admin whose connection is `connected`.

## The Settings card

`GoogleCalendarCard` (`src/components/settings/GoogleCalendarCard.tsx`), under the Notion card:

| Status | The card shows |
| --- | --- |
| loading | a spinner |
| not configured (`503`) | "Google Calendar is not configured on this server." |
| `none` | **Connect Google Calendar** |
| `setup` | **Choose a calendar** |
| `connected` | the calendar, the number of blocks with an event, the last sync, **Change calendar** and **Disconnect** |
| `error` | the last error, **Reconnect** and **Disconnect** |

**Disconnect** asks first, revokes the token at Google (best effort), and deletes the connection and the sync rows. The events stay in Google. After the picker closes and after **Disconnect** the card calls `router.refresh()`, so the layout's trigger switch follows.

## Data

- `integration_connections` with `provider = 'google_calendar'`: the encrypted refresh token, `settings` `{ calendarId, calendarTitle }`, status, lock, last sync and last error. Service-only.
- `calendar_synced_blocks`: one row per block with an event (`user_id`, `plan_date`, `block_id`, `calendar_id`, `event_id`, `content_hash`). Service-only.

See [Data model](../backend/data-model.md). Migration: `supabase/migrations/20261211120000_google_calendar_sync.sql`.

## Setup

1. Apply `supabase/migrations/20261211120000_google_calendar_sync.sql` (after `20261210120000_integration_connections.sql`).
2. In Google Cloud: enable the Google Calendar API; configure the OAuth consent screen as External, in Testing, with the admin's Google account as a test user; create an OAuth client of type "Web application" with the redirect URI `<NEXT_PUBLIC_APP_URL>/api/integrations/google-calendar/callback` (and `http://localhost:3000/api/integrations/google-calendar/callback` for local work).
3. Set `GOOGLE_CALENDAR_CLIENT_ID` and `GOOGLE_CALENDAR_CLIENT_SECRET`. `INTEGRATIONS_ENCRYPTION_KEY`, the service-role key and `NEXT_PUBLIC_APP_URL` must already be set. Missing any of them: every route answers `503` and the card says Google Calendar is not configured.

## Source locations

- `src/lib/integrations/google-calendar/`: `config.ts`, `oauth.ts`, `client.ts`, `events.ts`, `plan.ts`, `plans.ts`, `store.ts`, `sync.ts`, `route-context.ts`, `enabled.ts`, `request-sync.ts`, `types.ts`.
- `src/lib/integrations/`: `connection-store.ts`, `secret.ts`, `http.ts`, `enabled.ts`, `types.ts`, shared with the [Notion export](./notion-export.md).
- `src/app/api/integrations/google-calendar/`: the routes ([API](../backend/api.md#google-calendar-integration-apiintegrationsgoogle-calendar)).
- `src/components/settings/GoogleCalendarCard.tsx`, `GoogleCalendarDialog.tsx`; `src/components/integrations/CalendarSyncFlag.tsx`.

## Limitations

See [Known limitations](../reference/known-limitations.md#google-calendar-sync).
````

- [ ] **Step 2: Update the other documents**

`docs/README.md`, feature list, after the Notion export line:

```markdown
- [Google Calendar sync](./features/google-calendar-sync.md) — admin experiment: the plan's blocks kept as events in a Google calendar.
```

`docs/backend/auth-security.md`: rename the heading `## Integrations (Notion export)` to `## Integrations (Notion export, Google Calendar sync)` and add after its last bullet:

```markdown
- **Google Calendar** follows the same rules: `src/app/api/integrations/google-calendar/` routes call `calendarRouteContext()` (`src/lib/integrations/google-calendar/route-context.ts`), which runs `authenticatedAdminApi()` first; `calendar_synced_blocks` is service-only like the other two tables; the trigger switch is `calendarSyncEnabled`. The stored secret is the OAuth refresh token, encrypted the same way; access tokens live only inside a request. The OAuth flow uses a random `state` and a PKCE verifier, kept in an httpOnly, `SameSite=Lax` cookie scoped to `/api/integrations/google-calendar` for 10 minutes and cleared on every callback; the callback accepts only a `state` equal to the cookie's. The client secret is server-only (`GOOGLE_CALENDAR_CLIENT_SECRET`), and the redirect URI is built from `NEXT_PUBLIC_APP_URL`, never from the request. Redirects back to Settings carry only a reason code, never a token. The sync only changes events whose ids it stored itself.
```

`docs/operations/testing.md`: after the `### Notion export` section, add:

```markdown
### Google Calendar sync

Behaviour is in [Google Calendar sync](../features/google-calendar-sync.md). Vitest files, colocated with the code; Google is mocked with a fake `fetch` and the store with an in-memory fake:

- `src/lib/integrations/connection-store.test.ts`, `enabled.test.ts`: the shared connection row per provider, lock and finish, the "connected" check (trusted admin only, any failure is false).
- `src/lib/integrations/google-calendar/config.test.ts`: the redirect URI from `NEXT_PUBLIC_APP_URL`, not configured without any of the five settings.
- `oauth.test.ts`: state and S256 challenge, the cookie round trip, the consent URL, the code exchange, the scope check, refresh, `invalid_grant`, revoke.
- `client.test.ts`: the token and timeout signal, the paged calendar list, insert, patch and delete, one retry of a 429 (capped at 10 s), a rate-limit 403 and a 5xx, no retry of another 403, `GoogleApiError` after a second failure, the 15-second timeout.
- `events.test.ts`, `plan.test.ts`: the event body in the profile timezone, `24:00` and an end before the start, invalid times skipped, the description line, the hash; create, update, move, delete, past rows ignored, the order, duplicate ids.
- `store.test.ts`, `plans.test.ts`: paged reads in a stable order and their failures, upsert on the key, pruning, disconnect deleting the rows first, the profile timezone with a UTC fallback.
- `sync.test.ts`: creates recorded, the lock (`-1`), the 50-write cap and the 40-second budget, update and recreation after a 404, delete with a 410, a move whose old calendar answers 403, pruning, `invalid_grant` and a 401 setting status `error`, stopping at the first failing write, a failed read changing nothing, no calendar chosen, a result returned even when recording it fails.
- `request-sync.test.ts`, `enabled.test.ts`: nothing sent while switched off, a `keepalive` post otherwise, never throws; the switch asks for `google_calendar`.
- `src/app/api/integrations/google-calendar/routes.test.ts`: `503`, the admin check passed through, the view without the token, disconnect with a failed revoke, `connect` setting the cookie and redirecting (and redirecting to Settings instead of answering JSON), the callback's `state`, `denied`, `exchange`, `scopes`, `failed` and success (token stored encrypted, calendar kept, cookie cleared), the calendar list, `409` for an unreadable token and for `invalid_grant`, `502` for another failure, `PUT /calendar` refusing a calendar that is not writable, `/sync` with `maxDuration` 60, `204` and `409`.
- `src/components/settings/GoogleCalendarCard.test.tsx`: each card state, the redirect messages and the cleaned address, the picker's save-and-sync loop, a sync error keeping the picker open, the layout refresh after the picker and after disconnecting.
- `src/components/planning/TodayPlanner.test.tsx`, `src/components/journal/entry-form.test.tsx`: the trigger after both plan saves (not after a failed one) and after a Day planner field is saved.
```

`docs/operations/deployment.md`, under `### Integrations (admin experiment)`, change the code block to

```text
INTEGRATIONS_ENCRYPTION_KEY
GOOGLE_CALENDAR_CLIENT_ID
GOOGLE_CALENDAR_CLIENT_SECRET
```

and add after the paragraph about the key:

```markdown
`GOOGLE_CALENDAR_CLIENT_ID` and `GOOGLE_CALENDAR_CLIENT_SECRET` are the OAuth client of the [Google Calendar sync](../features/google-calendar-sync.md#setup), server-only. Its redirect URI is `<NEXT_PUBLIC_APP_URL>/api/integrations/google-calendar/callback` and must be registered exactly in Google Cloud, so `NEXT_PUBLIC_APP_URL` has to be the public URL of each environment that offers it. Without any of these, the encryption key or the service-role key, the Google Calendar routes answer `503` and the card says it is not configured.
```

and, after the Notion migration paragraph in "Database release order":

```markdown
The Google Calendar sync adds `supabase/migrations/20261211120000_google_calendar_sync.sql`: it widens the `integration_connections` provider check to `google_calendar` and adds `calendar_synced_blocks`. It is additive and needs the Notion migration first. Without it, connecting fails at the callback (`reason=failed`) and `calendarSyncEnabled` returns false; nothing else is affected.
```

`docs/getting-started.md`, at the end of the `## Integrations (admin experiment)` section:

````markdown
The [Google Calendar sync](./features/google-calendar-sync.md) also needs an OAuth client from Google Cloud (Calendar API enabled, consent screen in Testing with your account as a test user, a "Web application" client with the redirect URI `http://localhost:3000/api/integrations/google-calendar/callback`):

```bash
GOOGLE_CALENDAR_CLIENT_ID=<client id>
GOOGLE_CALENDAR_CLIENT_SECRET=<client secret>
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

The redirect URI is built from `NEXT_PUBLIC_APP_URL`, so locally it must be `http://localhost:3000`. Its table comes from `supabase/migrations/20261211120000_google_calendar_sync.sql`.
````

`docs/reference/known-limitations.md`, after the `## Notion export` section:

```markdown
## Google Calendar sync

Compromises of the admin-only [Google Calendar sync](../features/google-calendar-sync.md).

- While the Google Cloud consent screen is in Testing, the refresh token expires after 7 days. The next sync then fails, the connection becomes `error` ("Google Calendar access expired. Reconnect to continue.") and the admin reconnects from Settings. Publishing the app would need Google's verification for the calendar scopes.
- One way. LifeQuest writes to Google and never reads its events back for the sync. An event edited in Google is overwritten the next time its block changes; until then the edit stays.
- An event deleted in Google comes back only when its block changes (the update then finds it gone and creates it again).
- Only plans dated today or later are synced. Sync rows of past days are deleted, and their events stay in Google as they were.
- At most 50 writes per run, and none started after 40 seconds. The rest waits for the next save; there is no scheduled sync. The picker's **Save and sync** keeps asking until nothing is left.
- The trigger runs in the browser after a save. A save made while a run is going gets `remaining: -1`, and that change reaches Google with the next save.
- An event created in Google whose row could not be saved (the function was cut off, or the database failed) has no row, so the next run creates the block's event a second time. The first one stays until deleted by hand.
- The after-save switch is set when the `(app)` layout renders (`calendarSyncEnabled`). The card re-renders the layout after the picker and after **Disconnect**; a status change seen elsewhere (expiry, another tab) applies at the next render.
- A sync failure is visible only on the Settings card (`last_error`); a plan save never reports it.
- Changing the calendar moves the events of today and later. If the old calendar can no longer be written to, its events stay there.
- Disconnecting keeps the events in Google and forgets which block each belongs to, so connecting again creates them a second time in the chosen calendar.
```

`docs/reference/repository-map.md`:

- in the `src/components/` table, change the `integrations/` row to: `Client-side switches for the after-save syncs (`NotionSyncFlag.tsx`, `CalendarSyncFlag.tsx`); the connection cards and dialogs are in `settings/``;
- in the `src/lib/` table, change the `integrations/` row to: `Admin-only third-party integrations: shared `connection-store.ts`, `secret.ts`, `http.ts`, `enabled.ts`, `crypto.ts` (encrypts stored secrets with `INTEGRATIONS_ENCRYPTION_KEY`); `notion/` (see [Notion export](../features/notion-export.md)) and `google-calendar/` (OAuth, Calendar client, blocks to events, reconcile plan and run, store, after-save trigger; see [Google Calendar sync](../features/google-calendar-sync.md))`;
- in the feature table, after the Notion export row, add: `| Google Calendar sync | `lib/integrations/google-calendar/`, `app/api/integrations/google-calendar/`, `components/settings/GoogleCalendarCard.tsx`, `components/settings/GoogleCalendarDialog.tsx`, `components/integrations/CalendarSyncFlag.tsx`, `supabase/migrations/20261211120000_google_calendar_sync.sql` |`.

- [ ] **Step 3: Check the links**

Run: `grep -rn "google-calendar-sync" docs | grep -v superpowers`
Expected: every link points at `docs/features/google-calendar-sync.md` or one of its anchors that exists (`#setup`, `#google-calendar-sync` in known-limitations, `#google-calendar-integration-apiintegrationsgoogle-calendar` in api.md). Open each target heading and confirm the anchor.

- [ ] **Step 4: Commit**

```bash
git add docs
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "docs(google-calendar): feature, security, testing, setup and limitations

Documents the Settings card and picker from the previous commit.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---


## Phase 2: Calendar events on the timeline

Phase 2 starts after phase 1 has been reviewed. It needs Tasks 1 to 8 (the client, the route context, `loadProfileTimeZone`, `calendarSyncEnabled`).

### Task 11: The day's events from Google

**Files:**
- Modify: `src/lib/integrations/google-calendar/client.ts` (add `CalendarEventEntry` and `listEvents`), `src/lib/integrations/google-calendar/client.test.ts`
- Create: `src/lib/integrations/google-calendar/busy.ts`, `src/lib/integrations/google-calendar/busy.test.ts`
- Create: `src/app/api/integrations/google-calendar/events/route.ts`, `src/app/api/integrations/google-calendar/events/route.test.ts`
- Modify: `docs/backend/api.md` (a section after `PUT /api/integrations/google-calendar/calendar`), `docs/routes.md` (a row after the `PUT .../calendar` row)

**Interfaces:**
- Consumes: `createCalendarClient`, `GoogleApiError`, `CalendarListEntry` (Task 4); `BusyEvent`, `AllDayEvent` (Task 2); `calendarRouteContext`, `calendarClientFor`, `calendarFailure`, `calendarJson` (Task 7); `loadProfileTimeZone` (Task 6).
- Produces:
  - in `client.ts`: `interface CalendarEventEntry { id: string; status?: string; summary?: string; transparency?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string }; attendees?: { self?: boolean; responseStatus?: string }[]; extendedProperties?: { private?: Record<string, string> } }` and the client method `listEvents(calendarId: string, window: { timeMin: string; timeMax: string }): Promise<CalendarEventEntry[]>`
  - in `busy.ts`: `UNTITLED_EVENT = 'Busy'`, `interface DayEvents { events: BusyEvent[]; allDay: AllDayEvent[] }`, `eventWindow(date): { timeMin; timeMax }`, `dayEvents(items, calendarTitle, date, timeZone): DayEvents`, `loadBusyEvents(client: Pick<CalendarClient, 'listCalendars' | 'listEvents'>, date: string, timeZone: string): Promise<DayEvents>`
  - `GET /api/integrations/google-calendar/events?date=YYYY-MM-DD` → `200 { events: BusyEvent[], allDay: AllDayEvent[] }` (minutes 0..1440 from 00:00 in the profile timezone), `204` when not `connected`, `400` `Give the date as YYYY-MM-DD.`, `409` (expired or unreadable access), `502`, `503`.

How the day is cut: Google is asked for a day either side in UTC (`<date-1>T00:00:00Z` to `<date+2>T00:00:00Z`, wide enough for any offset from UTC−12 to UTC+14). Each timed event's start and end are then turned into the wall-clock date and minute in the profile timezone with `Intl.DateTimeFormat`: before the plan date counts as 0, after it as 1440. Events left with no length are dropped. This handles daylight-saving days without computing offsets by hand.

- [ ] **Step 1: Write the failing client test**

Add to `src/lib/integrations/google-calendar/client.test.ts`, inside `describe('createCalendarClient', ...)`:

```ts
  it('lists events across pages with the window, single events and start order', async () => {
    const { client, fetch } = setup([
      reply(200, { items: [{ id: 'e1' }], nextPageToken: 'p2' }),
      reply(200, { items: [{ id: 'e2' }] }),
    ])
    const events = await client.listEvents('team@group.calendar.google.com', {
      timeMin: '2026-12-11T00:00:00Z',
      timeMax: '2026-12-14T00:00:00Z',
    })
    expect(events.map((event) => event.id)).toEqual(['e1', 'e2'])
    const first = new URL(call(fetch, 0)[0])
    expect(first.pathname).toBe('/calendar/v3/calendars/team%40group.calendar.google.com/events')
    expect(Object.fromEntries(first.searchParams)).toEqual({
      timeMin: '2026-12-11T00:00:00Z',
      timeMax: '2026-12-14T00:00:00Z',
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '250',
    })
    expect(new URL(call(fetch, 1)[0]).searchParams.get('pageToken')).toBe('p2')
  })
```

- [ ] **Step 2: Write the failing busy tests** `src/lib/integrations/google-calendar/busy.test.ts`

```ts
// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { GoogleApiError, type CalendarEventEntry, type CalendarListEntry } from './client'
import { eventWindow, loadBusyEvents } from './busy'

const DATE = '2026-12-12'
/** UTC+1 in December. */
const BERLIN = 'Europe/Berlin'

function fakeClient(calendars: CalendarListEntry[], events: Record<string, CalendarEventEntry[] | Error>) {
  return {
    listCalendars: vi.fn(async () => calendars),
    listEvents: vi.fn(async (calendarId: string) => {
      const result = events[calendarId]
      if (result instanceof Error) throw result
      return result ?? []
    }),
  }
}

const timed = (id: string, start: string, end: string, extra: Partial<CalendarEventEntry> = {}): CalendarEventEntry => ({
  id,
  summary: id,
  start: { dateTime: start },
  end: { dateTime: end },
  ...extra,
})

const work: CalendarListEntry = { id: 'work', summary: 'Work', selected: true }

describe('eventWindow', () => {
  it('asks Google for a day either side in UTC', () => {
    expect(eventWindow(DATE)).toEqual({ timeMin: '2026-12-11T00:00:00Z', timeMax: '2026-12-14T00:00:00Z' })
  })
})

describe('loadBusyEvents', () => {
  it('reads only the calendars ticked as visible', async () => {
    const client = fakeClient(
      [work, { id: 'hidden', summary: 'Hidden', selected: false }, { id: 'unset', summary: 'Unset' }],
      { work: [timed('Standup', '2026-12-12T09:00:00+01:00', '2026-12-12T09:15:00+01:00')] }
    )
    const result = await loadBusyEvents(client, DATE, BERLIN)
    expect(client.listCalendars).toHaveBeenCalledWith()
    expect(client.listEvents).toHaveBeenCalledTimes(1)
    expect(client.listEvents).toHaveBeenCalledWith('work', eventWindow(DATE))
    expect(result).toEqual({
      events: [{ id: 'Standup', title: 'Standup', calendarTitle: 'Work', startMinutes: 540, endMinutes: 555 }],
      allDay: [],
    })
  })

  it('skips a calendar that answers 403 or 404 and throws other failures', async () => {
    const calendars = [
      { id: 'a', summary: 'A', selected: true },
      { id: 'b', summary: 'B', selected: true },
    ]
    const ok = [timed('Call', '2026-12-12T10:00:00+01:00', '2026-12-12T11:00:00+01:00')]
    await expect(
      loadBusyEvents(fakeClient(calendars, { a: new GoogleApiError(403, 'forbidden', 'No access'), b: ok }), DATE, BERLIN)
    ).resolves.toMatchObject({ events: [{ id: 'Call' }] })
    await expect(
      loadBusyEvents(fakeClient(calendars, { a: new GoogleApiError(404, 'notFound', 'Gone'), b: ok }), DATE, BERLIN)
    ).resolves.toMatchObject({ events: [{ id: 'Call' }] })
    await expect(
      loadBusyEvents(fakeClient(calendars, { a: new GoogleApiError(500, '', 'Backend error'), b: ok }), DATE, BERLIN)
    ).rejects.toMatchObject({ status: 500 })
  })

  it('leaves out LifeQuest events, cancelled, free and declined events', async () => {
    const at = (id: string, extra: Partial<CalendarEventEntry>) =>
      timed(id, '2026-12-12T12:00:00+01:00', '2026-12-12T13:00:00+01:00', extra)
    const client = fakeClient([work], {
      work: [
        at('own', { extendedProperties: { private: { lifequestBlockId: 'b1' } } }),
        at('cancelled', { status: 'cancelled' }),
        at('free', { transparency: 'transparent' }),
        at('declined', {
          attendees: [
            { self: false, responseStatus: 'accepted' },
            { self: true, responseStatus: 'declined' },
          ],
        }),
        at('kept', { attendees: [{ self: true, responseStatus: 'accepted' }] }),
      ],
    })
    expect((await loadBusyEvents(client, DATE, BERLIN)).events.map((event) => event.id)).toEqual(['kept'])
  })

  it('puts all-day events of the plan day in allDay', async () => {
    const client = fakeClient([work], {
      work: [
        { id: 'today', summary: 'Holiday', start: { date: '2026-12-12' }, end: { date: '2026-12-13' } },
        { id: 'trip', summary: 'Trip', start: { date: '2026-12-10' }, end: { date: '2026-12-14' } },
        { id: 'tomorrow', summary: 'Tomorrow', start: { date: '2026-12-13' }, end: { date: '2026-12-14' } },
        { id: 'yesterday', summary: 'Yesterday', start: { date: '2026-12-11' }, end: { date: '2026-12-12' } },
      ],
    })
    expect(await loadBusyEvents(client, DATE, BERLIN)).toEqual({
      events: [],
      allDay: [
        { id: 'today', title: 'Holiday' },
        { id: 'trip', title: 'Trip' },
      ],
    })
  })

  it('cuts events at both midnights of the plan day and drops those outside it', async () => {
    const client = fakeClient([work], {
      work: [
        timed('overnight-in', '2026-12-11T22:00:00Z', '2026-12-12T00:30:00Z'), // 23:00–01:30 in Berlin
        timed('overnight-out', '2026-12-12T22:30:00Z', '2026-12-13T01:00:00Z'), // 23:30–02:00 in Berlin
        timed('next-day', '2026-12-12T23:00:00Z', '2026-12-13T00:00:00Z'), // 00:00–01:00 on the 13th
        timed('day-before', '2026-12-11T10:00:00Z', '2026-12-11T11:00:00Z'),
      ],
    })
    expect((await loadBusyEvents(client, DATE, BERLIN)).events).toEqual([
      { id: 'overnight-in', title: 'overnight-in', calendarTitle: 'Work', startMinutes: 0, endMinutes: 90 },
      { id: 'overnight-out', title: 'overnight-out', calendarTitle: 'Work', startMinutes: 1410, endMinutes: 1440 },
    ])
  })

  it('converts times from the event offset to the profile timezone', async () => {
    const client = fakeClient([work], {
      work: [timed('NY call', '2026-12-12T09:00:00-05:00', '2026-12-12T10:00:00-05:00')],
    })
    expect((await loadBusyEvents(client, DATE, BERLIN)).events[0]).toMatchObject({ startMinutes: 900, endMinutes: 960 })
    expect((await loadBusyEvents(client, DATE, 'America/New_York')).events[0]).toMatchObject({
      startMinutes: 540,
      endMinutes: 600,
    })
  })

  it('names an untitled event "Busy", uses the calendar name, sorts by start and keeps a shared event once', async () => {
    const client = fakeClient(
      [
        { id: 'work', summary: 'work@example.com', summaryOverride: 'Work', selected: true },
        { id: 'team', summary: 'Team', selected: true },
      ],
      {
        work: [
          timed('late', '2026-12-12T15:00:00+01:00', '2026-12-12T16:00:00+01:00'),
          { ...timed('untitled', '2026-12-12T08:00:00+01:00', '2026-12-12T08:30:00+01:00'), summary: '  ' },
        ],
        team: [timed('late', '2026-12-12T15:00:00+01:00', '2026-12-12T16:00:00+01:00')],
      }
    )
    expect((await loadBusyEvents(client, DATE, BERLIN)).events).toEqual([
      { id: 'untitled', title: 'Busy', calendarTitle: 'Work', startMinutes: 480, endMinutes: 510 },
      { id: 'late', title: 'late', calendarTitle: 'Work', startMinutes: 900, endMinutes: 960 },
    ])
  })
})
```

- [ ] **Step 3: Run them to verify they fail**

Run: `npx vitest run src/lib/integrations/google-calendar/client.test.ts src/lib/integrations/google-calendar/busy.test.ts`
Expected: FAIL: `client.listEvents is not a function`, and `./busy` does not exist.

- [ ] **Step 4: Add `listEvents` to the client**

In `src/lib/integrations/google-calendar/client.ts`, after `interface CalendarListEntry`:

```ts
/** One event as the Calendar API returns it; only the fields the planner reads. */
export interface CalendarEventEntry {
  id: string
  status?: string
  summary?: string
  /** "transparent" when the event is marked as free. */
  transparency?: string
  /** `date` for an all-day event, `dateTime` (with offset) otherwise. */
  start?: { date?: string; dateTime?: string }
  end?: { date?: string; dateTime?: string }
  attendees?: { self?: boolean; responseStatus?: string }[]
  extendedProperties?: { private?: Record<string, string> }
}
```

and in the returned object, after `deleteEvent`:

```ts
    async listEvents(calendarId: string, window: { timeMin: string; timeMax: string }): Promise<CalendarEventEntry[]> {
      const events: CalendarEventEntry[] = []
      let pageToken: string | undefined
      do {
        const params = new URLSearchParams({
          timeMin: window.timeMin,
          timeMax: window.timeMax,
          singleEvents: 'true',
          orderBy: 'startTime',
          maxResults: '250',
        })
        if (pageToken) params.set('pageToken', pageToken)
        const page = await request<{ items?: CalendarEventEntry[]; nextPageToken?: string }>(
          'GET',
          `/calendars/${enc(calendarId)}/events?${params.toString()}`
        )
        events.push(...(page?.items ?? []))
        pageToken = page?.nextPageToken
      } while (pageToken)
      return events
    },
```

- [ ] **Step 5: Write `busy.ts`**

```ts
import 'server-only'

import { GoogleApiError, type CalendarClient, type CalendarEventEntry } from './client'
import type { AllDayEvent, BusyEvent } from './types'

const DAY_MINUTES = 24 * 60
/** The title shown for an event without one. */
export const UNTITLED_EVENT = 'Busy'
const FALLBACK_CALENDAR_TITLE = 'Google Calendar'

export interface DayEvents {
  events: BusyEvent[]
  allDay: AllDayEvent[]
}

function shiftDate(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + days)
  return day.toISOString().slice(0, 10)
}

/**
 * What Google is asked for: a day either side of the plan date in UTC, wide
 * enough for any offset (UTC-12 to UTC+14). Events are cut to the plan day
 * afterwards, in the profile timezone.
 */
export function eventWindow(date: string): { timeMin: string; timeMax: string } {
  return { timeMin: `${shiftDate(date, -1)}T00:00:00Z`, timeMax: `${shiftDate(date, 2)}T00:00:00Z` }
}

/** Minutes from 00:00 of `date` in `timeZone`; before that day is 0, after it 1440. */
function minutesOnDay(instant: Date, date: string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? ''
  const wallDate = `${part('year')}-${part('month')}-${part('day')}`
  if (wallDate < date) return 0
  if (wallDate > date) return DAY_MINUTES
  return Number(part('hour')) * 60 + Number(part('minute'))
}

/** Whether an event holds the admin's time. */
function blocksTime(event: CalendarEventEntry): boolean {
  if (event.extendedProperties?.private?.lifequestBlockId) return false // LifeQuest's own synced event
  if (event.status === 'cancelled') return false
  if (event.transparency === 'transparent') return false
  if (event.attendees?.some((attendee) => attendee.self && attendee.responseStatus === 'declined')) return false
  return true
}

/** One calendar's events on the plan day, split into timed and all-day ones. */
export function dayEvents(items: CalendarEventEntry[], calendarTitle: string, date: string, timeZone: string): DayEvents {
  const events: BusyEvent[] = []
  const allDay: AllDayEvent[] = []
  for (const event of items) {
    if (!event.id || !blocksTime(event)) continue
    const title = event.summary?.trim() || UNTITLED_EVENT

    if (event.start?.date) {
      // `end.date` is the day after the last day of the event.
      const endDate = event.end?.date ?? shiftDate(event.start.date, 1)
      if (event.start.date <= date && date < endDate) allDay.push({ id: event.id, title })
      continue
    }

    if (!event.start?.dateTime || !event.end?.dateTime) continue
    const start = new Date(event.start.dateTime)
    const end = new Date(event.end.dateTime)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue
    const startMinutes = minutesOnDay(start, date, timeZone)
    const endMinutes = minutesOnDay(end, date, timeZone)
    if (endMinutes <= startMinutes) continue
    events.push({ id: event.id, title, calendarTitle, startMinutes, endMinutes })
  }
  return { events, allDay }
}

/** An invitation appears in every calendar that holds it; keep the first. */
function uniqueById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>()
  return items.filter((item) => {
    if (seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

/**
 * The plan day's events from every calendar ticked as visible in Google.
 *
 * A calendar whose events cannot be read (403, 404) is left out; any other
 * failure is thrown for the route to answer. Nothing is stored.
 */
export async function loadBusyEvents(
  client: Pick<CalendarClient, 'listCalendars' | 'listEvents'>,
  date: string,
  timeZone: string
): Promise<DayEvents> {
  const calendars = (await client.listCalendars()).filter((calendar) => calendar.selected === true)
  const window = eventWindow(date)
  const perCalendar = await Promise.all(
    calendars.map(async (calendar) => {
      try {
        const title = calendar.summaryOverride || calendar.summary || FALLBACK_CALENDAR_TITLE
        return dayEvents(await client.listEvents(calendar.id, window), title, date, timeZone)
      } catch (error) {
        if (error instanceof GoogleApiError && (error.status === 403 || error.status === 404)) {
          return { events: [], allDay: [] }
        }
        throw error
      }
    })
  )
  const events = uniqueById(perCalendar.flatMap((result) => result.events)).sort(
    (a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes || a.title.localeCompare(b.title)
  )
  return { events, allDay: uniqueById(perCalendar.flatMap((result) => result.allDay)) }
}
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/lib/integrations/google-calendar/client.test.ts src/lib/integrations/google-calendar/busy.test.ts`
Expected: PASS (client: the Task 4 tests plus 1; busy: 8).

- [ ] **Step 7: Write the failing route tests** `src/app/api/integrations/google-calendar/events/route.test.ts`

```ts
// @vitest-environment node
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  store: {} as Record<string, ReturnType<typeof vi.fn>>,
  refreshAccessToken: vi.fn(),
  loadBusyEvents: vi.fn(),
  loadProfileTimeZone: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/admin-api', () => ({ authenticatedAdminApi: mocks.admin }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: () => ({}) }))
vi.mock('@/lib/integrations/crypto', () => ({
  encryptSecret: (plain: string) => `enc(${plain})`,
  decryptSecret: (stored: string) => {
    if (!/^enc\(.*\)$/.test(stored)) throw new Error('Unreadable stored secret.')
    return stored.slice(4, -1)
  },
  integrationsConfigured: () => true,
  INTEGRATIONS_NOT_CONFIGURED: 'Integrations are not configured on this server.',
}))
vi.mock('@/lib/integrations/google-calendar/store', () => ({ createCalendarStore: () => mocks.store }))
vi.mock('@/lib/integrations/google-calendar/oauth', async () => {
  const actual = await vi.importActual<typeof import('@/lib/integrations/google-calendar/oauth')>(
    '@/lib/integrations/google-calendar/oauth'
  )
  return { ...actual, refreshAccessToken: mocks.refreshAccessToken }
})
vi.mock('@/lib/integrations/google-calendar/busy', () => ({ loadBusyEvents: mocks.loadBusyEvents }))
vi.mock('@/lib/integrations/google-calendar/plans', () => ({ loadProfileTimeZone: mocks.loadProfileTimeZone }))

import { GoogleApiError } from '@/lib/integrations/google-calendar/client'
import { GoogleOAuthError } from '@/lib/integrations/google-calendar/oauth'
import { GET } from './route'

const APP = 'https://uselifequest.com'
const EXPIRED = 'Google Calendar access expired. Reconnect to continue.'
const connected = {
  id: 'c1',
  userId: 'u1',
  secretCiphertext: 'enc(refresh-1)',
  settings: { calendarId: 'cal', calendarTitle: 'Work' },
  status: 'connected',
  lastSyncedAt: null,
  lastError: null,
}
const day = {
  events: [{ id: 'e1', title: 'Standup', calendarTitle: 'Work', startMinutes: 600, endMinutes: 630 }],
  allDay: [{ id: 'e2', title: 'Holiday' }],
}

const makeStore = (connection: unknown) => ({
  getConnection: vi.fn(async () => connection),
  markBroken: vi.fn(async () => {}),
})
const get = (query: string) => GET(new NextRequest(`${APP}/api/integrations/google-calendar/events${query}`))

beforeEach(() => {
  vi.stubEnv('GOOGLE_CALENDAR_CLIENT_ID', 'client-id')
  vi.stubEnv('GOOGLE_CALENDAR_CLIENT_SECRET', 'client-secret')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', APP)
  mocks.admin.mockResolvedValue({ user: { id: 'u1' }, supabase: {} })
  mocks.store = makeStore(connected)
  mocks.refreshAccessToken.mockResolvedValue('access-1')
  mocks.loadProfileTimeZone.mockResolvedValue('Europe/Berlin')
  mocks.loadBusyEvents.mockResolvedValue(day)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe('GET /api/integrations/google-calendar/events', () => {
  it("returns the day's events in minutes and is not cached", async () => {
    const response = await get('?date=2026-12-12')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(day)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(mocks.loadProfileTimeZone).toHaveBeenCalledWith({}, 'u1')
    expect(mocks.loadBusyEvents).toHaveBeenCalledWith(
      expect.objectContaining({ listEvents: expect.any(Function) }),
      '2026-12-12',
      'Europe/Berlin'
    )
  })

  it('answers 204 while nothing is connected', async () => {
    mocks.store = makeStore(null)
    expect((await get('?date=2026-12-12')).status).toBe(204)
    mocks.store = makeStore({ ...connected, status: 'setup' })
    expect((await get('?date=2026-12-12')).status).toBe(204)
    expect(mocks.loadBusyEvents).not.toHaveBeenCalled()
  })

  it.each(['', '?date=12.12.2026', '?date=2026-02-30'])('answers 400 for the date in "%s"', async (query) => {
    const response = await get(query)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'Give the date as YYYY-MM-DD.' })
  })

  it('answers 409 and marks the connection broken when access expired', async () => {
    mocks.refreshAccessToken.mockRejectedValue(new GoogleOAuthError('invalid_grant', 'Token has been expired or revoked.'))
    const response = await get('?date=2026-12-12')
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: EXPIRED })
    expect(mocks.store.markBroken).toHaveBeenCalledWith('u1', EXPIRED)
  })

  it('answers 409 for a stored token that cannot be read', async () => {
    mocks.store = makeStore({ ...connected, secretCiphertext: 'garbage' })
    const response = await get('?date=2026-12-12')
    expect(response.status).toBe(409)
    expect(mocks.store.markBroken).toHaveBeenCalledWith('u1', "The saved Google access can't be read. Reconnect to continue.")
  })

  it('answers 502 when Google fails otherwise', async () => {
    mocks.loadBusyEvents.mockRejectedValue(new GoogleApiError(500, '', 'Backend error'))
    const response = await get('?date=2026-12-12')
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: 'Google Calendar: Backend error' })
  })

  it('answers 503 when Google Calendar is not configured', async () => {
    vi.stubEnv('GOOGLE_CALENDAR_CLIENT_SECRET', '')
    expect((await get('?date=2026-12-12')).status).toBe(503)
  })
})
```

- [ ] **Step 8: Run them to verify they fail**

Run: `npx vitest run src/app/api/integrations/google-calendar/events/route.test.ts`
Expected: FAIL, because `./route` does not exist.

- [ ] **Step 9: Write the route** `src/app/api/integrations/google-calendar/events/route.ts`

```ts
import type { NextRequest } from 'next/server'
import { loadBusyEvents } from '@/lib/integrations/google-calendar/busy'
import { loadProfileTimeZone } from '@/lib/integrations/google-calendar/plans'
import {
  calendarClientFor,
  calendarFailure,
  calendarJson,
  calendarRouteContext,
} from '@/lib/integrations/google-calendar/route-context'

const BAD_DATE = 'Give the date as YYYY-MM-DD.'

function validDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

/**
 * The plan day's events from the admin's visible Google calendars, for /plan
 * to show as fixed blocks. Read on each request and never stored.
 */
export async function GET(request: NextRequest) {
  const context = await calendarRouteContext()
  if (context.response) return context.response

  const date = request.nextUrl.searchParams.get('date')
  if (!validDate(date)) return calendarJson({ error: BAD_DATE }, 400)

  const connection = await context.store.getConnection(context.user.id)
  if (!connection || connection.status !== 'connected') return new Response(null, { status: 204 })

  const access = await calendarClientFor(context, connection)
  if (access.response) return access.response
  try {
    const timeZone = await loadProfileTimeZone(context.supabase, context.user.id)
    return calendarJson(await loadBusyEvents(access.client, date, timeZone))
  } catch (error) {
    return calendarFailure(context.store, context.user.id, error)
  }
}
```

- [ ] **Step 10: Run the tests**

Run: `npx vitest run src/app/api/integrations/google-calendar/events/route.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 11: Document the route**

In `docs/backend/api.md`, after the `### PUT /api/integrations/google-calendar/calendar` section:

```markdown
### `GET /api/integrations/google-calendar/events?date=YYYY-MM-DD`

The plan day's events for `/plan`, which shows them as fixed blocks ([Calendar events on the timeline](../features/google-calendar-sync.md#calendar-events-on-the-timeline)). Returns `{ "events": [{ "id", "title", "calendarTitle", "startMinutes", "endMinutes" }], "allDay": [{ "id", "title" }] }`. Minutes count from 00:00 of the date in the profile timezone (`profiles.timezone`, `UTC` when empty), from `0` to `1440`; an event crossing midnight is cut at it. Built by `loadBusyEvents` in `src/lib/integrations/google-calendar/busy.ts` from every calendar ticked as visible in Google (`selected: true`). Calendars answering `403` or `404` are skipped. Left out: LifeQuest's own synced events, cancelled events, events marked free and events the admin declined. An untitled event is "Busy". Nothing is stored. `204` with no body when the connection is missing or not `connected`; `400` `Give the date as YYYY-MM-DD.`; `409` when access expired or the token can't be read (the connection is set to `error`); `502` for another Google failure.
```

In `docs/routes.md`, after the `PUT /api/integrations/google-calendar/calendar` row:

```markdown
| `GET /api/integrations/google-calendar/events` | Trusted admin | The plan day's Google events, shown as fixed blocks on `/plan` |
```

- [ ] **Step 12: Commit**

```bash
git add src/lib/integrations/google-calendar/client.ts src/lib/integrations/google-calendar/client.test.ts src/lib/integrations/google-calendar/busy.ts src/lib/integrations/google-calendar/busy.test.ts src/app/api/integrations/google-calendar/events docs/backend/api.md docs/routes.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(google-calendar): read the plan day's events from visible calendars

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Fixed spans in the plan helpers

**Files:**
- Modify: `src/lib/today-plan.ts`
- Test: `src/lib/today-plan.test.ts`

**Interfaces:**
- Consumes: nothing new. `BusyEvent` (Task 2) is structurally a `FixedSpan`, so the planner passes the events as they come.
- Produces (all in `src/lib/today-plan.ts`):
  - `interface FixedSpan { id: string; title: string; startMinutes: number; endMinutes: number; calendarTitle?: string }` (minutes 0..1440)
  - `fixedSpanTime(minutes: number): string` (`1440` → `"24:00"`)
  - `fixedOverlapping(fixed: readonly FixedSpan[], startMinutes: number, endMinutes: number): FixedSpan[]`
  - `describeFixedOverlap(span: FixedSpan): string` → `Overlaps calendar event “<title>” (<start>–<end>).`
  - `clampMoveToFixed(originStart: number, duration: number, nextStart: number, fixed: readonly FixedSpan[]): number`
  - `clampResizeToFixed(originStart: number, originEnd: number, nextEnd: number, fixed: readonly FixedSpan[]): number`
  - a trailing optional `fixed: readonly FixedSpan[] = []` on `timelineWindow`, `findTimelineGaps`, `timelineSegments`, `applyBlockTimeChange`, `resolveOverlaps`, `occupiedSpans`, `firstFreeStart`, `findTodayPlanBlockProblems`
  - `TodayPlanBlockProblems.fixedOverlapBlockIds: string[]`

Rules:
- Without fixed spans (or with `[]`) every helper returns exactly what it returns today. The existing tests in `today-plan.test.ts` must pass unchanged; the journal's Day planner field and plans without a connection are not affected. `calculateTodayPlanCapacity` keeps calling `occupiedSpans(blocks)` without spans.
- The drag clamp lives in `clampMoveToFixed` / `clampResizeToFixed`, which `PlanTimeline` calls (Task 13). `applyBlockTimeChange` does **not** clamp the edited block, because a time typed in the dialog may jump past an event on purpose; the dialog stops an overlap by disabling Apply (Task 14). It only pushes tail blocks.
- An event the moved block already overlapped when the gesture began does not hold it, so a block placed on an event before the events loaded can still be dragged off it.

- [ ] **Step 1: Write the failing tests**

In `src/lib/today-plan.test.ts`, add to the import list from `@/lib/today-plan`: `clampMoveToFixed`, `clampResizeToFixed`, `describeFixedOverlap`, `fixedOverlapping`, `occupiedSpans`, `timeToMinutes`, `type FixedSpan` (skip any already imported). Then add at the end of the file:

```ts
describe("fixed spans (calendar events)", () => {
  const block = (id: string, start: string, end: string): DayPlanBlock => ({
    id,
    title: id,
    start_time: start,
    end_time: end,
    category: "deep_work",
  });
  const span = (id: string, start: string, end: string): FixedSpan => ({
    id,
    title: id,
    startMinutes: timeToMinutes(start),
    endMinutes: end === "24:00" ? 24 * 60 : timeToMinutes(end),
  });
  const times = (blocks: DayPlanBlock[]) =>
    Object.fromEntries(blocks.map((item) => [item.id, `${item.start_time}-${item.end_time}`]));

  it("leaves every helper as it was without fixed spans", () => {
    const day = [block("a", "08:00", "09:00"), block("b", "08:30", "10:00"), block("c", "11:00", "12:00")];
    expect(occupiedSpans(day, [])).toEqual(occupiedSpans(day));
    expect(findTimelineGaps(day, 480, 1080, [])).toEqual(findTimelineGaps(day, 480, 1080));
    expect(timelineSegments(day, 0, 1440, () => false, [])).toEqual(timelineSegments(day, 0, 1440));
    expect(timelineWindow(day, "09:00", "17:00", [])).toEqual(timelineWindow(day, "09:00", "17:00"));
    expect(firstFreeStart(day, 480, 60, [])).toBe(firstFreeStart(day, 480, 60));
    expect(resolveOverlaps(day, [])).toEqual(resolveOverlaps(day));
    expect(applyBlockTimeChange(day, "a", { end_time: "09:30" }, [])).toEqual(
      applyBlockTimeChange(day, "a", { end_time: "09:30" })
    );
    expect(findTodayPlanBlockProblems(day)).toEqual({
      invalidBlockIds: [],
      overlappingBlockIds: ["a", "b"],
      fixedOverlapBlockIds: [],
    });
    expect(clampMoveToFixed(480, 60, 600, [])).toBe(600);
    expect(clampResizeToFixed(480, 540, 600, [])).toBe(600);
  });

  it("names the event a span runs into", () => {
    const fixed = [span("Lunch", "12:00", "13:00"), span("Standup", "10:00", "10:30")];
    expect(fixedOverlapping(fixed, 600, 615).map((item) => item.id)).toEqual(["Standup"]);
    // Touching edges are not an overlap.
    expect(fixedOverlapping(fixed, 630, 720)).toEqual([]);
    expect(fixedOverlapping(fixed, 540, 800).map((item) => item.id)).toEqual(["Standup", "Lunch"]);
    expect(describeFixedOverlap(fixed[1])).toBe("Overlaps calendar event “Standup” (10:00–10:30).");
    expect(describeFixedOverlap(span("Late", "23:30", "24:00"))).toBe(
      "Overlaps calendar event “Late” (23:30–24:00)."
    );
  });

  it("stops a moved block at the edge of the event in its way, from either side", () => {
    const fixed = [span("Standup", "10:00", "10:30")];
    // From above: a 60-minute block at 08:00 dragged to 09:40 stops ending at 10:00.
    expect(clampMoveToFixed(480, 60, 580, fixed)).toBe(540);
    // From below: a block at 11:00 dragged to 10:15 stops starting at 10:30.
    expect(clampMoveToFixed(660, 60, 615, fixed)).toBe(630);
    // Short of the event nothing changes.
    expect(clampMoveToFixed(480, 60, 520, fixed)).toBe(520);
    // An event the block already sat on does not hold it.
    expect(clampMoveToFixed(590, 30, 700, fixed)).toBe(700);
  });

  it("stops a block being lengthened at the next event", () => {
    const fixed = [span("Standup", "10:00", "10:30")];
    expect(clampResizeToFixed(480, 540, 660, fixed)).toBe(600);
    expect(clampResizeToFixed(480, 540, 570, fixed)).toBe(570);
    // Shortening is never held.
    expect(clampResizeToFixed(480, 540, 500, fixed)).toBe(500);
  });

  it("carries later blocks past an event they would land on", () => {
    const fixed = [span("Standup", "10:00", "10:30")];
    const day = [block("a", "08:00", "09:00"), block("b", "09:00", "09:45"), block("c", "09:50", "10:00")];
    // a grows by 30 minutes: b would be 09:30–10:15 (on the event), c 10:20–10:30.
    expect(times(applyBlockTimeChange(day, "a", { end_time: "09:30" }, fixed))).toEqual({
      a: "08:00-09:30",
      b: "10:30-11:15",
      c: "11:15-11:25",
    });
  });

  it("does not clamp the edited block itself", () => {
    const fixed = [span("Standup", "10:00", "10:30")];
    expect(
      times(applyBlockTimeChange([block("a", "08:00", "09:00")], "a", { start_time: "10:00", end_time: "11:00" }, fixed))
    ).toEqual({ a: "10:00-11:00" });
  });

  it("keeps a pushed block inside the day", () => {
    const fixed = [span("Late", "23:00", "24:00")];
    const day = [block("a", "20:00", "21:00"), block("b", "22:00", "22:50")];
    // b would be 22:30–23:20; past the event there is no room, so it ends at 23:59 (and stays flagged).
    expect(times(applyBlockTimeChange(day, "a", { end_time: "21:30" }, fixed))).toEqual({
      a: "20:00-21:30",
      b: "23:09-23:59",
    });
  });

  it("spaces blocks out around events", () => {
    const fixed = [span("Standup", "09:30", "10:30")];
    const day = [block("a", "08:00", "09:00"), block("b", "09:15", "10:00"), block("c", "11:00", "11:45")];
    expect(times(resolveOverlaps(day, fixed))).toEqual({
      a: "08:00-09:00",
      b: "10:45-11:30",
      c: "11:45-12:30",
    });
  });

  it("leaves a block on an event that runs to midnight where it is", () => {
    const fixed = [span("Late", "23:00", "24:00")];
    expect(times(resolveOverlaps([block("a", "23:15", "23:45")], fixed))).toEqual({ a: "23:15-23:45" });
  });

  it("finds free time around blocks and events", () => {
    const fixed = [span("Standup", "09:00", "09:30")];
    expect(firstFreeStart([block("a", "08:00", "09:00")], 480, 60, fixed)).toBe(570);
    expect(firstFreeStart([], 480, 30, fixed)).toBe(480);
    expect(firstFreeStart([], 23 * 60, 30, [span("Late", "23:00", "24:00")])).toBeNull();
  });

  it("reports blocks on an event apart from overlaps between blocks", () => {
    const fixed = [span("Standup", "10:00", "10:30")];
    const day = [block("a", "09:30", "10:15"), block("b", "11:00", "12:00"), block("bad", "13:00", "12:00")];
    expect(findTodayPlanBlockProblems(day, fixed)).toEqual({
      invalidBlockIds: ["bad"],
      overlappingBlockIds: [],
      fixedOverlapBlockIds: ["a"],
    });
  });

  it("counts events as busy time on the timeline", () => {
    const fixed = [span("Standup", "10:00", "10:30")];
    const day = [block("a", "08:00", "09:00")];
    expect(findTimelineGaps(day, 480, 720, fixed)).toEqual([
      { startMinutes: 540, endMinutes: 600 },
      { startMinutes: 630, endMinutes: 720 },
    ]);
    // Without the event, 09:00–14:00 would fold as one free stretch.
    const folded = timelineSegments(day, 480, 840, () => false, fixed).filter((segment) => segment.collapsed);
    expect(folded.map((segment) => [segment.startMinutes, segment.endMinutes])).toEqual([[630, 840]]);
    expect(timelineWindow([], "09:00", "17:00", [span("Early", "07:15", "07:45")])).toEqual({
      startMinutes: 420,
      endMinutes: 1020,
    });
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/lib/today-plan.test.ts`
Expected: FAIL: the new names are not exported, and `findTodayPlanBlockProblems` has no `fixedOverlapBlockIds`. The existing tests still pass.

- [ ] **Step 3: Add the span type and its helpers**

In `src/lib/today-plan.ts`, extend the problems interface (line 146):

```ts
export interface TodayPlanBlockProblems {
  invalidBlockIds: string[];
  overlappingBlockIds: string[];
  /** Valid blocks that share minutes with a calendar event (a fixed span). */
  fixedOverlapBlockIds: string[];
}
```

After `byStartTime` (line 393), add:

```ts
/**
 * Time a calendar already holds, which no block may cover: a Google event
 * on /plan. Minutes from 00:00 of the plan day, 0 to 1440.
 */
export interface FixedSpan {
  id: string;
  title: string;
  startMinutes: number;
  endMinutes: number;
  calendarTitle?: string;
}

/** "HH:mm" for a fixed span's edge; an event running to midnight ends at "24:00". */
export function fixedSpanTime(minutes: number): string {
  return minutes >= 24 * 60 ? "24:00" : minutesToTime(minutes);
}

/** The fixed spans that share minutes with a span, earliest first. Touching edges do not count. */
export function fixedOverlapping(
  fixed: readonly FixedSpan[],
  startMinutes: number,
  endMinutes: number
): FixedSpan[] {
  return fixed
    .filter((span) => span.startMinutes < endMinutes && span.endMinutes > startMinutes)
    .sort((a, b) => a.startMinutes - b.startMinutes);
}

/** The message a dialog shows at the field whose time lies on an event. */
export function describeFixedOverlap(span: FixedSpan): string {
  return `Overlaps calendar event “${span.title}” (${fixedSpanTime(span.startMinutes)}–${fixedSpanTime(span.endMinutes)}).`;
}

/** Spans the block did not already overlap where the gesture began. */
function spansClearOf(fixed: readonly FixedSpan[], originStart: number, originEnd: number) {
  return fixed.filter((span) => !(span.startMinutes < originEnd && span.endMinutes > originStart));
}

/**
 * Where a block being dragged or arrow-moved may start.
 *
 * It stops at the edge of the first event in its way, on the side it came
 * from: moving later it ends where the event begins, moving earlier it
 * starts where the event ends. Events it already overlapped when the move
 * began do not hold it, so it can still be moved off one.
 */
export function clampMoveToFixed(
  originStart: number,
  duration: number,
  nextStart: number,
  fixed: readonly FixedSpan[]
): number {
  const clear = spansClearOf(fixed, originStart, originStart + duration);
  if (nextStart > originStart) {
    const ahead = clear
      .filter((span) => span.startMinutes >= originStart + duration)
      .sort((a, b) => a.startMinutes - b.startMinutes)[0];
    if (ahead && nextStart + duration > ahead.startMinutes) return ahead.startMinutes - duration;
  } else if (nextStart < originStart) {
    const behind = clear
      .filter((span) => span.endMinutes <= originStart)
      .sort((a, b) => b.endMinutes - a.endMinutes)[0];
    if (behind && nextStart < behind.endMinutes) return behind.endMinutes;
  }
  return nextStart;
}

/** Where a block being lengthened may end: at the latest where the next event begins. */
export function clampResizeToFixed(
  originStart: number,
  originEnd: number,
  nextEnd: number,
  fixed: readonly FixedSpan[]
): number {
  const ahead = spansClearOf(fixed, originStart, originEnd)
    .filter((span) => span.startMinutes >= originEnd)
    .sort((a, b) => a.startMinutes - b.startMinutes)[0];
  return ahead && nextEnd > ahead.startMinutes ? ahead.startMinutes : nextEnd;
}
```

- [ ] **Step 4: Let the layout helpers count fixed spans as busy**

`timelineWindow`: add the parameter and, after the loop over `blocks`, the spans:

```ts
export function timelineWindow(
  blocks: DayPlanBlock[],
  dayStart: string,
  dayEnd: string,
  fixed: readonly FixedSpan[] = []
): { startMinutes: number; endMinutes: number } {
  // ... unchanged down to the end of `for (const block of blocks) { ... }`
  for (const span of fixed) {
    starts.push(span.startMinutes);
    ends.push(span.endMinutes);
  }
  // ... unchanged from `if (starts.length === 0 || ends.length === 0)`
}
```

`findTimelineGaps`: add the parameter and put the spans into `placed` before sorting:

```ts
export function findTimelineGaps(
  blocks: DayPlanBlock[],
  windowStart: number,
  windowEnd: number,
  fixed: readonly FixedSpan[] = []
): TimelineGap[] {
  const placed = blocks
    .map((block) => ({
      start: timeToMinutes(block.start_time),
      end: timeToMinutes(block.end_time),
    }))
    .concat(fixed.map((span) => ({ start: span.startMinutes, end: span.endMinutes })))
    .filter(
      (span) =>
        Number.isFinite(span.start) &&
        Number.isFinite(span.end) &&
        span.end > span.start
    )
    .sort((a, b) => a.start - b.start);
  // ... the rest unchanged
}
```

`timelineSegments`: add `fixed: readonly FixedSpan[] = []` after `isExpanded` and pass it on: `findTimelineGaps(blocks, windowStart, windowEnd, fixed)`.

`occupiedSpans`: add the parameter and the spans before sorting:

```ts
export function occupiedSpans(
  blocks: DayPlanBlock[],
  fixed: readonly FixedSpan[] = []
): { startMinutes: number; endMinutes: number }[] {
  const spans = blocks
    .filter((block) => blockDurationMinutes(block) > 0)
    .map((block) => ({
      startMinutes: timeToMinutes(block.start_time),
      endMinutes: timeToMinutes(block.end_time),
    }))
    .concat(
      fixed
        .filter((span) => span.endMinutes > span.startMinutes)
        .map((span) => ({ startMinutes: span.startMinutes, endMinutes: span.endMinutes }))
    )
    .sort((a, b) => a.startMinutes - b.startMinutes);
  // ... the merge loop unchanged
}
```

`firstFreeStart`: add `fixed: readonly FixedSpan[] = []` and loop over `occupiedSpans(blocks, fixed)`.

- [ ] **Step 5: Push tail blocks past fixed spans in `applyBlockTimeChange`**

Add `fixed: readonly FixedSpan[] = []` as the fourth parameter. Keep the function as it is up to the computed `shift`; replace the final `return blocks.map(...)` with:

```ts
  const shiftedIds = new Set(tail.map((block) => block.id));
  const shifted = blocks.map((block) => {
    if (block.id === id) return edited;
    if (!shiftedIds.has(block.id)) return block;
    return {
      ...block,
      start_time: minutesToTime(timeToMinutes(block.start_time) + shift),
      end_time: minutesToTime(timeToMinutes(block.end_time) + shift),
    };
  });
  return fixed.length === 0 ? shifted : pushTailPastFixed(shifted, shiftedIds, fixed);
}

/**
 * After the rigid shift: a tail block that landed on a fixed span starts
 * where the span ends, and every later tail block is pushed past the block
 * before it, keeping order and lengths. A block that would then run past
 * the end of the day is pulled back to end at 23:59; the overlap that may
 * leave is flagged by findTodayPlanBlockProblems.
 */
function pushTailPastFixed(
  blocks: DayPlanBlock[],
  tailIds: Set<string>,
  fixed: readonly FixedSpan[]
): DayPlanBlock[] {
  const moved = new Map<string, DayPlanBlock>();
  let pushedEnd: number | null = null;
  for (const block of blocks.filter((item) => tailIds.has(item.id)).sort(byStartTime)) {
    const originalStart = timeToMinutes(block.start_time);
    const duration = timeToMinutes(block.end_time) - originalStart;
    let start = originalStart;
    if (pushedEnd !== null && start < pushedEnd) start = pushedEnd;
    for (
      let span = fixedOverlapping(fixed, start, start + duration)[0];
      span;
      span = fixedOverlapping(fixed, start, start + duration)[0]
    ) {
      start = span.endMinutes; // always later than `start`, so the loop ends
    }
    start = Math.min(start, END_OF_DAY_MINUTES - duration);
    if (start !== originalStart) {
      moved.set(block.id, {
        ...block,
        start_time: minutesToTime(start),
        end_time: minutesToTime(start + duration),
      });
    }
    if (pushedEnd !== null || start !== originalStart) pushedEnd = start + duration;
  }
  return blocks.map((block) => moved.get(block.id) ?? block);
}
```

The early returns (`applyEditOnly`) stay as they are: when the tail does not move, nothing is pushed.

- [ ] **Step 6: Space blocks around fixed spans in `resolveOverlaps`**

```ts
export function resolveOverlaps(
  blocks: DayPlanBlock[],
  fixed: readonly FixedSpan[] = []
): DayPlanBlock[] {
  const ordered = blocks.slice().sort(byStartTime);
  const resolved = new Map<string, DayPlanBlock>();
  let previousEnd: number | null = null;

  for (const block of ordered) {
    const start = timeToMinutes(block.start_time);
    const end = timeToMinutes(block.end_time);

    // An invalid block has no duration to preserve, so it cannot be placed;
    // it stays put and stays flagged.
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      resolved.set(block.id, block);
      continue;
    }

    const duration = end - start;
    let nextStart = start;
    if (previousEnd !== null && start < previousEnd) nextStart = nextGridStart(previousEnd);
    // Past every fixed span in the way, to the next grid start after it. A
    // span with no room after it (one running to midnight) leaves the block
    // where it is, still flagged.
    for (
      let span = fixedOverlapping(fixed, nextStart, nextStart + duration)[0];
      span;
      span = fixedOverlapping(fixed, nextStart, nextStart + duration)[0]
    ) {
      const after = nextGridStart(span.endMinutes);
      if (after <= nextStart || after + duration > END_OF_DAY_MINUTES) break;
      nextStart = after;
    }

    if (nextStart !== start) {
      const nextEnd = Math.min(nextStart + duration, END_OF_DAY_MINUTES);
      resolved.set(block.id, {
        ...block,
        start_time: minutesToTime(nextStart),
        end_time: minutesToTime(nextEnd),
      });
      previousEnd = nextEnd;
      continue;
    }

    resolved.set(block.id, block);
    previousEnd = end;
  }

  return blocks.map((block) => resolved.get(block.id) ?? block);
}
```

Without spans the loop never runs, so a block moves exactly when it did before (`start < previousEnd`) and to the same place.

- [ ] **Step 7: Report blocks on fixed spans**

In `findTodayPlanBlockProblems`, add the parameter and the new list:

```ts
export function findTodayPlanBlockProblems(
  blocks: DayPlanBlock[],
  fixed: readonly FixedSpan[] = []
): TodayPlanBlockProblems {
  // ... unchanged down to the end of the overlap loop
  const fixedOverlapBlockIds = valid
    .filter(
      (block) =>
        fixedOverlapping(fixed, timeToMinutes(block.start_time), timeToMinutes(block.end_time)).length > 0
    )
    .map((block) => block.id);

  return {
    invalidBlockIds,
    overlappingBlockIds: Array.from(overlapping),
    fixedOverlapBlockIds,
  };
}
```

- [ ] **Step 8: Run the tests and the type check**

Run: `npx vitest run src/lib/today-plan.test.ts && npx tsc --noEmit -p .`
Expected: PASS (the existing tests unchanged plus 13 new ones); tsc clean.

- [ ] **Step 9: Commit**

```bash
git add src/lib/today-plan.ts src/lib/today-plan.test.ts
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(plan): optional fixed spans in the overlap and layout helpers

Without spans every helper behaves as before.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 13: Calendar events on the timeline

**Files:**
- Modify: `src/components/planning/PlanTimeline.tsx`
- Create: `src/components/planning/PlanTimeline.test.tsx` (the file in `src/components/jarvis/` tests a different component)

**Interfaces:**
- Consumes (Task 12): `FixedSpan`, `fixedSpanTime`, `clampMoveToFixed`, `clampResizeToFixed`, and the `fixed` parameter of `timelineWindow`, `findTimelineGaps`, `timelineSegments`, `applyBlockTimeChange`.
- Produces: two optional `PlanTimeline` props, `fixedEvents?: FixedSpan[]` and `allDayEvents?: { id: string; title: string }[]`. Without them the timeline is unchanged.

Behaviour (from the spec):
- An event is drawn in the block column at its true height: dashed border, muted fill with diagonal stripes, a calendar icon, title and times, and the calendar title (else "Google Calendar") as the second line from 40 minutes up.
- It is a list item named "Calendar event: <title>, <start>–<end>. Can't be changed here.", not focusable, not draggable, with no resize bar, and it ignores taps (`pointer-events-none`).
- All-day events are chips above the day: "All day: <title>".
- Free time ("+ 45m free", the gap buttons, Compact view folding) leaves events out.
- Dragging or arrow-moving a block stops at an event (`clampMoveToFixed`); lengthening stops at the next one (`clampResizeToFixed`). Later blocks carried along jump past events (`applyBlockTimeChange` with the spans).

The planner documentation for this lands with the wiring in Task 15, since nothing passes the props before then.

- [ ] **Step 1: Write the failing tests** `src/components/planning/PlanTimeline.test.tsx`

```tsx
import type { ComponentProps } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlanTimeline } from "@/components/planning/PlanTimeline";
import type { DayPlanBlock } from "@/lib/types";

const write: DayPlanBlock = {
  id: "a",
  title: "Write",
  start_time: "08:00",
  end_time: "09:00",
  category: "deep_work",
};
const standup = { id: "e1", title: "Standup", calendarTitle: "Work", startMinutes: 600, endMinutes: 630 };

function renderTimeline(props: Partial<ComponentProps<typeof PlanTimeline>> = {}) {
  const onChange = vi.fn();
  const onSelect = vi.fn();
  render(
    <PlanTimeline
      blocks={[write]}
      dayStart="08:00"
      dayEnd="18:00"
      invalidBlockIds={[]}
      overlappingBlockIds={[]}
      selectedId={null}
      onSelect={onSelect}
      onChange={onChange}
      onCreateBlock={vi.fn()}
      fixedEvents={[standup]}
      {...props}
    />
  );
  return { onChange, onSelect };
}

const lastDay = (onChange: ReturnType<typeof vi.fn>) => onChange.mock.calls.at(-1)?.[0] as DayPlanBlock[];

afterEach(cleanup);

describe("PlanTimeline calendar events", () => {
  it("draws an event as a fixed list item that cannot be focused, dragged or opened", () => {
    const { onChange, onSelect } = renderTimeline();
    const event = screen.getByRole("listitem", {
      name: "Calendar event: Standup, 10:00–10:30. Can't be changed here.",
    });
    expect(event.getAttribute("tabindex")).toBeNull();
    expect(event.querySelector("[data-slot='resize-handle']")).toBeNull();
    expect(screen.queryByRole("button", { name: /Standup/ })).toBeNull();
    fireEvent.pointerDown(event, { button: 0, pointerId: 1, clientY: 0 });
    fireEvent.click(event);
    expect(onChange).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("shows all-day events as chips", () => {
    renderTimeline({ allDayEvents: [{ id: "h", title: "Holiday" }] });
    expect(screen.getByText("All day: Holiday")).toBeTruthy();
  });

  it("leaves events out of free time", () => {
    renderTimeline();
    expect(screen.getByRole("button", { name: "Add something between 09:00 and 10:00" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add something between 10:30 and 18:00" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add something between 09:00 and 18:00" })).toBeNull();
  });

  it("stops a dragged block at an event", () => {
    const { onChange } = renderTimeline();
    const block = screen.getByRole("button", { name: "Write, 08:00 to 09:00" });
    // jsdom does not implement pointer capture.
    block.setPointerCapture = () => {};
    fireEvent.pointerDown(block, { button: 0, pointerId: 1, clientY: 100 });
    // 120px is 100 minutes (09:40), but the event at 10:00 holds the block at 09:00–10:00.
    fireEvent.pointerMove(block, { pointerId: 1, clientY: 220 });
    expect(lastDay(onChange)[0]).toMatchObject({ start_time: "09:00", end_time: "10:00" });
    fireEvent.pointerUp(block, { pointerId: 1, clientY: 220 });
  });

  it("stops a block moved or lengthened with the keyboard at an event", () => {
    const { onChange } = renderTimeline({ blocks: [{ ...write, start_time: "09:00", end_time: "10:00" }] });
    const block = screen.getByRole("button", { name: "Write, 09:00 to 10:00" });
    fireEvent.keyDown(block, { key: "ArrowDown" });
    expect(lastDay(onChange)[0]).toMatchObject({ start_time: "09:00", end_time: "10:00" });
    fireEvent.keyDown(block, { key: "ArrowDown", shiftKey: true });
    expect(lastDay(onChange)[0]).toMatchObject({ start_time: "09:00", end_time: "10:00" });
    fireEvent.keyDown(block, { key: "ArrowUp" });
    expect(lastDay(onChange)[0]).toMatchObject({ start_time: "08:55", end_time: "09:55" });
  });

  it("draws no events and no chips without the props", () => {
    renderTimeline({ fixedEvents: undefined });
    expect(screen.queryByRole("list", { name: "Calendar events" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add something between 09:00 and 18:00" })).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/components/planning/PlanTimeline.test.tsx`
Expected: FAIL: no "Calendar event" list item, no chip, the free-time buttons span the event, and the drag ends at 09:40.

- [ ] **Step 3: Add the props and pass the spans to the layout helpers**

In `src/components/planning/PlanTimeline.tsx`:

- import `CalendarDays` next to `ChevronDown, Plus` from `lucide-react`;
- add `clampMoveToFixed`, `clampResizeToFixed`, `fixedSpanTime` and `type FixedSpan` to the `@/lib/today-plan` import;
- add to `PlanTimelineProps`:

```ts
  /**
   * Time other calendars hold (the admin's Google events). Drawn in the
   * column, never moved, and a drag stops at them.
   */
  fixedEvents?: FixedSpan[];
  /** All-day calendar events, shown as chips above the day. */
  allDayEvents?: { id: string; title: string }[];
```

- below `LABELLED_GAP_MINUTES`, add:

```ts
const NO_FIXED: FixedSpan[] = [];
const NO_ALL_DAY: { id: string; title: string }[] = [];

/** Diagonal stripes for time another calendar holds. */
const FIXED_HATCH =
  "repeating-linear-gradient(135deg, color-mix(in oklab, var(--muted-foreground) 14%, transparent) 0 2px, transparent 2px 8px)";
```

- destructure `fixedEvents = NO_FIXED, allDayEvents = NO_ALL_DAY` in `PlanTimeline(...)`;
- pass the spans on:

```ts
  const { startMinutes, endMinutes } = timelineWindow(blocks, dayStart, dayEnd, fixedEvents);
  const gaps = findTimelineGaps(blocks, startMinutes, endMinutes, fixedEvents);
  // ...
  const segments =
    dragOrigin?.segments ??
    timelineSegments(
      blocks,
      startMinutes,
      endMinutes,
      (gapStart) => showFullDay || expanded.has(gapStart),
      fixedEvents
    );
```

- [ ] **Step 4: Clamp drags and arrow keys**

Replace `moveDrag`'s body after the guard with:

```ts
    if (drag.mode === "move") {
      const duration = drag.originEnd - drag.originStart;
      const wanted = Math.min(
        Math.max(draggedMinute(drag, drag.originStart, event.clientY), 0),
        24 * 60 - 1 - duration
      );
      // A block stops at a calendar event instead of sliding over it.
      const nextStart = clampMoveToFixed(drag.originStart, duration, wanted, fixedEvents);
      if (nextStart !== drag.originStart) movedRef.current = true;
      onChange(
        applyBlockTimeChange(
          drag.blocks,
          drag.id,
          {
            start_time: minutesToTime(nextStart),
            end_time: minutesToTime(nextStart + duration),
          },
          fixedEvents
        )
      );
      return;
    }

    const wantedEnd = Math.min(
      Math.max(
        draggedMinute(drag, drag.originEnd, event.clientY),
        drag.originStart + MIN_BLOCK_MINUTES
      ),
      24 * 60 - 1
    );
    const nextEnd = clampResizeToFixed(drag.originStart, drag.originEnd, wantedEnd, fixedEvents);
    if (nextEnd !== drag.originEnd) movedRef.current = true;
    onChange(
      applyBlockTimeChange(drag.blocks, drag.id, { end_time: minutesToTime(nextEnd) }, fixedEvents)
    );
```

In `handleKeyDown`, replace the two arrow branches (from `if (event.shiftKey) {` to the end of the function) with:

```ts
    if (event.shiftKey) {
      const wantedEnd = Math.min(
        Math.max(end + step, start + MIN_BLOCK_MINUTES),
        24 * 60 - 1
      );
      onChange(
        applyBlockTimeChange(
          blocks,
          block.id,
          { end_time: minutesToTime(clampResizeToFixed(start, end, wantedEnd, fixedEvents)) },
          fixedEvents
        )
      );
      return;
    }

    const duration = end - start;
    const wanted = Math.min(
      Math.max(start + step, 0),
      24 * 60 - 1 - duration
    );
    const nextStart = clampMoveToFixed(start, duration, wanted, fixedEvents);
    onChange(
      applyBlockTimeChange(
        blocks,
        block.id,
        {
          start_time: minutesToTime(nextStart),
          end_time: minutesToTime(nextStart + duration),
        },
        fixedEvents
      )
    );
```

- [ ] **Step 5: Draw the events and the all-day chips**

Directly after the closing `</div>` of the header row (the one holding the drag note and the Compact view button), before `<div className="grid grid-cols-[3.25rem_1fr]">`:

```tsx
      {allDayEvents.length > 0 && (
        <ul aria-label="All-day calendar events" className="mb-2 flex flex-wrap gap-2">
          {allDayEvents.map((event) => (
            <li
              key={event.id}
              className="flex max-w-full items-center gap-1.5 rounded-full border border-dashed border-muted-foreground/40 bg-muted px-3 py-1 text-xs text-muted-foreground"
            >
              <CalendarDays aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="truncate">All day: {event.title}</span>
            </li>
          ))}
        </ul>
      )}
```

The chip's text is in one `<span>` so `getByText("All day: Holiday")` finds it.

Inside the track, after the day-end reminder marker and before `{ordered.map((block) => {`:

```tsx
          {/* Calendar events: time the plan has to fit around. Not
              focusable and not draggable; taps fall through to nothing,
              since free time around them is drawn without them. Blocks
              come after, so a block on an event stays visible and flagged. */}
          {fixedEvents.length > 0 && (
            <ul aria-label="Calendar events" className="pointer-events-none absolute inset-0">
              {fixedEvents.map((event) => {
                const from = Math.max(event.startMinutes, startMinutes);
                const to = Math.min(event.endMinutes, endMinutes);
                if (to <= from) return null;
                const top = offsetOf(from);
                const times = `${fixedSpanTime(event.startMinutes)}–${fixedSpanTime(event.endMinutes)}`;
                const oneLine = event.endMinutes - event.startMinutes < ONE_LINE_MINUTES;
                return (
                  <li
                    key={event.id}
                    data-slot="calendar-event"
                    aria-label={`Calendar event: ${event.title}, ${times}. Can't be changed here.`}
                    className="absolute inset-x-0 left-2 flex flex-col justify-center overflow-hidden rounded-lg border border-dashed border-muted-foreground/40 bg-muted px-3 text-muted-foreground"
                    style={{
                      top,
                      height: Math.max(offsetOf(to) - top, MIN_BLOCK_MINUTES * TIMELINE_PX_PER_MINUTE),
                      backgroundImage: FIXED_HATCH,
                    }}
                  >
                    <p aria-hidden="true" className="flex min-w-0 items-center gap-1.5 text-sm leading-tight">
                      <CalendarDays className="size-3.5 shrink-0" />
                      <span className="truncate font-medium text-foreground/80">{event.title}</span>
                      <span className="shrink-0 tabular-nums">{times}</span>
                    </p>
                    {!oneLine && (
                      <p aria-hidden="true" className="truncate text-xs">
                        {event.calendarTitle || "Google Calendar"}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
```

Update the component's doc comment: add a sentence "Calendar events (`fixedEvents`) are drawn as fixed, striped items that a drag stops at; all-day events are chips above the day."

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/components/planning/PlanTimeline.test.tsx src/components/planning/TodayPlanner.test.tsx src/lib/today-plan.test.ts`
Expected: PASS (6 new tests; the planner and helper tests unchanged).

- [ ] **Step 7: Commit**

```bash
git add src/components/planning/PlanTimeline.tsx src/components/planning/PlanTimeline.test.tsx
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(plan): draw calendar events on the timeline as fixed blocks

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 14: Calendar events in the block and add dialogs

**Files:**
- Modify: `src/components/planning/BlockEditorDialog.tsx`, `src/components/planning/AddToDayDialog.tsx`
- Create: `src/components/planning/BlockEditorDialog.test.tsx`, `src/components/planning/AddToDayDialog.test.tsx`

**Interfaces:**
- Consumes (Task 12): `FixedSpan`, `fixedOverlapping`, `describeFixedOverlap`, and the `fixed` parameter of `applyBlockTimeChange` and `firstFreeStart`.
- Produces: an optional `fixedEvents?: FixedSpan[]` prop on `BlockEditorDialog` and on `AddToDayDialog`. Without it both dialogs are unchanged.

Behaviour:
- `BlockEditorDialog`: when the block's new times share minutes with an event, the field shows `Overlaps calendar event “<title>” (10:00–10:30).` as its error (an event that has begun by the new start belongs to "Starts", a later one to "Ends") and Apply is disabled. The ripple preview and the applied result push later blocks past events. A time past the event is allowed: the edited block is never clamped.
- `AddToDayDialog`: the same message under "Starts", with "Start at … instead" (`firstFreeStart` with the events), and the confirm button disabled. The suggested start skips events.

- [ ] **Step 1: Write the failing tests**

`src/components/planning/BlockEditorDialog.test.tsx`:

```tsx
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlockEditorDialog } from "@/components/planning/BlockEditorDialog";
import type { DayPlanBlock } from "@/lib/types";

const write: DayPlanBlock = { id: "a", title: "Write", start_time: "08:00", end_time: "09:00", category: "deep_work" };
const review: DayPlanBlock = { id: "b", title: "Review", start_time: "09:00", end_time: "09:30", category: "deep_work" };
const standup = { id: "e1", title: "Standup", startMinutes: 600, endMinutes: 630 };
const MESSAGE = "Overlaps calendar event “Standup” (10:00–10:30).";

function renderEditor() {
  const onApply = vi.fn();
  render(
    <BlockEditorDialog
      block={write}
      blocks={[write, review]}
      dayStart="00:00"
      dayEnd="23:59"
      onOpenChange={vi.fn()}
      onApply={onApply}
      onRemove={vi.fn()}
      fixedEvents={[standup]}
    />
  );
  return onApply;
}

const apply = () => screen.getByRole("button", { name: "Apply" }) as HTMLButtonElement;

afterEach(cleanup);

describe("BlockEditorDialog with calendar events", () => {
  it("refuses an end time on an event and names it at Ends", () => {
    renderEditor();
    fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "10:15" } });
    expect(screen.getByRole("alert").textContent).toBe(MESSAGE);
    expect(screen.getByLabelText("Ends").getAttribute("aria-invalid")).toBe("true");
    expect(apply().disabled).toBe(true);
  });

  it("refuses a start on an event and names it at Starts", () => {
    renderEditor();
    // Moving the start keeps the length: 10:15–11:15.
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "10:15" } });
    expect(screen.getByRole("alert").textContent).toBe(MESSAGE);
    expect(screen.getByLabelText("Starts").getAttribute("aria-invalid")).toBe("true");
    expect(apply().disabled).toBe(true);
  });

  it("shows later blocks pushed past an event in the preview", () => {
    renderEditor();
    fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "09:45" } });
    // Review would be 09:45–10:15, on the event; it moves to 10:30.
    expect(screen.getByText(/Review → 10:30/)).toBeTruthy();
    expect(apply().disabled).toBe(false);
  });

  it("applies a time past the event", () => {
    const onApply = renderEditor();
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "10:30" } });
    expect(apply().disabled).toBe(false);
    fireEvent.click(apply());
    const applied = onApply.mock.calls[0][0] as DayPlanBlock[];
    expect(applied.find((item) => item.id === "a")).toMatchObject({ start_time: "10:30", end_time: "11:30" });
    expect(applied.find((item) => item.id === "b")).toMatchObject({ start_time: "11:30", end_time: "12:00" });
  });
});
```

`src/components/planning/AddToDayDialog.test.tsx`:

```tsx
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddToDayDialog, type AddRequest } from "@/components/planning/AddToDayDialog";
import type { FixedSpan } from "@/lib/today-plan";

const standup: FixedSpan = { id: "e1", title: "Standup", startMinutes: 630, endMinutes: 660 };

function renderAdd(request: AddRequest, fixedEvents: FixedSpan[] = [standup]) {
  const onSubmit = vi.fn();
  render(
    <AddToDayDialog
      open
      onOpenChange={vi.fn()}
      request={request}
      blocks={[]}
      dayStart="08:00"
      dayEnd="18:00"
      today="2026-12-12"
      tasks={[]}
      habits={[]}
      journals={[]}
      anchorOptions={[]}
      plannedAnchors={[]}
      creatingTask={false}
      createTaskError={null}
      onCreateTask={vi.fn(async () => null)}
      onSubmit={onSubmit}
      allowFlexible={false}
      fixedEvents={fixedEvents}
    />
  );
  return onSubmit;
}

const confirm = () => screen.getByRole("button", { name: "Add to your day" }) as HTMLButtonElement;
const starts = () => screen.getByLabelText("Starts") as HTMLInputElement;

afterEach(cleanup);

describe("AddToDayDialog with calendar events", () => {
  it("refuses a time on an event and offers the next free start", () => {
    // A general block is an hour: 10:00–11:00 runs into the event at 10:30.
    renderAdd({ kind: "general", startMinutes: 600 });
    expect(screen.getByText(/Overlaps calendar event “Standup” \(10:30–11:00\)\./)).toBeTruthy();
    expect(confirm().disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Start at 11:00 instead" }));
    expect(starts().value).toBe("11:00");
    expect(screen.queryByText(/Overlaps calendar event/)).toBeNull();
    expect(confirm().disabled).toBe(false);
  });

  it("suggests a start clear of events", () => {
    renderAdd({ kind: "general" }, [{ id: "e0", title: "Early", startMinutes: 480, endMinutes: 540 }]);
    expect(starts().value).toBe("09:00");
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/components/planning/BlockEditorDialog.test.tsx src/components/planning/AddToDayDialog.test.tsx`
Expected: FAIL: no event message, Apply and the confirm button stay enabled, the preview shows "Review → 09:45", and the suggested start is 08:00.

- [ ] **Step 3: Change `BlockEditorDialog`**

- Add `describeFixedOverlap`, `fixedOverlapping` and `type FixedSpan` to the `@/lib/today-plan` import.
- Add to `BlockEditorDialogProps`:

```ts
  /** Calendar events: a block may not be applied on one. */
  fixedEvents?: FixedSpan[];
```

- Above `BlockEditorDialog`, add `const NO_FIXED: FixedSpan[] = [];`, and destructure `fixedEvents = NO_FIXED` in `BlockForm`.
- Pass the events to the ripple: `applyBlockTimeChange(blocks, block.id, { start_time: start, end_time: end }, fixedEvents)`.
- After `conflictAtStart`, add:

```ts
  // Unlike another block, a calendar event cannot be spaced out later, so
  // it stops Apply. An event under the new start belongs to that field;
  // one that begins later, to the end.
  const fixedConflict = valid
    ? fixedOverlapping(fixedEvents, startMinutes, endMinutes)[0]
    : undefined;
  const fixedText = fixedConflict ? describeFixedOverlap(fixedConflict) : null;
  const fixedAtStart = fixedConflict ? fixedConflict.startMinutes <= startMinutes : false;
```

- In the form's `onSubmit`, change the guard to `if (!valid || fixedConflict) return;`.
- On the "Starts" field: `error={startError ?? (fixedAtStart ? fixedText : null)}`. On the "Ends" field: `error={endError ?? (fixedText && !fixedAtStart ? fixedText : null)}`. The `hint` props stay; `PlanTimeField` shows the error instead of the hint when both are set.
- Apply: `<Button type="submit" disabled={!valid || Boolean(fixedConflict)}>`.

- [ ] **Step 4: Change `AddToDayDialog`**

- Add `describeFixedOverlap`, `fixedOverlapping` and `type FixedSpan` to the `@/lib/today-plan` import.
- Add to `AddToDayDialogProps`:

```ts
  /** Calendar events: nothing may be added on one, and suggested starts skip them. */
  fixedEvents?: FixedSpan[];
```

- Above `AddToDayDialog`, add `const NO_FIXED: FixedSpan[] = [];`, and destructure `fixedEvents = NO_FIXED` in `AddForm`.
- `suggestStart`: `firstFreeStart(blocks, from, length, fixedEvents)`.
- Replace `freeStart` and add the event conflict:

```ts
  // An event cannot be spaced out later, so it stops the confirm button.
  const fixedConflict =
    needsTime && !startError
      ? fixedOverlapping(fixedEvents, startMinutes, endMinutes)[0]
      : undefined;
  const freeStart =
    conflicts.length > 0 || fixedConflict
      ? firstFreeStart(
          blocks.filter((block) => block.id !== anchorBlock?.id),
          startMinutes,
          duration,
          fixedEvents
        )
      : null;
```

- In `submit()`, change the time guard to `if (needsTime && (startError || fixedConflict)) return;`.
- Before `return (`, pull the existing "Start at … instead" button into a constant so both messages can use it:

```tsx
  const startInstead =
    freeStart !== null ? (
      <button
        type="button"
        onClick={() => {
          setStart(minutesToTime(freeStart));
          setStartTouched(true);
        }}
        className="inline-flex min-h-11 cursor-pointer items-center font-medium text-primary underline underline-offset-4 sm:min-h-0"
      >
        Start at {minutesToTime(freeStart)} instead
      </button>
    ) : null;
```

- Replace the "Starts" field's `hint` with:

```tsx
            hint={
              fixedConflict ? (
                <span className="text-destructive">
                  {describeFixedOverlap(fixedConflict)} {startInstead}
                </span>
              ) : conflicts.length > 0 ? (
                <span className="text-amber-800 dark:text-amber-200">
                  Overlaps “{conflicts[0].title || "Untitled block"}” (
                  {conflicts[0].start_time}–{conflicts[0].end_time}).{" "}
                  {startInstead}
                </span>
              ) : outsideDay ? (
                `Outside your day hours (${dayStart}–${dayEnd}).`
              ) : (
                `Ends at ${minutesToTime(endMinutes)}`
              )
            }
```

- Confirm button: `<Button type="submit" disabled={creatingTask || Boolean(fixedConflict)}>`.

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/components/planning/BlockEditorDialog.test.tsx src/components/planning/AddToDayDialog.test.tsx src/components/planning/TodayPlanner.test.tsx`
Expected: PASS (6 new tests; the planner tests unchanged, including "Overlaps “Side quest” (09:15–10:00)" and "Start at … instead").

- [ ] **Step 6: Commit**

```bash
git add src/components/planning/BlockEditorDialog.tsx src/components/planning/BlockEditorDialog.test.tsx src/components/planning/AddToDayDialog.tsx src/components/planning/AddToDayDialog.test.tsx
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(plan): refuse block times on calendar events in the dialogs

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 15: Load the events in the planner

**Files:**
- Create: `src/components/planning/useCalendarEvents.ts`, `src/components/planning/useCalendarEvents.test.ts`
- Modify: `src/components/planning/TodayPlanner.tsx`, `src/components/planning/TodayPlanner.test.tsx`
- Modify: `src/components/planning/TodayPlanScreen.tsx`, `src/components/planning/TodayPlanScreen.test.tsx`
- Modify: `docs/features/google-calendar-sync.md`, `docs/features/planning-tasks-habits.md`, `docs/reference/known-limitations.md`, `docs/operations/testing.md`, `docs/reference/repository-map.md`, `docs/README.md`

**Interfaces:**
- Consumes: `GET /api/integrations/google-calendar/events` (Task 11); `BusyEvent`, `AllDayEvent` (Task 2); the `fixed` parameters (Task 12); the `fixedEvents` / `allDayEvents` props (Tasks 13, 14); `calendarSyncEnabled(user)` (Task 8).
- Produces:
  - `useCalendarEvents(date: string, enabled: boolean): CalendarEventsState`, with `type CalendarEventsStatus = 'off' | 'loading' | 'ready' | 'failed' | 'expired'` and `interface CalendarEventsState { status: CalendarEventsStatus; events: BusyEvent[]; allDay: AllDayEvent[] }`
  - `TodayPlanner` prop `calendarEventsEnabled?: boolean`

States (from the spec):

| Answer | Status | The planner shows |
| --- | --- | --- |
| switched off | `off` | nothing; no request |
| waiting | `loading` | nothing; the timeline gains the events when they arrive |
| `200` | `ready` | the events and chips |
| `204` | `off` | nothing |
| `409` | `expired` | "Google Calendar access expired. Reconnect in Settings." (with a link) |
| any other status, network error, unreadable body | `failed` | "Calendar events couldn't be loaded. Your plan works without them." |

In `off`, `loading`, `failed` and `expired` there are no fixed spans, so the planner behaves exactly as without a connection.

- [ ] **Step 1: Write the failing hook tests** `src/components/planning/useCalendarEvents.test.ts`

```ts
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCalendarEvents } from "@/components/planning/useCalendarEvents";

const day = {
  events: [{ id: "e1", title: "Standup", calendarTitle: "Work", startMinutes: 600, endMinutes: 630 }],
  allDay: [{ id: "h", title: "Holiday" }],
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function stubFetch(answer: Response | Error) {
  const fetch = vi.fn(async () => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useCalendarEvents", () => {
  it("does not ask while switched off", () => {
    const fetch = stubFetch(json(day));
    const { result } = renderHook(() => useCalendarEvents("2026-12-12", false));
    expect(result.current).toEqual({ status: "off", events: [], allDay: [] });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("loads the day's events once", async () => {
    const fetch = stubFetch(json(day));
    const { result } = renderHook(() => useCalendarEvents("2026-12-12", true));
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toEqual({ status: "ready", ...day });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      "/api/integrations/google-calendar/events?date=2026-12-12",
      expect.objectContaining({ cache: "no-store" })
    );
  });

  it("drops malformed events", async () => {
    stubFetch(
      json({
        events: [{ id: "x" }, ...day.events, { id: "y", title: "Backwards", startMinutes: 700, endMinutes: 650 }],
        allDay: "nope",
      })
    );
    const { result } = renderHook(() => useCalendarEvents("2026-12-12", true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toEqual({ status: "ready", events: day.events, allDay: [] });
  });

  it.each([
    { name: "204", answer: () => new Response(null, { status: 204 }), status: "off" },
    { name: "409", answer: () => json({ error: "Google Calendar access expired. Reconnect to continue." }, 409), status: "expired" },
    { name: "502", answer: () => json({ error: "Google Calendar: Backend error" }, 502), status: "failed" },
    { name: "a network error", answer: () => new TypeError("Failed to fetch"), status: "failed" },
    { name: "an unreadable body", answer: () => new Response("<html>", { status: 200 }), status: "failed" },
  ])("ends $status after $name, without events", async ({ answer, status }) => {
    stubFetch(answer());
    const { result } = renderHook(() => useCalendarEvents("2026-12-12", true));
    await waitFor(() => expect(result.current.status).toBe(status));
    expect(result.current.events).toEqual([]);
    expect(result.current.allDay).toEqual([]);
  });
});
```

- [ ] **Step 2: Write the failing planner and screen tests**

In `src/components/planning/TodayPlanner.test.tsx`, inside `describe("TodayPlanner", ...)` and after the test "opens on the timeline when the route asks for it" (so `timelineProps`, `gotoTimeline` and `dialog` are in scope), add:

```tsx
  describe("with calendar events", () => {
    const withEvents = { ...timelineProps, calendarEventsEnabled: true };
    const respond = (status: number, body?: unknown) =>
      vi.stubGlobal(
        "fetch",
        vi.fn(
          async () =>
            new Response(body === undefined ? null : JSON.stringify(body), {
              status,
              headers: { "content-type": "application/json" },
            })
        )
      );

    it("shows the day's events, refuses to save a block on one, and spaces it out", async () => {
      // 09:30–10:30 covers "Side quest" (09:15–10:00).
      respond(200, {
        events: [{ id: "e1", title: "Standup", calendarTitle: "Work", startMinutes: 570, endMinutes: 630 }],
        allDay: [{ id: "h", title: "Holiday" }],
      });
      render(<TodayPlanner {...withEvents} />);
      gotoTimeline();

      expect(
        await screen.findByRole("listitem", {
          name: "Calendar event: Standup, 09:30–10:30. Can't be changed here.",
        })
      ).toBeTruthy();
      expect(screen.getByText("All day: Holiday")).toBeTruthy();
      expect(screen.getByText("A block overlaps a calendar event.")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "Save plan" }));
      expect(upsertDayPlan).not.toHaveBeenCalled();
      expect(screen.getByRole("alert").textContent).toContain(
        "A block overlaps a calendar event. Choose “Space them out”, or move the block."
      );

      fireEvent.click(screen.getByRole("button", { name: "Space them out" }));
      expect(screen.getByLabelText("Side quest, 10:45 to 11:30")).toBeTruthy();
      expect(screen.getByLabelText("Training, 11:45 to 12:30")).toBeTruthy();
      expect(screen.queryByText("A block overlaps a calendar event.")).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "Save plan" }));
      await waitFor(() => expect(upsertDayPlan).toHaveBeenCalledTimes(1));
    });

    it("says when the events could not be loaded, and the plan still works", async () => {
      respond(502, { error: "Google Calendar: Backend error" });
      render(<TodayPlanner {...withEvents} startAt="timeline" />);
      expect(
        await screen.findByText("Calendar events couldn't be loaded. Your plan works without them.")
      ).toBeTruthy();
      expect(screen.queryByRole("list", { name: "Calendar events" })).toBeNull();
      expect(screen.getByLabelText("Side quest, 09:15 to 10:00")).toBeTruthy();
    });

    it("asks to reconnect when Google Calendar access expired", async () => {
      respond(409, { error: "Google Calendar access expired. Reconnect to continue." });
      render(<TodayPlanner {...withEvents} startAt="timeline" />);
      expect(
        await screen.findByText(
          (_, element) =>
            element?.tagName === "P" &&
            element.textContent === "Google Calendar access expired. Reconnect in Settings."
        )
      ).toBeTruthy();
      expect(screen.getByRole("link", { name: "Settings" }).getAttribute("href")).toBe("/settings");
    });

    it("does not ask for events when the switch is off", () => {
      const fetch = vi.fn();
      vi.stubGlobal("fetch", fetch);
      render(<TodayPlanner {...timelineProps} startAt="timeline" />);
      expect(fetch).not.toHaveBeenCalled();
    });
  });
```

The existing `afterEach` already calls `vi.unstubAllGlobals()`, and `beforeEach` stubs `scrollTo` again for every test.

In `src/components/planning/TodayPlanScreen.test.tsx`:

- add `calendarSyncEnabled: vi.fn(async () => true)` to the object in `vi.hoisted(...)`;
- add `vi.mock('@/lib/integrations/google-calendar/enabled', () => ({ calendarSyncEnabled: mocks.calendarSyncEnabled }))` next to the `@/lib/admin` mock;
- add inside the `describe`:

```ts
  it('lets the planner load calendar events only with a connected Google Calendar', async () => {
    mocks.calendarSyncEnabled.mockResolvedValueOnce(true)
    expect((await TodayPlanScreen({})).props.calendarEventsEnabled).toBe(true)
    mocks.calendarSyncEnabled.mockResolvedValueOnce(false)
    expect((await TodayPlanScreen({})).props.calendarEventsEnabled).toBe(false)
  })
```

- [ ] **Step 3: Run them to verify they fail**

Run: `npx vitest run src/components/planning/useCalendarEvents.test.ts src/components/planning/TodayPlanner.test.tsx src/components/planning/TodayPlanScreen.test.tsx`
Expected: FAIL: the hook does not exist, the planner makes no request and shows no events, and `calendarEventsEnabled` is undefined.

- [ ] **Step 4: Write the hook** `src/components/planning/useCalendarEvents.ts`

```ts
"use client";

import { useEffect, useState } from "react";
import type { AllDayEvent, BusyEvent } from "@/lib/integrations/google-calendar/types";

export type CalendarEventsStatus = "off" | "loading" | "ready" | "failed" | "expired";

export interface CalendarEventsState {
  status: CalendarEventsStatus;
  events: BusyEvent[];
  allDay: AllDayEvent[];
}

const EVENTS_URL = "/api/integrations/google-calendar/events";
const OFF: CalendarEventsState = { status: "off", events: [], allDay: [] };

function isBusyEvent(item: unknown): item is BusyEvent {
  const event = item as Partial<BusyEvent> | null;
  return (
    typeof event?.id === "string" &&
    typeof event.title === "string" &&
    typeof event.startMinutes === "number" &&
    typeof event.endMinutes === "number" &&
    event.endMinutes > event.startMinutes
  );
}

function isAllDayEvent(item: unknown): item is AllDayEvent {
  const event = item as Partial<AllDayEvent> | null;
  return typeof event?.id === "string" && typeof event.title === "string";
}

/**
 * The plan day's Google Calendar events, for an admin whose connection is
 * `connected` (`enabled`). Asked once when the planner opens and never
 * polled. Any failure leaves the planner working without them.
 */
export function useCalendarEvents(date: string, enabled: boolean): CalendarEventsState {
  const [state, setState] = useState<CalendarEventsState>(() =>
    enabled ? { status: "loading", events: [], allDay: [] } : OFF
  );

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const settle = (next: CalendarEventsState) => {
      if (!controller.signal.aborted) setState(next);
    };

    fetch(`${EVENTS_URL}?date=${encodeURIComponent(date)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 204) return settle(OFF);
        if (response.status === 409) return settle({ status: "expired", events: [], allDay: [] });
        if (!response.ok) return settle({ status: "failed", events: [], allDay: [] });
        const body = (await response.json()) as { events?: unknown; allDay?: unknown } | null;
        settle({
          status: "ready",
          events: Array.isArray(body?.events) ? body.events.filter(isBusyEvent) : [],
          allDay: Array.isArray(body?.allDay) ? body.allDay.filter(isAllDayEvent) : [],
        });
      })
      .catch(() => settle({ status: "failed", events: [], allDay: [] }));

    return () => controller.abort();
  }, [date, enabled]);

  return enabled ? state : OFF;
}
```

- [ ] **Step 5: Wire the planner**

In `src/components/planning/TodayPlanner.tsx`:

- import `useCalendarEvents` from `@/components/planning/useCalendarEvents`;
- add to `TodayPlannerProps`:

```ts
  /**
   * Load the plan day's Google Calendar events and treat them as fixed
   * time. Set by the route for a trusted admin whose Google Calendar is
   * `connected` (`calendarSyncEnabled`).
   */
  calendarEventsEnabled?: boolean;
```

- destructure `calendarEventsEnabled = false`;
- replace `const problems = findTodayPlanBlockProblems(blocks);` and `canCommit` with:

```ts
  const calendar = useCalendarEvents(date, calendarEventsEnabled);
  const fixedEvents = calendar.events;
  const problems = findTodayPlanBlockProblems(blocks, fixedEvents);
  const canCommit =
    Boolean(mainOutcome?.title.trim()) &&
    problems.invalidBlockIds.length === 0 &&
    problems.overlappingBlockIds.length === 0 &&
    problems.fixedOverlapBlockIds.length === 0 &&
    !saving;
```

- in `validateCurrentStep`, after the overlap check:

```ts
    if (step === TIMELINE_STEP && problems.fixedOverlapBlockIds.length > 0) {
      return "A block overlaps a calendar event. Choose “Space them out”, or move the block.";
    }
```

  Both `savePlanEdits` and `commitPlan` already refuse to save when `validateCurrentStep` returns a message.
- replace the conflict banner (`{problems.overlappingBlockIds.length > 0 && (` … `)}`) with:

```tsx
              {(problems.overlappingBlockIds.length > 0 ||
                problems.fixedOverlapBlockIds.length > 0) && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/35 bg-destructive/8 p-3 text-sm">
                  <TriangleAlert
                    aria-hidden="true"
                    className="size-4 shrink-0 text-destructive"
                  />
                  <p className="min-w-0 flex-1">
                    {problems.fixedOverlapBlockIds.length > 0
                      ? "A block overlaps a calendar event."
                      : "Two blocks want the same minutes."}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setBlocks((current) => resolveOverlaps(current, fixedEvents));
                      setStepError(null);
                    }}
                  >
                    Space them out
                  </Button>
                </div>
              )}

              {calendar.status === "failed" && (
                <p className="text-sm text-muted-foreground">
                  Calendar events couldn&apos;t be loaded. Your plan works without them.
                </p>
              )}
              {calendar.status === "expired" && (
                <p className="text-sm text-muted-foreground">
                  Google Calendar access expired. Reconnect in{" "}
                  <Link
                    href="/settings"
                    className="font-medium text-primary underline underline-offset-4"
                  >
                    Settings
                  </Link>
                  .
                </p>
              )}
```

- on `<PlanTimeline`:

```tsx
                  overlappingBlockIds={[
                    ...problems.overlappingBlockIds,
                    ...problems.fixedOverlapBlockIds,
                  ]}
                  fixedEvents={fixedEvents}
                  allDayEvents={calendar.allDay}
```

  and in its `onCreateBlock`, `occupiedSpans(blocks, fixedEvents)`, so the room offered for tapped free time ends at the next event;
- pass `fixedEvents={fixedEvents}` to `<BlockEditorDialog` and `<AddToDayDialog`.

- [ ] **Step 6: Pass the switch from the route**

In `src/components/planning/TodayPlanScreen.tsx`, import `calendarSyncEnabled` from `@/lib/integrations/google-calendar/enabled`, and before `return (`:

```tsx
  // The same switch as the after-save sync: a trusted admin with a
  // connected Google Calendar. Never fails; any doubt is false.
  const [workoutsEnabled, calendarEventsEnabled] = await Promise.all([
    showAdminUi(user),
    calendarSyncEnabled(user),
  ]);
```

Then pass `workoutsEnabled={workoutsEnabled}` (replacing `workoutsEnabled={await showAdminUi(user)}`) and `calendarEventsEnabled={calendarEventsEnabled}` to `<TodayPlanner`. `/plan` and the embedded planner in Work (`src/app/(app)/admin/work/plan/page.tsx`) both render `TodayPlanScreen`, so both get the events.

- [ ] **Step 7: Run the tests**

Run: `npx vitest run src/components/planning src/lib/today-plan.test.ts`
Expected: PASS (hook 8, planner 4 new, screen 1 new; everything else unchanged).

- [ ] **Step 8: Document phase 2**

`docs/features/google-calendar-sync.md`:

- in the opening paragraph, replace "Phase 2 adds the reverse view on `/plan`; see [Calendar events on the timeline](#calendar-events-on-the-timeline) (added with phase 2)." with "`/plan` also shows the admin's Google events as fixed time; see [Calendar events on the timeline](#calendar-events-on-the-timeline).";
- insert before `## The Settings card`:

```markdown
## Calendar events on the timeline

For a trusted admin whose connection is `connected` (`calendarSyncEnabled`, the same switch as the after-save sync), `/plan` and the planner embedded in Work show the plan day's Google events as fixed time. `TodayPlanScreen` passes `calendarEventsEnabled`, and `useCalendarEvents` (`src/components/planning/useCalendarEvents.ts`) asks `GET /api/integrations/google-calendar/events?date=<plan date>` once when the planner opens. The planner is usable at once; the events appear when they arrive. They are not refreshed while the page stays open.

- **Which events:** timed events from every calendar ticked as visible in Google, except LifeQuest's own synced events, cancelled events, events marked free and events the admin declined (`loadBusyEvents` in `src/lib/integrations/google-calendar/busy.ts`). An event crossing midnight is cut at it; an untitled one shows as "Busy". Nothing is stored.
- **On the timeline** (`fixedEvents` on `PlanTimeline`): a striped, muted item with a calendar icon, title, times and the calendar's name. It can't be dragged, resized, tapped or tabbed to; its accessible name is "Calendar event: Standup, 10:00–10:30. Can't be changed here." All-day events are chips above the day ("All day: Holiday") and hold no time. Free time ("+ 45m free", Compact view) leaves events out.
- **Blocks fit around them:** dragging or arrow-moving a block stops at an event (`clampMoveToFixed`), lengthening stops at the next one (`clampResizeToFixed`), and later blocks carried along jump past events (`applyBlockTimeChange`). A block that already sat on an event can still be moved off it.
- **Dialogs:** "Edit block" names a time on an event at its field ("Overlaps calendar event “Standup” (10:00–10:30).") and disables Apply; a time past the event is allowed. "Add to your day" shows the same message with "Start at … instead" and disables its confirm button; its suggested start skips events.
- **Conflicts:** a block on an event (saved before the event existed, or made from the priorities) is flagged like an overlap. The banner reads "A block overlaps a calendar event.", "Space them out" moves blocks past events too (`resolveOverlaps`), and saving is refused with "A block overlaps a calendar event. Choose “Space them out”, or move the block." (`fixedOverlapBlockIds` from `findTodayPlanBlockProblems`).
- **When loading fails:** "Calendar events couldn't be loaded. Your plan works without them." above the timeline, and no fixed time. When access expired or the token can't be read (`409`): "Google Calendar access expired. Reconnect in Settings.", with a link; the server has already set the connection to `error`.

The journal's Day planner field does not show calendar events.
```

- in `## Source locations`, add `busy.ts` to the `src/lib/integrations/google-calendar/` list and a line: `- src/components/planning/useCalendarEvents.ts, and the optional fixed spans in src/lib/today-plan.ts (FixedSpan, clampMoveToFixed, clampResizeToFixed, fixedOverlapping).` (with the usual backticks around each path and name).

`docs/features/planning-tasks-habits.md`:

- in `### Timeline step`, item 2, append: "For a block on a calendar event it reads \"A block overlaps a calendar event.\" (see [Calendar events on the timeline](#calendar-events-on-the-timeline))."
- add before `### Persistence and drafts`:

```markdown
### Calendar events on the timeline

Admin experiment. For a trusted admin with a connected Google Calendar, the plan day's Google events are drawn on the timeline as fixed, striped items, and all-day events as chips above it ([details](./google-calendar-sync.md#calendar-events-on-the-timeline)). Blocks can't be dragged onto an event, "Edit block" and "Add to your day" refuse a time on one, "Space them out" moves blocks past events, and a plan with a block on an event is not saved until the block moves. Without a connection, and in the journal's Day planner field, nothing changes: the helpers in `src/lib/today-plan.ts` take the events as an optional `fixed` argument and behave as before without it.
```

`docs/reference/known-limitations.md`, at the end of `## Google Calendar sync`:

```markdown
- Calendar events on `/plan` are read when the planner opens and not refreshed while it stays open; an event added in Google meanwhile appears after a reload.
- If the events can't be loaded, the planner works without them, so a plan can then be saved on top of an event.
- Every calendar ticked as visible in Google counts; there is no choice of calendars.
- A drag stops at an event rather than jumping over it. To put a block on the other side, type its time in "Edit block".
- Blocks made from the priorities on the way into the timeline are placed without looking at events; any that land on one are flagged for "Space them out".
- The journal's Day planner field does not show calendar events.
```

`docs/operations/testing.md`, at the end of `### Google Calendar sync`:

```markdown
- `busy.test.ts`: visible calendars only, a `403`/`404` calendar skipped, own, cancelled, free and declined events left out, all-day events split off, cut at both midnights, the timezone conversion, "Busy" for an untitled event, a shared event kept once; `client.test.ts` also covers the paged event list.
- `src/app/api/integrations/google-calendar/events/route.test.ts`: the events in minutes, `204`, `400`, `409` for expired and unreadable access, `502`, `503`.
- `src/lib/today-plan.test.ts` (fixed spans): every helper unchanged without spans; the drag clamp from both sides, the resize clamp, the tail jumping past an event, `resolveOverlaps`, `firstFreeStart`, `fixedOverlapBlockIds`, free segments and the window.
- `src/components/planning/PlanTimeline.test.tsx`, `BlockEditorDialog.test.tsx`, `AddToDayDialog.test.tsx`, `useCalendarEvents.test.ts`: events drawn and not interactive, all-day chips, drags and arrow keys stopping at an event; the dialog messages and disabled buttons; the hook's states.
- `TodayPlanner.test.tsx` ("with calendar events"): the banner, save refused, "Space them out", the load-failed and expired lines, no request when switched off. `TodayPlanScreen.test.tsx`: `calendarEventsEnabled` follows `calendarSyncEnabled`.
```

`docs/reference/repository-map.md`: in the Google Calendar sync feature row, add `components/planning/useCalendarEvents.ts`; in the `src/lib/` `integrations/` row, change "after-save trigger" to "after-save trigger, the day's events for `/plan`".

`docs/README.md`: extend the Google Calendar sync line to "admin experiment: the plan's blocks kept as events in a Google calendar, and Google events shown as fixed time on `/plan`."

- [ ] **Step 9: Run the folder's tests, the type check and lint**

Run: `npx vitest run src/components/planning src/lib && npx tsc --noEmit -p . && npx eslint src/components/planning src/lib/today-plan.ts src/lib/integrations src/app/api/integrations`
Expected: PASS, tsc clean, no lint errors.

- [ ] **Step 10: Commit**

```bash
git add src/components/planning docs
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(plan): show Google Calendar events on /plan as fixed time

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 16: Full verification

**Files:** none new; fixes go into the task they belong to.

- [ ] **Step 1: Whole test suite**

Run: `npx vitest run`
Expected: PASS. Any failure outside the files above means a shared helper changed behaviour; fix it in the task that changed it (most likely Task 1 or Task 12), not by editing the failing test.

- [ ] **Step 2: Types, lint and build**

Run: `npx tsc --noEmit -p . && npx eslint . && npm run build`
Expected: tsc clean, no lint errors, the build lists `/api/integrations/google-calendar`, `/connect`, `/callback`, `/calendars`, `/calendar`, `/sync` and `/events` as dynamic routes.

- [ ] **Step 3: Secrets check**

Run: `git diff master...HEAD -- src | grep -nEi "console\.(log|error|warn).*(token|secret|refresh)"`
Expected: no line logs a token or secret value (messages that only name the integration, such as "Google Calendar: could not store the connection", are fine).

- [ ] **Step 4: Docs check**

Run: `git diff --name-only master...HEAD -- docs`
Expected: `docs/features/google-calendar-sync.md`, `docs/features/planning-tasks-habits.md`, `docs/features/journal.md`, `docs/backend/api.md`, `docs/backend/data-model.md`, `docs/backend/auth-security.md`, `docs/routes.md`, `docs/operations/testing.md`, `docs/operations/deployment.md`, `docs/getting-started.md`, `docs/reference/known-limitations.md`, `docs/reference/repository-map.md`, `docs/README.md`, plus the spec and this plan. The "Last verified" line in `docs/README.md` is unchanged (`git diff master...HEAD -- docs/README.md | grep -i "last verified"` prints nothing).

- [ ] **Step 5: Manual check (the admin, signed in as a Google test user)**

Needs the Google Cloud setup from `docs/features/google-calendar-sync.md#setup` and the migration applied.

1. Settings → **Connect Google Calendar** → Google consent → back on Settings with the picker open.
2. Pick a calendar → **Save and sync** → the plan's blocks appear in Google with the calendar's default reminders.
3. On `/plan`, move a block and remove one; save; the event moves and the other disappears.
4. Delete an event in Google, then change its block in LifeQuest and save; the event comes back.
5. Choose another calendar in Settings; the events move.
6. Phase 2: add a meeting in Google, open `/plan`: it is a striped fixed item. Drag a block onto it (it stops), add a block on it (refused, "Start at … instead" works), put a block on it through "Edit block" (Apply disabled), and use **Space them out** on a plan saved before the meeting existed.
7. Confirm in Google that `PATCH` with `status: "confirmed"` restores an event deleted in Google (spec, "To be confirmed against the live API"); if it does not, step 4 still passes through the 404/410 path.
8. **Disconnect**; the events stay in Google and the card shows Connect again.

No commit unless a fix was needed.
