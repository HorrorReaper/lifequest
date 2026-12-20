# HTTP API and external providers

## General conventions

- Route handlers live under `src/app/api/`.
- JSON failures use an `error` string and an appropriate HTTP status.
- Authenticated routes obtain the current user from the cookie-backed Supabase server client.
- Provider secrets remain server-only.
- Nutrition provider responses use `Cache-Control: private, no-store`.

## `POST /api/waitlist`

Public endpoint used by the marketing waitlist.

Request:

```json
{
  "email": "person@example.com",
  "name": "Optional name",
  "hp": ""
}
```

- `hp` is a honeypot. A populated value returns success without processing.
- Email is validated with a basic format check.
- An accepted signup is saved to `waitlist_signups` through `createPublicRouteClient` (`src/lib/supabase/public-route-client.ts`); a duplicate address answers 409.
- After saving, the route records a `waitlist_signup` landing event with the same visitor hash as the visitor's page views and the form's `source` as its CTA name, and no address or name ([Landing-page traffic](../features/landing-traffic.md)). A failure there is logged and does not change the answer.

Success:

```json
{ "ok": true }
```

## `POST /api/landing-events`

Public endpoint used by the landing page's tracker (`src/lib/landing-tracker.ts`, sent with `navigator.sendBeacon`). Listed in `publicRoutes` in `src/lib/supabase/middleware.ts`, because `/api/:path*` is in the proxy matcher.

Request (at most 2048 bytes):

```json
{
  "event": "pageview",
  "path": "/",
  "referrer": "https://news.ycombinator.com/item?id=1",
  "utm_source": "hn",
  "utm_medium": "social",
  "utm_campaign": "launch"
}
```

- `event` is `pageview` or `cta_click`. `waitlist_signup` is refused; only `/api/waitlist` records it.
- `cta` is required for `cta_click`: 1–40 characters of `a-z`, `0-9`, `_`, `-`.
- `path` must be a tracked page (currently `/`); query and fragment are stripped.
- `referrer` is reduced to its host; UTM values are trimmed, lower-cased and cut to 100 characters.

Responses:

- `204` with no body: recorded, or dropped on purpose (bot, prefetch, more than 40 events in ten minutes from one visitor). The two are not distinguishable. A failed insert is logged and also answers 204.
- `400` `{ "ok": false, "error": "..." }`: malformed JSON, unknown event, untracked path, invalid CTA.
- `413`: body over 2048 bytes.
- `500`: Supabase environment variables missing.

