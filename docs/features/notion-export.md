# Notion export

## Purpose and scope

An admin-only experiment. A trusted admin can connect their own Notion workspace, and every journal answer they label as a **win**, **idea** or **learning** is kept as a page in a Notion database they choose, automatically after each journal save.

- Only answers labelled `win`, `idea` or `learning` (`journal_responses.insight_type`) are sent. One answer is one Notion page. Unlabelled answers, `problem` and `decision` labels, whole entries and `journal_learnings` rows are not sent.
- One way: LifeQuest to Notion. Nothing is read back from Notion, and edits made there are overwritten when the answer changes in LifeQuest ([Known constraints](../reference/known-limitations.md#notion-export)).
- Admins only, in two layers ([Authentication, authorization, and privacy](../backend/auth-security.md#integrations-notion-export-google-calendar-sync)). The Settings card is shown when `showAdminUi` is true: `isAdminUser`, which also accepts the `ADMIN_EMAILS` / `ADMIN_USER_IDS` allowlists, and not while previewing the app as a normal user. Every API route (`authenticatedAdminApi`) and the after-save trigger (`notionSyncEnabled`) additionally require the trusted `app_metadata.role = admin`. An allowlisted admin without the trusted role therefore sees the card, but each call answers 403 "Trusted admin access required.", which the card shows; a trusted admin previewing as a normal user does not see the card.
- There is no OAuth: the admin pastes the secret of a Notion internal integration. The secret is stored encrypted and never sent back to the browser.
- Not included: reading anything back, scheduled background syncs, non-admin users. A second integration, [Google Calendar sync](./google-calendar-sync.md), reuses `integration_connections`.

The design is in `docs/superpowers/specs/2026-12-10-notion-export-design.md`; where it and this page differ, this page describes the code.

## Connecting

The card "Notion (experiment)" is rendered in Settings (`/settings`) only when `isAdmin` is true (`src/components/settings/settings-form.tsx`, `src/components/settings/NotionConnectionCard.tsx`). It reads `GET /api/integrations/notion` and shows one of these states:

| Status | What the card shows |
| --- | --- |
| Server not configured, or the call failed | The error text, for example "Integrations are not configured on this server." |
| `none` | "Sends the answers you label as a win, idea or learning to a Notion database." and **Connect Notion** (dialog at step 1) |
| `setup` | **Finish connecting** (dialog at step 2): the secret is stored but no database and mapping are saved yet |
| `connected` | Workspace and database name, a line with the mapped columns, the number of pages and "Last synced ..." (browser locale), the last error if any, **Edit mapping** (dialog at step 3) and **Disconnect** |
| `error` | The last error and **Reconnect** (dialog at step 1) |

**Disconnect** asks "Disconnect Notion? Pages already in Notion stay there." and calls `DELETE /api/integrations/notion`. If the request is refused or cannot be sent, the card shows "Could not disconnect Notion. Try again." and reloads its status. The status loading, the JSON helper `call`, the time format and this disconnect flow are shared with the Google Calendar card in `src/components/settings/integration-client.ts`.

`NotionConnectDialog` (`src/components/settings/NotionConnectDialog.tsx`, built on `src/components/ui/dialog.tsx`) has three steps:

1. **Connect Notion.** "LifeQuest sends your wins, ideas and learnings to a Notion database you choose." Three instructions: create an internal integration at notion.so/my-integrations, copy its secret, and in Notion open the database, then ••• › Connections, and add the integration. A password field "Integration secret" and **Check**, which posts the secret to `POST /api/integrations/notion/connect`. The secret is cleared from the dialog once accepted. A secret Notion rejects shows "Notion did not accept that secret."
2. **Pick a database.** "The databases you shared with your integration." One button per shared database. With none: "Share a database with your integration in Notion, then try again." **Refresh** (always shown on this step) loads the list again. Picking one loads its columns.
3. **Match the columns.** "Choose where each detail goes. Columns need the right kind to be listed." One select per field, each listing only columns of the matching Notion type plus "Don't send":

   | Field | Column type | Preselected column name |
   | --- | --- | --- |
   | Type | select | `Type` |
   | Date | date | `Date` |
   | Tags | multi-select | `Tags` |
   | Link back | url | `Link back` |

   For a database without a saved mapping, a column is preselected when its name matches case-insensitively. For the saved database (**Edit mapping**, or picking it again), the saved mapping is shown as it is: a field saved as "Don't send" stays that way even when a column of the matching name exists, and a saved column that is gone or changed type shows "Don't send" instead of being replaced. **Save and sync** stays disabled until the columns have loaded. A line says "The title goes to “<title column>” and the full answer into the page." **Other database** goes back to step 2.

**Save and sync** calls `PUT /api/integrations/notion/mapping` (which sets the connection to `connected`) and then loops `POST /api/integrations/notion/sync`:

- It shows "Sending to Notion…", with "N left" while `remaining` is above 0, and closes when `remaining` is 0 or the answer has no count (a `204`, when the connection is not `connected`).
- Closing the dialog, and **Disconnect**, also call `router.refresh()`, so the `(app)` layout renders again and the after-save trigger follows the new status without a page reload.
- A response with `error` stops the loop and is shown in the dialog; the mapping stays saved.
- `remaining: -1` means another run holds the lock. The dialog waits 3 s (`LOCKED_RETRY_MS`) and asks again.
- Closing the dialog stops the loop. The next journal save continues, because every run reconciles everything that is left.

Saving a mapping after "Edit mapping" and syncing updates every page, because the mapping is part of what the page is compared against (see [Sync](#sync)).

## What a page holds

Built by `src/lib/integrations/notion/insights.ts` and `src/lib/integrations/notion/properties.ts` from the answers the insights page already reads (`mapInsightRows` in `src/lib/journal-insights.ts`).

- **Title** (always, in the database's title column): the answer's own title where the field has one (a learning field does), otherwise the first non-empty line of the answer. Cut to 100 characters with "…". When both are empty: "Untitled win", "Untitled idea" or "Untitled learning".
- **Type** (select, if mapped): `Win`, `Idea` or `Learning`. Notion creates the option by name when it is missing.
- **Date** (date, if mapped): the entry's date as `YYYY-MM-DD`, without a time.
- **Tags** (multi-select, if mapped): the answer's `topic_tags`, with commas replaced by a space (Notion rejects commas in option names), whitespace collapsed, each cut to 100 characters (Notion's limit for an option name; an emoji is not split) and duplicates removed after the cut.
- **Link back** (url, if mapped): `<app URL>/journal/<entryId>`. The app URL is `NEXT_PUBLIC_APP_URL`, else the origin of the sync request. Set `NEXT_PUBLIC_APP_URL` in production: the origin of a request can be a preview or internal host, and the link would then point there.
- **Body:** the full answer, trimmed, as paragraph blocks of at most 2000 characters each (Notion's limit per text object), at most 100 blocks.

A field set to "Don't send" is left out. A mapped column that was deleted in Notion or changed type is skipped and named in the card's error ("These mapped columns no longer exist or changed type: ... Edit the mapping."); the title and the other columns still sync. A database without a title column fails the run with "The Notion database has no title column."

## Sync

One run is one reconcile: Notion is made to match LifeQuest. There is no queue and no schedule.

**Trigger.** After every successful journal save, `requestNotionSync()` (`src/lib/integrations/notion/request-sync.ts`) posts to `/api/integrations/notion/sync` with `keepalive: true`. It is not awaited and swallows every error, so a save never waits on Notion or fails because of it. It is called in `src/components/journal/entry-form.tsx` for a new entry, for an edit of an existing entry, and for the "saved, but a metric value could not be saved" path. The labeller in the form only changes form state, so the save is the only place a label, tag or answer text is written.

The call only happens when it is switched on. The `(app)` layout (`src/app/(app)/layout.tsx`) asks `notionSyncEnabled(user)` (`src/lib/integrations/notion/enabled.ts`): true only for a trusted admin whose Notion connection has status `connected`; any failure (table missing, no service key) means false. The result goes to `NotionSyncFlag` (`src/components/integrations/NotionSyncFlag.tsx`), a client component that sets the flag in `request-sync.ts`. For everyone else a save makes no extra request. The flag is decided when the layout renders on the server.

**The run** (`runNotionSync` in `src/lib/integrations/notion/sync.ts`):

1. **Lock.** `acquireLock` sets `integration_connections.sync_locked_until` to now plus 120 s (`LOCK_SECONDS`) only if it is empty or past, and returns that timestamp as the run's token. When another run holds the lock, the response is `remaining: -1` and nothing else happens. `finishRun` records the outcome and clears the lock only while `sync_locked_until` still equals the token, so a run that outlived its lock cannot overwrite a newer run's state.
2. **Read** the admin's labelled answers (`loadNotionInsights`), the rows of `notion_synced_insights`, and the database's columns from Notion. Both the answers and the sync rows are read in pages of 1000 rows (`INSIGHTS_PAGE_SIZE`, `SYNCED_PAGE_SIZE`; PostgREST returns at most 1000 rows per request by default) in a stable order (answers by `id`, rows by entry and field) until a page comes back short. A failed read of any page ends the run with an error and changes nothing: missing answers would otherwise look like deleted ones and trash their pages, and missing rows would look like answers never sent and create duplicates.
3. **Plan** with the pure `planNotionSync` (`src/lib/integrations/notion/plan.ts`). Each answer gets a SHA-256 hash of its title, body, type, date, tags, link and the four mapped column ids. No sync row: create. A row with another hash: update. A row whose answer lost its label or entry: trash. Unchanged answers are not touched. Creates and updates go oldest date first; trashes come last.
4. **Apply** at most 25 operations (`MAX_WRITES_PER_RUN`), one after another, and stop starting new ones 40 s into the run (`MAX_RUN_MS`) so the run ends well inside the lock. Operations not started count in `remaining`, as does everything beyond the cap.
   - create: the page is created with its body, and its sync row is saved right after.
   - update: the properties are rewritten, the old body blocks are deleted and the new ones appended, then the row's hash is saved.
   - trash: the page is moved to Notion's trash (`in_trash`) and its row is deleted.
   - A page that is gone is treated the same whether Notion answers 404 (deleted) or 400 `validation_error` "archived" (in Notion's Trash). On update it is created again and the row points to the new page; on trash the row is just dropped. Only a failed property update triggers this; a failed body replacement is an error.
5. **Finish.** A run with no error stores `last_synced_at` and clears `last_error`. Otherwise `last_error` holds the message and the run stops at the first failing operation; what was already applied stays recorded. A 401 also sets the connection status to `error`.

Requests to Notion are sent one after another at least 350 ms apart (Notion allows an average of 3 per second). A 429 or 529 is retried once after `Retry-After` seconds (1 s without the header, capped at 10 s); a second failure ends the run with the error. Each request is given up after 15 s (`REQUEST_TIMEOUT_MS`, an `AbortSignal.timeout`), which ends the run with a timeout error. The sync route exports `maxDuration = 60`. One update is several requests (properties, the old blocks listed and deleted one by one, the new body), so an update started near the 40-second mark can still be cut off by the platform; its hash is then not saved and the next run rewrites the page, which until then may have a partial body.

`POST /api/integrations/notion/sync` returns `{ created, updated, trashed, remaining, error }` with status 200 even when `error` is set, and 204 when there is no connection or it is not `connected`.

**Error messages** (`describeNotionError`, never containing the secret):

| Cause | Text |
| --- | --- |
| Notion answers 401 | "Notion no longer accepts the saved secret. Reconnect to continue." (status becomes `error`) |
| Notion answers 404 | "The database is no longer shared with your integration. Share it again in Notion." |
| Another Notion error | "Notion: <Notion's message>" |
| A request takes longer than 15 s | "Notion did not answer within 15 seconds. Try again later." |
| The saved secret cannot be decrypted | "The saved secret can't be read. Reconnect to continue." (status becomes `error`; the route answers `409`) |
| No database saved yet | "Pick a Notion database first." |
| Journal read failed | "Could not read your journal answers: <message>" |

**API version.** `NOTION_VERSION` in `src/lib/integrations/notion/client.ts` is pinned to `2025-09-03` and sent as the `Notion-Version` header on every call. Notion changes request and response shapes between versions, so a pinned value keeps the integration from changing behaviour under the admin. This version is the one that introduced data sources (`/v1/data_sources`, the `data_source_id` page parent and the `data_source` search filter), which the client is written against. A newer version existed when the integration was written (`2026-12-01`, nine days old then); nothing here needs it, and it was not tested. Before raising the constant, re-check every call in `client.ts` and the shapes mocked in `client.test.ts` against Notion's upgrade notes.

## Storage

Two tables, created by `supabase/migrations/20261210120000_integration_connections.sql` and described in [Data model](../backend/data-model.md):

- `integration_connections`: one row per user and provider (`notion`): the encrypted secret, `settings` (`dataSourceId`, `dataSourceTitle`, `workspaceName` and the `mapping` of column ids), `status` (`setup`, `connected`, `error`), `last_synced_at`, `last_error` and the lock.
- `notion_synced_insights`: one row per answer that has a page, keyed by user, entry and field (not by `journal_responses.id`, because saving an entry reinserts its responses), with the Notion page id and the hash last sent. It has no foreign key to the entry, so the row outlives a deleted entry and its page can still be trashed.

Both tables are service-only: RLS on, no policies, no grants to `anon` or `authenticated`. Only the admin API routes read them, through the service-role client (`createServiceClient` in `src/lib/supabase/service.ts`) in `src/lib/integrations/notion/store.ts`.

**Encryption.** `src/lib/integrations/crypto.ts` encrypts the secret with AES-256-GCM and a random 12-byte IV per value, stored as `v1:<iv>:<tag>:<ciphertext>` (base64 parts). The key is the server-only variable `INTEGRATIONS_ENCRYPTION_KEY`, 32 bytes as base64. Without a valid key the routes answer `503` "Integrations are not configured on this server." and nothing is stored in plain text. A stored value that was tampered with, or encrypted with another key, fails to decrypt; the IV must be 12 bytes and the tag 16 (`authTagLength` is pinned, so a shortened tag is refused). The secret is decrypted only inside a request, by `readNotionSecret` in `src/lib/integrations/notion/route-context.ts`. When decryption fails, the sync, data-source and mapping routes set the connection to `error` with "The saved secret can't be read. Reconnect to continue." and answer `409` with that message, so the card offers **Reconnect** instead of staying `connected`.

**Disconnecting** deletes the connection row and all `notion_synced_insights` rows of the user. Pages already in Notion stay. Choosing a different database in the mapping step deletes the sync rows too, so everything is created anew in the new database; the pages in the old one stay. The rows are kept only when **Reconnect** replaces the secret of a connection in `error` status (`saveSecret` upserts the connection and leaves the rows), and the same database is chosen again. After **Disconnect**, connecting again creates every page a second time.

## Setup

1. Apply `supabase/migrations/20261210120000_integration_connections.sql`.
2. Generate a key and set it as `INTEGRATIONS_ENCRYPTION_KEY` in the server environment (`.env.local` locally, the deployment's variables in production):

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

3. The service-role key (`SUPABASE_SECRET_KEY`, or the legacy `SUPABASE_SERVICE_ROLE_KEY`) must be set, because the tables are service-only.
4. Set `NEXT_PUBLIC_APP_URL` to the app's public URL, so the "Link back" column points there (see [What a page holds](#what-a-page-holds)).
5. Sign in as a trusted admin (`app_metadata.role = admin`; being on the admin allowlist is not enough) and use the card in Settings.

Without the key the card says the integration is not configured. Without the migration the routes fail with a `500` and the card says "Notion is unavailable right now." In both cases the after-save trigger stays off and the rest of the app is unaffected. Changing the key makes every stored secret unreadable; the next request marks the connection `error` and the admin reconnects.

## Tests

See [Testing and quality checks](../operations/testing.md#notion-export). The Notion HTTP calls are mocked with a fake `fetch`.

## Source locations

- `src/lib/integrations/crypto.ts`: secret encryption and the configured check.
- `src/lib/integrations/`: `connection-store.ts` (the connection row, lock and run outcome, shared with Google Calendar), `secret.ts` (decrypt or mark broken), `http.ts` (the JSON helper), `enabled.ts` (the "connected" check behind `notionSyncEnabled`), `types.ts`.
- `src/lib/integrations/notion/`: `client.ts` (API client), `insights.ts` (answers to insights), `properties.ts` (page properties and body), `plan.ts` (reconcile plan), `sync.ts` (the run), `store.ts` (tables), `route-context.ts` (admin and configuration check for the routes), `enabled.ts` and `request-sync.ts` (after-save trigger), `types.ts`.
- `src/app/api/integrations/notion/`: the routes, documented in [HTTP API](../backend/api.md#notion-integration-apiintegrationsnotion).
- `src/components/settings/NotionConnectionCard.tsx`, `src/components/settings/NotionConnectDialog.tsx`, `src/components/settings/integration-client.ts`, `src/components/integrations/NotionSyncFlag.tsx`.
- `supabase/migrations/20261210120000_integration_connections.sql`.
