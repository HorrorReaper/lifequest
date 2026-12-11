# Notion export of journal insights (admin experiment): design

Date: 2026-12-10. Status: approved in conversation, not yet planned.

## Goal

An admin can connect their own Notion workspace, and every journal answer they label as a **win**, **idea** or **learning** is kept as a page in a Notion database of their choosing, automatically. It is an experiment, visible and usable only by admins. It is the first of two integrations; Google Calendar sync with the daily plan gets its own design afterwards and reuses the connection storage built here.

## Decisions

| Question | Decision |
| --- | --- |
| What is sent | Only answers labelled `win`, `idea` or `learning` (`journal_responses.insight_type`). One answer is one Notion page. Unlabelled answers, `problem`/`decision` labels, whole entries and `journal_learnings` rows are not sent. |
| When | Automatically after every save that can change a labelled answer. Changes update the same page; losing the label or the entry moves the page to Notion's trash. |
| Where | A database the admin already has, chosen in LifeQuest. The admin maps LifeQuest's fields to its columns. |
| How to connect | The admin pastes the secret of a Notion **internal integration** and shares the database with that integration. No OAuth. |
| Sync engine | A full reconcile on each call: Notion is made to match LifeQuest. No queue, no cron. |
| Direction | One way, LifeQuest to Notion. Edits made in Notion are never read back and are overwritten when the answer changes in LifeQuest. |

## Notion API

- Plain `fetch` against `https://api.notion.com/v1`, no SDK dependency, with `Notion-Version: 2025-09-03` pinned in one place (`src/lib/integrations/notion/client.ts`). `2026-12-01` is newer but nine days old at the time of writing; nothing here needs it.
- Auth header `Authorization: Bearer <secret>`.
- Calls used:
  - `GET /v1/users/me`: validates a pasted secret (an internal integration returns a bot whose `owner.workspace` is `true`; its `workspace_name` is shown on the card).
  - `POST /v1/search` with `filter: { property: "object", value: "data_source" }`: lists the data sources shared with the integration, with their titles and properties.
  - `GET /v1/data_sources/:id`: reads the chosen data source's property schema for the mapping step and before each sync run.
  - `POST /v1/pages` with `parent: { type: "data_source_id", data_source_id }`: creates a page.
  - `PATCH /v1/pages/:id`: updates properties; `{ in_trash: true }` trashes a page.
  - `GET /v1/blocks/:id/children`, `DELETE /v1/blocks/:id`, `PATCH /v1/blocks/:id/children`: replace a page body on update.
- Limits respected: rich text content at most 2000 characters per text object (the body is split into paragraphs of at most 2000 characters), at most 100 blocks per request, an average of 3 requests per second (requests are sent one after another, at least 350 ms apart). A `429` or `529` is retried once after `Retry-After` seconds (capped at 10 s); a second failure ends the run with the error recorded.
- Select and multi-select options are created by name on write, so the admin does not have to prepare `Win`/`Idea`/`Learning` options or tag names. Commas are removed from tag names before sending, because Notion rejects them in option names.

## Data model

New migration `supabase/migrations/<timestamp>_integration_connections.sql`.

`public.integration_connections`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid pk | |
| `user_id` | uuid, references `auth.users` on delete cascade | |
| `provider` | text, check `in ('notion')` | Google Calendar adds its value later. |
| `secret_ciphertext` | text not null | `v1:<iv>:<tag>:<ciphertext>`, base64 parts, AES-256-GCM. |
| `settings` | jsonb not null default `{}` | For Notion: `{ dataSourceId, dataSourceTitle, workspaceName, mapping }`, see below. |
| `status` | text, check `in ('setup', 'connected', 'error')` | `setup` until a data source and mapping are saved. |
| `last_synced_at` | timestamptz | End of the last run that finished without error. |
| `last_error` | text | Last run's error in plain words, cleared by a successful run. |
| `sync_locked_until` | timestamptz | The run lock, see Sync. |
| `created_at`, `updated_at` | timestamptz | |

Unique `(user_id, provider)`.

`mapping` is `{ type: string | null, date: string | null, tags: string | null, link: string | null }`, each a Notion property **id** (ids survive a column rename) or `null` for "don't send". The title always goes to the data source's title property.

`public.notion_synced_insights`

| Column | Type | Notes |
| --- | --- | --- |
| `user_id` | uuid, references `auth.users` on delete cascade | |
| `entry_id` | uuid | No foreign key: the row must outlive a deleted entry so its page can be trashed. |
| `field_id` | uuid | |
| `notion_page_id` | text not null | |
| `content_hash` | text not null | SHA-256 of what was last sent, see Sync. |
| `synced_at` | timestamptz not null | |

Primary key `(user_id, entry_id, field_id)`. An answer is identified by entry and field, not by `journal_responses.id`, because saving an entry deletes and reinserts all its responses.