All responses carry `Cache-Control: no-store`. The route sends the database a SHA-256 hash of IP and user agent and a device bucket, never the raw values; see [Authentication, authorization, and privacy](auth-security.md#landing-page-traffic).

## `POST /api/push/test`

Sends a test notification to every device the signed-in user has opted in from Settings ([Push notifications](../features/push-notifications.md)). No request body. A request with an `Origin` header from another origin is refused.

- `200` `{ "sent": n, "removed": m }`: at least one push was accepted. `removed` counts subscriptions the push service reported as gone (404/410); their rows are deleted.
- `401`: not signed in.
- `403`: foreign origin.
- `409`: the user has no device opted in.
- `502`: no push service accepted the notification.
- `503`: VAPID variables missing on the server.

All responses carry `Cache-Control: no-store` and an `error` string on failure. Rows are read, deleted and marked sent (`last_sent_at`) with the user's own session, so RLS limits the route to their devices.

## `GET` / `POST /api/push/reminders`

The scheduled morning (Daily Plan) and evening review reminders ([Push notifications](../features/push-notifications.md#the-scheduled-reminders)). Called every 15 minutes by Supabase `pg_cron` (POST) or Vercel Cron (GET) with `Authorization: Bearer <CRON_SECRET>`, compared in constant time. It has no user session, so it is listed in `publicRoutes` in `src/lib/supabase/middleware.ts`; the secret is its only access control. It uses the Supabase secret key to call `claim_daily_plan_reminders` and `claim_evening_review_reminders` and to clean up devices. `GET` / `POST /api/push/evening-review` is the same handler under the address the scheduler was first set up with.

- `200` `{ "users": n, "sent": n, "removed": n, "failed": n }`, counted over both reminders.
- `401`: missing or wrong secret.
- `500`: a claim failed (for example, a migration is missing). What the other claim returned is still sent, and the body carries the same counts next to `error`.
- `503`: `CRON_SECRET`, a VAPID variable or the Supabase secret key is missing.

## `DELETE /api/account`

Permanently deletes the current Supabase Auth user.

Request:

```json
{ "confirmation": "authenticated-email@example.com" }
```

Controls:

- Rejects a mismatched `Origin` header when one is supplied.
- Requires an authenticated user.
- Requires case-insensitive exact email confirmation.
- Requires `SUPABASE_SECRET_KEY` or legacy `SUPABASE_SERVICE_ROLE_KEY`.
- Performs global Supabase sign-out before Admin API deletion.

Success:

```json
{ "deleted": true }
```

An already issued access token can remain valid until its short expiry even after global sign-out. RLS still applies during that interval until Auth deletion takes effect.

## `POST /api/chat`

Admin-only contextual assistant powered through OpenRouter.

Request:

```json
{
  "messages": [
    { "role": "user", "content": "Add a high priority task for tomorrow" }
  ]
}
```

Normalization:

- Roles are limited to `user` and `assistant`.
- Each message is trimmed to 1,200 characters.
- Empty messages are removed.
- Only the last 10 messages are sent.

Required controls:

- Authenticated user.
- `isAdminUser` authorization.
- `OPENROUTER_API_KEY`.
- Profile `ai_assistant_enabled=true`.
- Non-null `ai_consent_at`.

Context can include up to 15 tasks, 15 active habits, and 10 completed journal entries from the last 30 days, with bounded responses. It also lists the user's metrics (name, unit, target as text such as `at most 80 kg`, and up to the 14 newest values from the last 30 days, newest last), so numbers entered directly are visible alongside those written by journal entries. All metric values come from one `metric_values` query in `fetchAssistantMetrics`, shaped by `buildMetricAssistantContext` (both in `src/lib/metrics.ts`); a metric without recent values has an empty `recent` list. If the metric reads fail, the context has no metrics and the chat request still goes through.

The context also has `plan`: today's day-plan blocks from `day_plans`, as `{ start, end, title, task_id }` ordered by start (`buildAssistantPlan` in `src/lib/jarvis/assistant.ts`). "Today" for the plan is the date in the profile's `timezone`, which the consent query reads alongside the consent fields (UTC when empty); the other context reads keep using the server date. If the plan read fails, `plan` is empty and the chat request still goes through. The system prompt asks the model to reply in the language of the user's last message and to use the day plan for questions about today. The JARVIS kiosk calls this route from `/jarvis/systeme/assistent` (see [JARVIS command center](../features/jarvis.md#assistent)).

Supported model decisions:

- `none`
- `create_task`
- `complete_task`
- `create_habit`
- `check_habit`
- `analyze_journals`

The model returns strict-schema JSON. IDs must match records already supplied in context. The server executes recognized mutations through the current user's Supabase session.

Response:

```json
{
  "reply": "Added task: Prepare the proposal.",
  "action": {
    "type": "create_task",
    "status": "completed"
  }
}
```

The assistant is instructed not to provide medical, legal, financial, or crisis advice.

## `POST /api/goals/[goalId]/quest-suggestions`

Generates exactly three candidate quests for an owned admin goal.

Controls:

- Authenticated admin.
- The goal must belong to the current user.
- `OPENROUTER_API_KEY` must be configured.

The prompt includes goal details and up to 12 recent quests to reduce duplicates. OpenRouter returns strict-schema JSON.

Response:

```json
{
  "quests": [
    {
      "title": "Define the first customer segment",
      "description": "Write a one-page definition and list five prospects.",
      "xp_reward": 50,
      "coin_reward": 25
    }
  ]
}
```

The server trims title/description and clamps rewards to:

- XP: 25–100.
- Coins: 10–50.

Suggestions are not inserted automatically.

## `GET /api/admin/nutrition/foods/search?q=...`

Searches USDA FoodData Central and Open Food Facts in parallel.

Controls:

- Authenticated user.
- `isAdminUser`.
- Trusted `app_metadata.role = admin`.
- Query length 2–120 characters.

Response:

```json
{
  "foods": [
    {
      "source": "open_food_facts",
      "externalId": "12345678",
      "barcode": "12345678",
      "name": "Example food",
      "brand": "Example",
      "caloriesPer100g": 100,
      "proteinPer100g": 8,
      "carbsPer100g": 12,
      "fatPer100g": 2,
      "fiberPer100g": 1,
      "sugarPer100g": 3,
      "sodiumMgPer100g": 150,
      "defaultServingGrams": 100,
      "defaultServingLabel": "100 g",
      "portions": [],
      "attribution": "Open Food Facts"
    }
  ],
  "providers": {
    "usda": "ok",
    "openFoodFacts": "ok"
  }
}
```

Provider status values:

- USDA: `ok`, `disabled`, or `unavailable`.
- Open Food Facts: `ok` or `unavailable`.

A provider timeout/failure does not discard successful results from the other provider.

## `GET /api/admin/nutrition/foods/barcode/[code]`

Looks up an 8–14 digit barcode.

Controls are the same as food search.

Behavior:

1. Query Open Food Facts.
2. If no normalized result is available, query USDA when configured.
3. Normalize leading zeros when comparing USDA barcodes.

Responses:

- `200` with `{ "food": NormalizedFood }`.
- `400` invalid barcode.
- `404` unknown barcode.
- `503` providers unavailable.

## `POST /api/admin/nutrition/foods/import`

Refetches one external food and saves it into the current admin's local library.

Request:

```json
{
  "source": "usda",
  "externalId": "123456"
}
```

`source` is `usda` or `open_food_facts`.

The route:

1. Refetches data server-side; it does not trust browser nutrient values.
2. Normalizes the food.
3. Upserts on `(user_id, source, external_id)`.
4. Replaces stored portion rows with the normalized set.
5. Returns the local food plus provider attribution.

Success status is `201`. An incomplete normalized record returns `422`; provider/import failures return `502`.

The food upsert and portion replacement are not one database transaction. A food may therefore exist without its refreshed portions if the second write fails.

## `PATCH /api/admin/templates/[id]/insight-defaults`

Sets the default insight type of `text`, `textarea` and `markdown` fields on a system template (`src/app/api/admin/templates/[id]/insight-defaults/route.ts`). New answers to such a field then start with that insight type; see [Journal and insights](../features/journal.md#templates).

Request:

```json
{
  "fields": [
    { "fieldId": "uuid", "defaultInsightType": "win" },
    { "fieldId": "uuid", "defaultInsightType": null }
  ]
}
```

`fields` holds 1 to 50 entries with distinct `fieldId`s. `defaultInsightType` is `learning`, `problem`, `idea`, `decision`, `win`, or `null` to remove the default.

The route writes with the service client. For each field it merges only `config.defaultInsightType` into the stored `config` (the key is removed for `null`); no other config key and no column changes. The writes are not one transaction: if one fails, earlier fields of the same request stay saved.

Responses:

- `200` with `{ "fields": [...] }`, the requested values.
- `400` invalid body, or a field that is missing, belongs to another template or is not a text field.
- `401` / `403` from the trusted-admin check.
- `403` when the template is not a system template.
- `404` unknown template.
- `500` `{ "error": "Insight defaults could not be saved." }` when a read or write fails; database error text is not returned.
- `503` without the service-role key.

## Notion integration (`/api/integrations/notion`)

Admin-only routes behind the Settings screen that connects a Notion database and exports wins, ideas and learnings to it. Implemented under `src/app/api/integrations/notion/`; the shared admin, configuration and store setup is `notionRouteContext()` in `src/lib/integrations/notion/route-context.ts`.

Shared behaviour:

- `401` / `403` come from `authenticatedAdminApi` (signed-out, or not a trusted admin).
- `503` `{ "error": "Integrations are not configured on this server." }` when `INTEGRATIONS_ENCRYPTION_KEY` or the Supabase service key is missing.
- Responses use `Cache-Control: private, no-store`. The integration secret is never returned.
- Notion is called with `Notion-Version: 2025-09-03`.
- A failing Notion call answers `502` with `{ "error": <message> }` (message from `describeNotionError`), except on `POST /sync`, which always answers `200` with the failure in the body's `error` field (or `204` when nothing is connected).
- Each Notion request times out after 15 s, reported like any other Notion failure ("Notion did not answer within 15 seconds. Try again later.").
- `409` `{ "error": "The saved secret can't be read. Reconnect to continue." }` from `POST /sync`, `GET /data-sources/[id]` and `PUT /mapping` when the stored secret cannot be decrypted (for example after `INTEGRATIONS_ENCRYPTION_KEY` changed). The connection is set to status `error` with that message first (`readNotionSecret` in `src/lib/integrations/notion/route-context.ts`).

### `GET /api/integrations/notion`

Returns a `NotionConnectionView`: `status` (`none`, `setup`, `connected` or `error`), `workspaceName`, `dataSourceId`, `dataSourceTitle`, `mapping` (`type`, `date`, `tags`, `link`, each a Notion column id or `null`), `lastSyncedAt`, `lastError` and `syncedCount` (pages synced so far). Without a connection: `status: "none"`, everything else `null` or empty and `syncedCount: 0`.

### `DELETE /api/integrations/notion`

Removes the stored secret and the sync records. The pages already created in Notion stay. Returns `{ "ok": true }`.

### `POST /api/integrations/notion/connect`

Request `{ "secret": "<integration secret>" }` (trimmed). Checks the secret with Notion, stores it encrypted, and returns `{ "workspaceName", "dataSources": [{ "id", "title" }] }`. `400` for an empty secret (`Paste your integration secret.`) or one Notion rejects with 401/403 (`Notion did not accept that secret.`; nothing is stored in that case). Other Notion failures are `502`. The secret is stored (connection status `setup`) before the shared databases are listed, so a `502` at that last step still leaves it stored; the Settings card then offers "Finish connecting", which lists the databases again.

### `GET /api/integrations/notion/data-sources/list` and `/data-sources/[id]`

`list` returns `{ "dataSources": [{ "id", "title" }] }`, the databases shared with the integration. Any other `[id]` returns `{ "properties": [{ "id", "name", "type" }] }`, the columns of that data source. `409` `Connect Notion first.` when there is no connection.

### `PUT /api/integrations/notion/mapping`

Request `{ "dataSourceId", "mapping": { "type", "date", "tags", "link" } }`, each mapping value a column id or `null`. The route reads the data source's columns from Notion and checks each mapped column's type (`type` select, `date` date, `tags` multi-select, `link` url); a missing or wrongly typed column is `400` (for example `Date needs a column of type date.`), as is a missing database or malformed mapping (`Pick a database and its columns.`). `409` without a connection. Choosing a different database than the saved one first deletes the sync records, so everything is exported again there (pages in the old database stay). On success the connection becomes `connected` and the response is `{ "ok": true }`.

### `POST /api/integrations/notion/sync`

Runs one reconcile (`runNotionSync` in `src/lib/integrations/notion/sync.ts`) and returns `{ "created", "updated", "trashed", "remaining", "error" }`. `remaining` is the number of changes left for a further run, or `-1` when another run holds the sync lock. `204` with no body when there is no connection or it is not `connected`. The route exports `maxDuration = 60` (seconds). A Notion failure does not change the status code: the run stops at the first failing operation and the message is in `error` (for example after a `401` from Notion the connection becomes `error`).

## Google Calendar integration (`/api/integrations/google-calendar`)

Admin-only routes behind the Settings card that connects Google Calendar and keeps the daily plan as events there ([Google Calendar sync](../features/google-calendar-sync.md)). Implemented under `src/app/api/integrations/google-calendar/`; the shared admin, configuration, token and redirect helpers are in `src/lib/integrations/google-calendar/route-context.ts`.

Shared behaviour:

- `401` / `403` come from `authenticatedAdminApi`, except on `connect` and `callback`, which redirect to Settings instead (see below).
- `503` `{ "error": "Google Calendar is not configured on this server." }` when `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`, `NEXT_PUBLIC_APP_URL`, `INTEGRATIONS_ENCRYPTION_KEY` or the Supabase service key is missing.
- Responses use `Cache-Control: private, no-store`. The refresh token is never returned; access tokens are never stored.
- `409` `{ "error": "The saved Google access can't be read. Reconnect to continue." }` when the stored token cannot be decrypted, and `409` `{ "error": "Google Calendar access expired. Reconnect to continue." }` when Google answers `invalid_grant` or `401` (the refresh token expires after 7 days while the consent screen is in Testing). Either way the connection is set to status `error` with that message first.
- Any other Google failure answers `502` with `{ "error": "Google Calendar: <Google's message>" }`, except on `POST /sync`, which reports failures in the body. Each Google request times out after 15 s; a `429` or a rate-limit `403` is retried once, and so is a `5xx` except on the insert (`POST`) that creates an event, which Google may already have applied.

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

### `GET /api/integrations/google-calendar/events?date=YYYY-MM-DD`

The plan day's events for `/plan`, which shows them as fixed blocks ([Calendar events on the timeline](../features/google-calendar-sync.md#calendar-events-on-the-timeline)). Returns `{ "events": [{ "id", "title", "calendarTitle", "startMinutes", "endMinutes" }], "allDay": [{ "id", "title" }] }`. Minutes count from 00:00 of the date in the profile timezone (`profiles.timezone`, `UTC` when empty), from `0` to `1440`; an event crossing midnight is cut at it. Built by `loadBusyEvents` in `src/lib/integrations/google-calendar/busy.ts` from every calendar ticked as visible in Google (`selected: true`). Calendars answering `404`, or `403` other than a rate limit or quota, are skipped; a rate-limited calendar, or one over its quota (`403` with reason `dailyLimitExceeded` or `quotaExceeded`, not retried), fails the request with `502` instead of leaving a gap. Left out: LifeQuest's own synced events, cancelled events, timed events marked free and events the admin declined. `allDay` also holds all-day events marked free, timed events that cover the whole plan day and Out-of-office events (they do not block time). An untitled event is "Busy". Nothing is stored. `204` with no body when the connection is missing or not `connected`; `400` `Give the date as YYYY-MM-DD.`; `409` when access expired or the token can't be read (the connection is set to `error`); `502` for another Google failure.

### `POST /api/integrations/google-calendar/sync`

Runs one reconcile (`runCalendarSync` in `src/lib/integrations/google-calendar/sync.ts`) and returns `{ "created", "updated", "deleted", "remaining", "error" }`. `remaining` is the number of writes left for a further run, or `-1` when another run holds the lock; the after-save trigger asks again after 3 s (at most 3 times) while it is not 0. `204` with no body when there is no connection or it is not `connected`. The route exports `maxDuration = 60`. A Google failure does not change the status code: the run stops at the first failing write and the message is in `error`.

## External service configuration

| Variable | Used by | Notes |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | Chat and quest suggestions | Server-only |
| `OPENROUTER_MODEL` | Chat and quest suggestions | Defaults to `openai/gpt-4o-mini` |
| `OPENROUTER_SITE_URL` | OpenRouter referral header | Falls back to `NEXT_PUBLIC_APP_URL` |
| `USDA_FDC_API_KEY` | USDA search/detail/barcode | Server-only; provider is disabled when absent |
| `OPEN_FOOD_FACTS_USER_AGENT` | Open Food Facts | Descriptive user agent; has a local fallback |
| `SUPABASE_SECRET_KEY` | Account deletion, push reminders, the Notion export's service-only tables | Server-only; `SUPABASE_SERVICE_ROLE_KEY` is the legacy fallback (`src/lib/supabase/service.ts`) |
| `INTEGRATIONS_ENCRYPTION_KEY` | Encrypting stored integration secrets (Notion export) | Server-only; 32 bytes as base64. Without it the Notion routes answer `503` |

Provider contracts can change. Normalizers in `src/lib/nutrition/food-normalizers.ts` are the boundary between external JSON and the internal `NormalizedFood` model.


## Projects workspace APIs

The Projects workspace uses Supabase Data API tables/views and RPCs rather than new HTTP endpoints. `get_project_board` returns `{ version, tasks }` in one database snapshot. `reorder_project_tasks` accepts the project ID, expected version and full ordered main-task array (`id`, `status`, `sort_order`). Conflicts reject the transaction with `BOARD_CONFLICT`. Task family save/assign/delete RPCs use the expected task `updated_at` and reject stale writes with `TASK_CONFLICT`. Project metadata updates filter by the previously read `updated_at`. See the Projects additions in `data-model.md` for the full RPC inventory.

## Contacts RPCs
contacts_management provides ensure_contact_defaults, list_contacts (50 rows plus complete counts), get_contact_detail, contact_event_occurrences (maximum 800-day window), contact_reminders (profile timezone), save_contact_record, delete_contact_record, link_contact_resource, set_contact_occurrence and create_contact_occurrence_task. Existing edits/deletes require expected updated_at; stale edits raise CONTACT_CONFLICT. All execute as the owner with a trusted admin claim. Event preparation task creation locks the event and returns the same task for an existing occurrence.
