# Google Calendar sync of the daily plan (admin experiment): design

Date: 2026-12-11. Status: approved in conversation, not yet planned.

## Goal

An admin can connect their Google account, pick one of their calendars, and every block of their daily plan (today and any later plan) is kept as an event in that calendar, automatically after each plan save. In turn, `/plan` shows the events of their visible Google calendars as fixed blocks that the plan has to fit around. It is an experiment, visible and usable only by trusted admins. It is the second integration after the [Notion export](2026-12-10-notion-export-design.md) and reuses its connection table, encryption, admin checks and sync pattern. The branch `feat/google-calendar-sync` starts from `feat/notion-export` for that reason.

## Decisions

| Question | Decision |
| --- | --- |
| Direction | Blocks are written to the chosen calendar. Edits made to those events in Google are overwritten when the block changes in LifeQuest. Events from the admin's visible calendars are read for `/plan` only and are never stored or written back. |
| Calendar events on `/plan` | Shown as fixed blocks that cannot be moved, resized or edited. No block can be placed on one. Events come from every calendar ticked as visible in Google (`selected`), except LifeQuest's own synced events, cancelled and declined events, and timed events marked free (an all-day event marked free is still shown as a chip). Whole-day timed events and Out-of-office events show as chips and do not block time. |
| Conflicts with events | An existing block that overlaps an event (for example a meeting added later in Google) is flagged, the conflict banner shows, and **Space them out** moves blocks past events. Saving is refused while a block overlaps an event. |
| Phasing | Phase 1: the sync to Google. Phase 2: the events on `/plan`. Same branch and spec, each phase reviewed on its own. |
| Which calendar | One the admin picks from their calendars with access role `owner` or `writer`. |
| Which blocks | All blocks of a plan: priorities, tasks, habits, reflections, breaks, general blocks, training. |
| Which days | Every `day_plans` row with `plan_date` today or later, today taken in the profile timezone. Past days are never touched. |
| Reminders | The calendar's default (`reminders.useDefault: true`). |
| How to connect | Google OAuth 2.0 (authorization code with PKCE, offline access), handled entirely on the server. |
| OAuth app status | The admin keeps the Google consent screen in **Testing** with themselves as a test user. Google then expires the refresh token after 7 days; the card asks to reconnect. |
| Sync engine | A full reconcile on each call, as for Notion. No queue, no cron. |
| Trigger | A background request from the browser after each successful plan save. |

## Google APIs

Plain `fetch`, no SDK dependency.

- **OAuth** (`src/lib/integrations/google-calendar/oauth.ts`):
  - Authorization: `https://accounts.google.com/o/oauth2/v2/auth` with `client_id`, `redirect_uri`, `response_type=code`, `scope`, `access_type=offline`, `prompt=consent` (so a refresh token is returned on every connect), `include_granted_scopes=false`, `state`, `code_challenge` and `code_challenge_method=S256`.
  - Scopes: `https://www.googleapis.com/auth/calendar.calendarlist.readonly` (list the calendars) and `https://www.googleapis.com/auth/calendar.events` (create, change and delete events).
  - Token: `POST https://oauth2.googleapis.com/token`, form-encoded. With `grant_type=authorization_code` (code, verifier, redirect URI, client id and secret) on connect; with `grant_type=refresh_token` at the start of every run. The access token lives only in memory for that run.
  - The token response's `scope` must contain both scopes. Google lets the user untick scopes on the consent screen; a missing scope fails the connect with reason `scopes`.
  - Revoke: `POST https://oauth2.googleapis.com/revoke` with the refresh token, on disconnect. Best effort: a failure is logged (without the token) and the disconnect goes on.
  - A refresh answered with `400 invalid_grant` (expired after 7 days in Testing, or revoked) ends the run with status `error` and "Google Calendar access expired. Reconnect to continue."