Both tables: RLS enabled, **no policies, no grants** to `anon` or `authenticated` (the same pattern as `push_reminder_log`). The browser can never read them, the ciphertext included. Only the admin API routes below read and write them, with a service-role client.

## Secret encryption

`src/lib/integrations/crypto.ts`, server only: `encryptSecret(plain)` and `decryptSecret(stored)` with Node's `crypto`, AES-256-GCM, a random 12-byte IV per value, and the key from the new env var `INTEGRATIONS_ENCRYPTION_KEY` (32 bytes, base64). When the key is missing, the Notion routes answer `503` with "Integrations are not configured on this server." and the card says so; nothing is stored unencrypted. The secret is decrypted only inside a request and never sent back to the browser, logged or put in an error message.

## API routes

All under `src/app/api/integrations/notion/`, all admin-only with the same check as `authenticatedFoodApi` (`src/lib/nutrition/admin-food-api.ts`): `401` without a user, `403` unless `isAdminUser` and the trusted `admin` role. A shared `authenticatedAdminApi()` is extracted from it into `src/lib/admin-api.ts` and the nutrition routes switch to it, so the check exists once. `/api/:path*` is already in the proxy matcher, so the session is refreshed.

| Route | Does |
| --- | --- |
| `GET /api/integrations/notion` | The admin's connection without the secret: `{ status, workspaceName, dataSourceTitle, mapping, lastSyncedAt, lastError, syncedCount }`, or `{ status: 'none' }`. |
| `POST /api/integrations/notion/connect` | Body `{ secret }`. Validates it with `/v1/users/me`, stores it encrypted with `status: 'setup'` (replacing an earlier connection's secret), returns the shared data sources `[{ id, title }]`. A rejected secret returns `400` "Notion did not accept that secret." |
| `GET /api/integrations/notion/data-sources/:id` | The data source's properties `[{ id, name, type }]` for the mapping step. |
| `PUT /api/integrations/notion/mapping` | Body `{ dataSourceId, mapping }`. Checks every mapped id exists with the right type (type: `select`; date: `date`; tags: `multi_select`; link: `url`), saves, sets `status: 'connected'`. Choosing a different data source than before deletes the sync rows, so everything is created anew there; the pages in the old database stay. |
| `POST /api/integrations/notion/sync` | Runs one reconcile, see Sync. Returns `{ created, updated, trashed, remaining }`. `204` when the admin has no connected connection. |
| `DELETE /api/integrations/notion` | Deletes the connection and its sync rows. Notion pages are left as they are. |

## Sync

`src/lib/integrations/notion/sync.ts`, one run per `POST .../sync`:

1. **Lock.** `update integration_connections set sync_locked_until = now() + interval '60 seconds' where id = $1 and (sync_locked_until is null or sync_locked_until < now()) returning id`. No row: another run is going; return `{ remaining: -1 }` (the caller treats it as "try later"). The lock is cleared at the end of the run, also after an error.
2. **Read** the admin's answers with `insight_type in ('win', 'idea', 'learning')` joined to their entries (`entry_date`), and the sync rows, and the data source schema (a mapped column that has since been deleted or changed type is skipped and reported in `last_error`; the title still syncs).
3. **Build** an `Insight` per answer: `entryId`, `fieldId`, `type`, `title` (the answer's own title where the field has one, as a learning field does, else the first line of the answer; cut to 100 characters with "…"; "Untitled win/idea/learning" when both are empty), `body` (the whole answer), `date` (`entry_date`), `tags` (`topic_tags`), `link` (`<app url>/journal/<entryId>`, the app url from `NEXT_PUBLIC_APP_URL`, else the request's origin). The answer text is `value_text`, or for other value kinds the same text the insights page shows (`mapInsightRows` in `src/lib/journal-insights.ts` is reused for this). A failed read of the answers ends the run with an error and changes nothing: it must never look like "no insights", which would trash every page.
4. **Plan** with the pure function `planNotionSync(insights, syncedRows, mapping)` in `src/lib/integrations/notion/plan.ts`: a hash of `{ title, body, type, date, tags, link, mapping }` per insight; no row: **create**; row with a different hash: **update**; row with no insight any more: **trash**. Creates and updates are ordered by date, oldest first.
5. **Apply** up to 25 operations (`MAX_WRITES_PER_RUN`). A create inserts the sync row right after the page exists; an update rewrites properties, deletes the old body blocks and appends the new ones, then updates the row's hash; a trash sets `in_trash` and deletes the row. A page that Notion reports as missing (`404`, deleted by hand) on update is created again; on trash it just loses its row.
6. **Finish**: `last_synced_at` and a cleared `last_error` when nothing failed, otherwise the first error in plain words (`last_error`), and `status: 'error'` on a `401` (secret revoked): "Notion no longer accepts the saved secret. Reconnect to continue." `remaining` is the number of planned operations not yet applied.

**Triggers.** A client helper `requestNotionSync()` (`src/lib/integrations/notion/request-sync.ts`) posts to the sync route with `keepalive: true`, does not await it and swallows every error. It is called after a successful save in `src/components/journal/entry-form.tsx` (`handleSubmit`), the only place that writes `insight_type`, `topic_tags` or a labelled answer's text: the labeller (`insight-marker.tsx` via `field-renderer.tsx`) only changes the form's state, which the form saves. The Daily Reflection (`src/lib/reflection-entry.ts`) always saves its answer unlabelled, the favourite toggle on `/journal/insights` changes nothing that is sent, and the app has no way to delete a journal entry; if one is added, it calls the helper too.

It only fires when the page knows the user is an admin with a connected Notion: the `(app)` layout already resolves the admin flag, and it passes `notionSyncEnabled` (admin and `status = 'connected'`, one small server query) into a context provider the helper reads. Other users' saves make no extra request. A run that hits the 25-write cap is picked up by the next save.

**First sync.** After the mapping is saved, the Connect dialog calls the sync route in a loop until `remaining` is `0`, showing "Sending to Notion… N left", so everything labelled before connecting arrives. Closing the dialog stops the loop; the next save continues it.

## UI

`src/components/settings/NotionConnectionCard.tsx`, rendered in `settings-form.tsx` only for admins (`isAdmin`), titled "Notion (experiment)".

- **Not connected:** one line on what it does ("Sends the answers you label as a win, idea or learning to a Notion database.") and **Connect Notion**.
- **Connect dialog** (`NotionConnectDialog.tsx`, on `src/components/ui/dialog.tsx`, following `HabitEditorDialog`), three steps:
  1. *Secret*: three short steps of instructions (create an internal integration at notion.so/my-integrations, copy its secret, share your database with it from the database's "Connections" menu), a password field and **Check**.
  2. *Database*: the shared data sources as a list to pick from; none shared: "Share a database with your integration in Notion, then try again." with **Refresh**.
  3. *Columns*: one select per field (Type, Date, Tags, Link back) listing only the columns of the matching kind plus "Don't send"; a column whose name matches case-insensitively is preselected. A line says the title goes to "<title column>" and the full text into the page. **Save and sync** saves and runs the first sync with its progress line.
- **Connected:** workspace and database name, the mapping in one line, "Last synced …" and the number of pages, `last_error` if any, **Edit mapping** (opens the dialog at step 3; step 2 to change the database), **Disconnect** (confirms first).
- **Error status:** the error and **Reconnect** (the dialog at step 1).
- **Not configured** (`503`): "Integrations are not configured on this server."

## Errors and limits

- A LifeQuest save never waits on Notion and never fails because of it.
- Notion being down, slow or rate limiting delays pages until a later save; nothing is lost because the next run reconciles everything.
- Edits made in Notion to a synced page's properties or body are overwritten the next time that answer changes in LifeQuest. Pages and columns the admin adds in Notion are left alone.
- Trashed pages can be restored in Notion; the restored page is no longer tracked.

## Not in this slice

Reading anything back from Notion; `problem` and `decision` labels; whole entries; `journal_learnings`; non-admin users and Notion OAuth; scheduled background syncs; Google Calendar.

## Testing

Vitest, Notion HTTP mocked with a fake `fetch`:

- `crypto.ts`: round trip, a different IV each time, a tampered value fails, a missing key throws the configured-error.
- `plan.ts`: create, update on a changed field or mapping, nothing on an unchanged hash, trash on a removed label or entry, oldest first.
- Insight building: title cutting and the empty fallback, body split at 2000 characters, comma removal in tags, the link.
- Property building from a mapping: each type, "don't send" omits the property, a stale mapped id is skipped.
- `sync.ts` with the fake client: the 25-write cap and `remaining`, the lock (a second run returns `-1`), `401` sets the error status, `404` on update recreates, `429` retried once.
- Routes: `401`/`403` for a signed-out user and a non-admin, `503` without the key, the mapping type check.
- `NotionConnectionCard` and the dialog: each state, the progress loop, non-admins never render it.
- `requestNotionSync`: does nothing when disabled, never throws.

## Docs (same change as the code)

- New `docs/features/notion-export.md`, linked from `docs/README.md`.
- `docs/backend/data-model.md` (both tables), `docs/backend/api.md` (the routes), `docs/backend/auth-security.md` (admin-only access, the encrypted secret, service-only tables), `docs/getting-started.md` and `docs/operations/deployment.md` (`INTEGRATIONS_ENCRYPTION_KEY` and how to generate it), `docs/reference/known-limitations.md` (one way, overwrites Notion edits, admin only), `docs/reference/repository-map.md` (`src/lib/integrations/`), `docs/operations/testing.md`.

## Rollout

The migration has to be applied to the hosted Supabase project by the maintainer, and `INTEGRATIONS_ENCRYPTION_KEY` set in the deployment's environment. Until both are done the card shows the not-configured state and the rest of the app is unaffected.