- **Calendar API** (`client.ts`, base `https://www.googleapis.com/calendar/v3`, `Authorization: Bearer <access token>`):
  - `GET /users/me/calendarList?minAccessRole=writer`, following `nextPageToken`: the picker's list (`id`, `summary`, `primary`).
  - `POST /calendars/{calendarId}/events`: create.
  - `PATCH /calendars/{calendarId}/events/{eventId}`: update. The body always includes `status: "confirmed"`, so an event that was deleted in Google but still exists as `cancelled` is restored. (To be confirmed against the live API in the manual check; if Google refuses, a `404`/`410` path below still recreates it.)
  - `DELETE /calendars/{calendarId}/events/{eventId}`: delete.
  - `GET /users/me/calendarList` (all access roles, following `nextPageToken`) and `GET /calendars/{calendarId}/events?timeMin=…&timeMax=…&singleEvents=true&orderBy=startTime&maxResults=250`, following `nextPageToken`: the events shown on `/plan` (phase 2).
  - Every request has a 15 s timeout. A `429` or a `403` with reason `rateLimitExceeded` or `userRateLimitExceeded` is retried once after `Retry-After` seconds (1 s without the header, capped at 10 s); so is a `5xx`, except on the insert (`POST`): Google may have applied it, and a second insert would leave a duplicate event. An insert that fails with a `5xx` or times out is not retried (a duplicate can still appear one run later if the row was not saved).
  - A `404` or `410` on update or delete means the event is gone (see [Sync](#sync)).

## Event content

Built by `events.ts` from one block, its plan date and the profile timezone (`profiles.timezone`, `UTC` when empty).

- `summary`: the block title, trimmed; "Untitled block" when empty or not a string.
- `start` / `end`: `{ dateTime: "<plan_date>T<HH:mm>:00", timeZone: <profile timezone> }`. An `end_time` of `24:00`, or one not after `start_time`, ends on the next day (`24:00` becomes `00:00` of the next day). Google resolves daylight-saving changes from the time zone.
- `description`: a first line naming what the block is, then a link: "Planned in LifeQuest: `<app URL>/plan`".
  - First line: the priority when there is one ("Main focus", "Second task", "Recharge"), otherwise the source ("Task", "Habit", "Reflection", "Training"), otherwise "Plan block".
  - App URL: `NEXT_PUBLIC_APP_URL`.
- `reminders: { useDefault: true }`.
- `extendedProperties.private`: `lifequestBlockId`, `lifequestPlanDate`. A marker only; the sync never searches Google by it.

A block whose start or end is not a valid `HH:mm` is skipped (no event, no error). A second block with the same id in one plan is skipped.

## Data model

New migration `supabase/migrations/20261211120000_google_calendar_sync.sql`, additive.

- `integration_connections.provider`: the check constraint is replaced to allow `('notion', 'google_calendar')`. For `google_calendar`:
  - `secret_ciphertext` holds the refresh token, encrypted by `src/lib/integrations/crypto.ts`.
  - `settings` holds `calendarId` and `calendarTitle`.
  - `status`: `setup` after the OAuth callback, `connected` once a calendar is saved, `error` after `invalid_grant`, a `401` from Google, or a token that cannot be decrypted.
  - `last_synced_at`, `last_error` and `sync_locked_until` are used as for Notion.
- New `public.calendar_synced_blocks`:

  | Column | Type | Notes |
  | --- | --- | --- |
  | `user_id` | uuid | references `auth.users`, on delete cascade |
  | `plan_date` | date | the plan the block belongs to |
  | `block_id` | text | `DayPlanBlock.id` |
  | `calendar_id` | text | the calendar the event is in |
  | `event_id` | text | Google's event id |
  | `content_hash` | text | SHA-256 of the event content last sent |
  | `synced_at` | timestamptz | default `now()` |

  Primary key (`user_id`, `plan_date`, `block_id`). Service-only: RLS on, no policies, `revoke all` from `anon` and `authenticated`.

## Server code

`src/lib/integrations/google-calendar/`, laid out like `src/lib/integrations/notion/`:

- `types.ts`: settings, view, calendar, synced row.
- `oauth.ts`: auth URL, PKCE pair and state, code exchange, refresh, revoke, scope check.
- `client.ts`: `createCalendarClient(accessToken, { fetch, sleep })`: `listCalendars`, `insertEvent`, `patchEvent`, `deleteEvent`, and `GoogleApiError` (status, reason).
- `events.ts`: `buildEvent(block, planDate, timeZone, appUrl)`.
- `plan.ts`: `hashEvent` and the pure `planCalendarSync(blocks by date, synced rows, calendarId, today)`.
- `plans.ts`: `loadUpcomingPlans(supabase, userId, today)` reads `day_plans` (`plan_date >= today`), paged and ordered, and throws on a failed read.
- `store.ts`: `createCalendarStore(db)`, the same shape as the Notion store (connection, owned lock with token, finish run, `markBroken`, paged sync rows).
- `sync.ts`: `runCalendarSync(...)`.
- `config.ts`: `googleCalendarConfigured()`, true when the client id, client secret, `INTEGRATIONS_ENCRYPTION_KEY`, the service key and `NEXT_PUBLIC_APP_URL` are all set.
- `request-sync.ts`, `enabled.ts`: the after-save trigger and its switch, as for Notion.

Pieces both integrations need move to `src/lib/integrations/` without behaviour changes, for example the JSON response helper, the admin and configuration route context, and `readSecret`. Each integration keeps its own store and sync.

## Routes

Under `src/app/api/integrations/google-calendar/`. All require a trusted admin (`authenticatedAdminApi`) and answer `503` "Google Calendar is not configured on this server." when `googleCalendarConfigured()` is false. JSON responses are `Cache-Control: private, no-store`. The refresh token is never returned.

| Route | Behaviour |
| --- | --- |
| `GET /` | The view: `status` (`none`, `setup`, `connected`, `error`), `calendarId`, `calendarTitle`, `lastSyncedAt`, `lastError`, `syncedCount`. |
| `DELETE /` | Revoke (best effort), delete the connection and all sync rows. Events stay in Google. |
| `GET /connect` | Creates `state` and a PKCE verifier, sets them in an `httpOnly`, `SameSite=Lax` cookie scoped to `/api/integrations/google-calendar` and valid for 10 minutes (`Secure` outside development), then redirects to Google. Signed-out or non-admin requests, and missing configuration, redirect to `/settings?google-calendar=error&reason=<code>` instead of answering JSON. |
| `GET /callback` | Clears the cookie. Checks the admin, that `state` equals the cookie's, Google's `error` parameter, the code exchange, and the granted scopes. Stores the encrypted refresh token with `saveSecret` (status `setup`; existing sync rows are kept, so a reconnect continues where it was). Redirects to `/settings?google-calendar=connected`, or to `/settings?google-calendar=error&reason=<code>`. |
| `GET /calendars` | The writable calendars `{ calendars: [{ id, title, primary }] }`. `409` without a connection. |
| `PUT /calendar` | `{ calendarId }`, checked against the writable calendars. Saves `calendarId` and `calendarTitle`, and sets the status to `connected`. |
| `GET /events?date=YYYY-MM-DD` | Phase 2. The day's events from the visible calendars, see [Calendar events on the timeline](#calendar-events-on-the-timeline-phase-2): `{ events: [{ id, title, calendarTitle, startMinutes, endMinutes }], allDay: [{ id, title }] }`, times as minutes from 00:00 (0 to 1440) in the profile timezone. `204` when not `connected`. `400` "Give the date as YYYY-MM-DD." for a malformed date. `409` when access expired or the token can't be read. |
| `POST /sync` | One run, `maxDuration = 60`. `204` when there is no connection or it is not `connected`. Otherwise `200` with `{ created, updated, deleted, remaining, error }`, as for Notion. |

Reason codes: `denied` (the user cancelled at Google), `state` (missing, expired or mismatched), `scopes` (a scope was not granted), `exchange` (Google refused the code), `config` (not configured), `forbidden` (not a trusted admin), `failed` (storing the connection failed). The card turns each into a sentence.

A token that cannot be decrypted in `calendars`, `calendar` or `sync` marks the connection `error` with "The saved Google access can't be read. Reconnect to continue." and answers `409`, as for Notion.

## Sync

`runCalendarSync`:

1. **Lock** the connection (owned token, 120 s). Another run holding it: `remaining: -1`, nothing else happens.
2. **Check the calendar**: none chosen ends the run with "Choose a calendar first." before Google is contacted.
   **Refresh** the access token. `invalid_grant` ends the run (status `error`, expiry message).
3. **Read** the plans dated today or later, in the profile timezone, and all sync rows. A failed read ends the run and changes nothing.
4. **Plan** (pure):
   - A block without a row gets a create.
   - A row whose calendar is not the chosen one gets a delete in its calendar, then a create in the chosen one. In the old calendar, a `403`, `404` or `410` counts as done. The same holds for a plain delete of a row that still points to an old calendar (a `403` drops the row); a `403` on the chosen calendar stops the run.
   - A row whose hash differs gets an update.
   - A row whose block is no longer in its plan, or whose plan is gone, gets a delete. Only rows dated today or later count.
   - Unchanged blocks are left alone.
   - Order: dates ascending, creates and updates by start time, deletes last.
5. **Apply** at most 50 writes, one after another, and start none after 40 s. What is left counts in `remaining`.
   - create: insert the event, then save the row.
   - update: patch. On `404`/`410`, insert a new event and point the row to it.
   - delete: delete. On `404`/`410` (and `403` in a calendar other than the chosen one), just drop the row.
6. **Prune** the sync rows dated before today. Only rows are deleted; their events stay as a record of past days.
7. **Finish**:
   - No error: store `last_synced_at` and clear `last_error`.
   - Otherwise: store the message and stop at the first failing write, keeping what was already applied.
   - A `401` from Google also sets status `error`.

## UI

- **`GoogleCalendarCard`** (`src/components/settings/`), shown under the Notion card when `isAdmin`:

  | State | The card shows |
  | --- | --- |
  | loading | — |
  | `503` | "Google Calendar is not configured on this server." |
  | `none` | **Connect**: a link to `/api/integrations/google-calendar/connect`, a full navigation, not `fetch`. |
  | `setup` | **Choose a calendar** and **Disconnect** |
  | `connected` | The calendar title, the number of synced blocks, the last sync, **Change calendar** and **Disconnect**. |
  | `error` | The last error, **Reconnect** (the connect link) and **Disconnect**. |

  When `?google-calendar=connected` is on the URL, the picker opens. With `…=error&reason=…`, the card shows the reason's sentence. Either way the query parameter is then removed with `router.replace`.
- **`GoogleCalendarDialog`**: one step built on `src/components/ui/dialog.tsx`. A native radio list of the writable calendars, the primary one marked, the current one preselected, with **Save and sync**.
  - Saving calls `PUT /calendar`, then loops `POST /sync` until `remaining` is 0, the answer has no count (`204`), or an `error` arrives. On `-1` it waits 3 s.
  - It shows "Sending to Google Calendar… N left".
  - On close, and after **Disconnect**, it calls `router.refresh()` so the layout's trigger switch follows the status.
- **Trigger:**
  - `TodayPlanner` calls `requestCalendarSync()` after a successful `savePlanEdits` and `commitPlan`. The call is still fire-and-forget, but it follows up: when the answer's `remaining` is `-1` (another run holds the lock) or above 0 (write cap reached) it asks again after 3 s, at most 3 times, so a save made during a running sync is not dropped. A newer call replaces a chain that is still waiting; the chain stops when the switch is turned off, on `204` or an unreadable answer.
  - `entry-form` calls it after a journal save that wrote at least one Day planner field.
  - The `(app)` layout switches it on for a trusted admin whose Google Calendar connection is `connected` (`calendarSyncEnabled`), through a flag component like `NotionSyncFlag`.

## Calendar events on the timeline (phase 2)

**Loading.** When `/plan` mounts for an admin whose connection is `connected` (the same switch as the after-save trigger), `TodayPlanner` fetches `GET /api/integrations/google-calendar/events?date=<plan date>`. The planner is usable at once; the events are added when they arrive. They are fetched again when the page is opened again, not polled.

**Server side** (`src/lib/integrations/google-calendar/busy.ts`, pure apart from the client calls):

- The calendars are those in the calendar list with `selected: true` (ticked as visible in Google). A calendar whose events cannot be read (`404`, or `403` other than a rate limit or a quota) is skipped; a rate-limited calendar, or one over its quota (`403` with reason `dailyLimitExceeded` or `quotaExceeded`), fails the request (`502`) so the day is not shown partly empty. A quota `403` is not retried by the client: a daily cap will not clear in a second (`isQuota403` in `client.ts`).
- Google is asked for a day either side of the plan date in UTC (`timeMin` `<date-1>T00:00:00Z`, `timeMax` `<date+2>T00:00:00Z`, wide enough for any offset). Each event is then placed on the plan day by its wall-clock date and time in the profile timezone (`Intl.DateTimeFormat`), which also handles daylight-saving days.
- Left out:
  - events with `extendedProperties.private.lifequestBlockId` (LifeQuest's own synced events);
  - `status: cancelled`;
  - timed events with `transparency: transparent` (marked free); an all-day event marked free is still shown;
  - events where the attendee with `self: true` has `responseStatus: declined`.
- All-day events (`start.date` instead of `start.dateTime`) go to `allDay` and do not block time. So do timed events that, after placement on the plan day, cover the whole day (start `0`, end `1440`, such as a multi-day trip) and events with `eventType: outOfOffice`: they are chips with their title, not fixed spans. A 00:00–23:00 event stays a fixed span.
- Timed events are converted to minutes from 00:00 in the profile timezone and cut to the day: a start before 00:00 becomes `0`, an end after midnight becomes `1440` (shown as `24:00`). Events left with no length are dropped. An event held by two visible calendars is kept once.
- The result is sorted by start; an untitled event is "Busy".
- The response is `Cache-Control: private, no-store`. Event data is never stored.

**Fixed spans in the planner.** The overlap helpers in `src/lib/today-plan.ts` get an optional `fixed` argument, a list of `FixedSpan` (`id`, `title`, `startMinutes`, `endMinutes`, optional `calendarTitle`); the route's events are passed as they are. Without it (or with an empty list) every helper behaves exactly as today, so plans without a connection and the journal's Day planner field are unchanged.

- `firstFreeStart(blocks, from, duration, fixed)`: also skips fixed spans.
- `fixedOverlapping(fixed, start, end)` returns the events a span runs into, and `describeFixedOverlap(span)` words the dialog message.
- `clampMoveToFixed(originStart, duration, nextStart, fixed)` and `clampResizeToFixed(originStart, originEnd, nextEnd, fixed)` clamp a drag or arrow-key change: a move stops at the span's edge on the side the block came from; a resize stops at the next span's start. Spans the block already overlapped when the gesture began are ignored, so a block can be moved off an event.
- `applyBlockTimeChange(blocks, id, patch, fixed)`:
  - The edited block itself is not clamped: a time typed in "Edit block" may jump past an event, and the dialog refuses a time on one. Drags and arrow keys are clamped before the call (above).
  - The tail then moves as today. Any tail block that lands on a fixed span is pushed past it, then later blocks are pushed past that block, keeping order and lengths. A pushed block that would run past the end of the day ends at 23:59; an overlap that leaves is flagged.
- `resolveOverlaps(blocks, fixed)`: places blocks in order, each at the first grid start after the previous block that does not touch a fixed span. A block with no room after an event (one running to midnight) stays where it is, still flagged.
- `findTodayPlanBlockProblems(blocks, fixed)`: also returns `fixedOverlapBlockIds`. The planner treats them like overlapping blocks: the conflict banner shows, "Space them out" resolves both kinds, and saving is refused with "A block overlaps a calendar event. Choose “Space them out”, or move the block."
- `timelineSegments` counts fixed spans as busy, so "+ 45m free" labels and Compact view folding leave events out of free time.

**Timeline.** `PlanTimeline` gets an optional `fixedEvents` prop:
- They render in the same column at true height.
- Their look is distinct: a muted, hatched fill, a calendar icon, the title and times, and "Google Calendar" (or the calendar title) as the second line.
- They are not draggable, have no resize bar, ignore taps and are not in the block tab order. Each is a list item with the accessible name "Calendar event: <title>, <start>–<end>. Can't be changed here."
- All-day events are chips above the timeline: "All day: <title>".
- Dragging or arrow-key moving a block goes through `clampMoveToFixed` / `clampResizeToFixed`, then `applyBlockTimeChange` with the spans, so the block visibly stops at an event.

**Dialogs.**
- `BlockEditorDialog`: a start or end on an event shows "Overlaps calendar event “<title>” (10:00–10:30)." at the field and disables Apply. A block already on an event when the dialog opened can be edited (title, kind, ...) while its times stay unchanged; it stays flagged and the plan save is still refused until it is moved or spaced out. The ripple preview uses the fixed spans.
- `AddToDayDialog`: shows the same message as an error on the start field (`aria-invalid`, `role="alert"`, with the "Start at … instead" button inside), disables the confirm button, and its "Start at … instead" uses `firstFreeStart` with the fixed spans.

**States.**
- Loading: no message. The timeline gains the events when they arrive.
- Failed (network, `5xx`, timeout): a muted line above the timeline, "Calendar events couldn't be loaded. Your plan works without them.", and no fixed spans.
- `409` because access expired or the token is unreadable: "Google Calendar access expired. Reconnect in Settings." The server has already set the connection to `error`. No fixed spans.
- Not connected: no request.

## Security

- The refresh token is encrypted at rest. It is never logged, returned, or put in an error message or a redirect URL. Access tokens are never stored.
- `state` and the PKCE verifier protect the callback against forged or replayed redirects. The callback only accepts a `state` equal to the cookie's, the cookie lasts 10 minutes, and it is cleared on every callback.
- The client secret is server-only (`GOOGLE_CALENDAR_CLIENT_SECRET`, no `NEXT_PUBLIC_` prefix).
- The redirect URI is built from `NEXT_PUBLIC_APP_URL` and must match one registered in Google Cloud exactly. For local work, also register `http://localhost:3000/api/integrations/google-calendar/callback`.
- The integration only changes events it created itself. It knows them by the event ids in its own table; other events in the chosen calendar are never read or changed.

## Setup

1. Apply `supabase/migrations/20261211120000_google_calendar_sync.sql` (after the Notion migration).
2. In Google Cloud:
   - enable the Google Calendar API;
   - configure the OAuth consent screen (External, **Testing**, with the admin's Google account as a test user);
   - create an OAuth client of type "Web application" whose redirect URI is `<NEXT_PUBLIC_APP_URL>/api/integrations/google-calendar/callback`.
3. Set `GOOGLE_CALENDAR_CLIENT_ID` and `GOOGLE_CALENDAR_CLIENT_SECRET`. `INTEGRATIONS_ENCRYPTION_KEY`, the service key and `NEXT_PUBLIC_APP_URL` must already be set.
4. Sign in as a trusted admin and use the card in Settings.

## Testing

Vitest, with Google mocked by a fake `fetch`:

- **`oauth.test.ts`**: the auth URL parameters, an S256 challenge that matches its verifier, the code exchange, the scope check, the refresh, `invalid_grant`, and revoke.
- **`client.test.ts`**: the paged calendar list, insert, patch (with `status: confirmed`), delete, the timeout, one retry on 429, rate-limit 403s and 5xx (not on the insert), and `GoogleApiError`.
- **`events.test.ts`**: the times in the profile timezone, an end of `24:00` and an end before the start, the description lines, an empty title, and invalid times skipped.
- **`plan.test.ts`**: create, update on a changed hash, nothing when unchanged, delete of a removed block or plan, a calendar switch, past rows ignored, the order, and duplicate block ids.
- **`sync.test.ts`**:
  - the write cap and the 40 s budget;
  - the lock (`-1`);
  - gone events on update and delete;
  - the old calendar's `403`/`404`/`410` counted as done, on a move and on a delete;
  - `invalid_grant` and a `401` setting status `error`;
  - a failed read changing nothing;
  - pruning.
- **`store.test.ts`** and **`plans.test.ts`**: paged reads and failures.
- **Route tests**:
  - the callback's `state` mismatch, Google's `error`, missing scopes, and success (secret stored encrypted, redirect);
  - `connect` redirecting instead of answering JSON;
  - `503` when not configured;
  - `409` when the token can't be decrypted;
  - the view never containing the token;
  - `PUT /calendar` rejecting a calendar that is not writable.
- **Phase 2**:
  - `busy.test.ts`: selected calendars only, a calendar answering `403` (not a rate limit or quota) skipped, a rate-limit or quota `403` thrown, own/cancelled/free/declined events left out (a free all-day event kept as a chip), all-day, whole-day timed and Out-of-office events split off, clipping at both midnights, timezone conversion, an untitled event shown as "Busy";
  - `today-plan.test.ts`: every helper unchanged without fixed spans; with them, the drag clamp from both sides, the resize clamp, the tail jumping past an event, `resolveOverlaps`, `firstFreeStart`, `fixedOverlapBlockIds`, free segments;
  - the `/events` route: `204`, `400`, `409`;
  - `PlanTimeline`: fixed events rendered and not interactive, all-day chips;
  - `BlockEditorDialog` and `AddToDayDialog` messages;
  - `TodayPlanner`: the load-failed and expired lines, save refused on an event overlap.
- **Component tests**: the card's states and redirect messages, the picker's save-and-sync loop and its `router.refresh()`, and the trigger in `TodayPlanner` (both save paths) and in `entry-form`.

Manual check by the admin, as a test user:

1. Connect.
2. Pick a calendar.
3. Save a plan and see the events.
4. Move a block and remove one.
5. Delete an event in Google, then change its block.
6. Switch calendars.
7. Phase 2: add a meeting in Google, open `/plan`, see it fixed, try dragging a block onto it, add a block on it, use **Space them out**.
8. Disconnect.

## Documentation

- New `docs/features/google-calendar-sync.md`.
- Updates to:
  - `docs/backend/api.md`, `docs/backend/data-model.md`, `docs/backend/auth-security.md`;
  - `docs/routes.md`;
  - `docs/operations/testing.md`, `docs/operations/deployment.md`;
  - `docs/getting-started.md`;
  - `docs/reference/known-limitations.md`, `docs/reference/repository-map.md`;
  - `docs/features/planning-tasks-habits.md`: saving a plan triggers the sync for a connected admin, and a new section "Calendar events on the timeline";
  - the README's feature list.
- Known limitations to state:
  - the 7-day expiry while the consent screen is in Testing;
  - one way only, so Google edits are overwritten when the block changes;
  - an event deleted in Google comes back only when its block changes;
  - only plans dated today or later are synced, and events of past days stay as they were;
  - at most 50 writes per run;
  - the trigger only runs in the browser after a save;
  - calendar events are read when `/plan` opens and not refreshed while it stays open;
  - if the events cannot be loaded, the plan can be saved on top of them.

## Not included

- Calendar events in the journal's Day planner field.
- Choosing which calendars count as busy (all visible ones do).
- Choosing block types.
- Past days.
- A dedicated LifeQuest calendar.
- Event colours.
- Non-admin users.
- Google's app verification.
