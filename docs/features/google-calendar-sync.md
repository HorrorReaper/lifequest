# Google Calendar sync

An admin-only experiment: a trusted admin connects Google Calendar in Settings, and every block of their plans dated today or later is kept as an event in a calendar they choose. The sync is one way, from LifeQuest to Google: nothing is read back into plans. `/plan` also shows the admin's Google events as fixed time; see [Calendar events on the timeline](#calendar-events-on-the-timeline).

Design: `docs/superpowers/specs/2026-12-11-google-calendar-sync-design.md`. Where it and this page differ, this page describes the code.

## Who can use it

Only a trusted admin: a signed-in user who is `isAdminUser` and has `app_metadata.role === 'admin'`. Every route checks this through `authenticatedAdminApi()` (`src/lib/admin-api.ts`), and so does the after-save switch (`calendarSyncEnabled`). The Settings card is only an interface filter: it is shown when `showAdminUi` is true (`src/app/(app)/settings/page.tsx`), so an admin who is only on the `ADMIN_EMAILS` / `ADMIN_USER_IDS` allowlists sees it, but every call answers 403 "Trusted admin access required." and connecting returns to Settings with "Only a trusted admin can connect Google Calendar." An admin previewing the app as a normal user does not see the card. See [Integrations](../backend/auth-security.md#integrations-notion-export-google-calendar-sync).

## Connecting

1. **Connect Google Calendar** on the Settings card is a link to `GET /api/integrations/google-calendar/connect`. The route stores a random `state` and a PKCE verifier in the `lq_gcal_oauth` cookie (httpOnly, `SameSite=Lax`, path `/api/integrations/google-calendar`, 10 minutes, `Secure` outside development) and sends the browser to Google's consent screen (offline access, consent always shown).
2. Google asks for two permissions: see the list of calendars (`calendar.calendarlist.readonly`) and manage events (`calendar.events`).
3. Google sends the browser to `GET /api/integrations/google-calendar/callback`. The route clears the cookie, checks `state`, exchanges the code with the verifier, checks that both permissions were granted (otherwise it revokes the token and stores nothing), and stores the refresh token encrypted (`encryptSecret`, `src/lib/integrations/crypto.ts`) with status `setup`. It then returns to `/settings?google-calendar=connected`.
4. After that return the card opens **Choose a calendar**: the calendars the admin can write to, the primary one first. The calendar saved before is preselected while it is still writable, otherwise the primary one. **Save and sync** saves the choice (`PUT /calendar`, status `connected`) and then runs the sync until nothing is left, showing "Sending to Google Calendar…" and "Sending to Google Calendar… N left". When another run holds the lock (`remaining: -1`) it waits 3 seconds and asks again. An error from the sync is shown in the dialog and keeps it open. Closing the dialog stops asking after the request in flight; the card then reloads its status and re-renders the `(app)` layout.

When connecting fails, the callback returns to `/settings?google-calendar=error&reason=<code>` and the card shows one sentence (`CONNECT_REASON_MESSAGES` in `src/lib/integrations/google-calendar/types.ts`; an unknown code shows the `failed` sentence):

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

### Expiry and reconnecting

While the Google Cloud consent screen is in **Testing**, Google lets a refresh token live 7 days. After that the next sync or calendar list fails with `invalid_grant`, the connection becomes `error` with "Google Calendar access expired. Reconnect to continue.", and the card offers **Reconnect**, which runs the same flow.

A reconnect replaces the token and keeps the chosen calendar (`settings`) and the sync rows, but it stores status `setup`, like a first connection (`saveSecret` in `src/lib/integrations/connection-store.ts`; the last error is cleared). While the status is `setup`, `POST /sync` answers 204 and the after-save switch is off, so nothing is sent until the admin picks the calendar again. The card opens the picker right after a successful return from Google (the saved calendar is preselected) and **Save and sync** sets `connected` and sends what changed meanwhile. If the picker is closed without saving, the card stays at **Choose a calendar**. Because the rows were kept, the events already in Google are updated or reused, not created a second time.

## What is sent

One event per plan block, for every `day_plans` row dated today or later, today taken in `profiles.timezone` (`UTC` when empty or unknown; `src/lib/integrations/google-calendar/plans.ts`). `buildEvent` in `src/lib/integrations/google-calendar/events.ts`:

- **Title:** the block title, or "Untitled block" when it is empty or not text.
- **Time:** the block's start and end on the plan's date, as local times in the profile timezone. An end of `24:00`, or an end not after the start, is on the next day. A block whose times cannot be read gets no event (and loses the one it had, as if removed).
- **Description:** what the block is (Main focus, Second task or Recharge for a priority; otherwise Task, Habit, Reflection or Training by its source; otherwise Plan block), a blank line, then "Planned in LifeQuest: <app URL>/plan". The app URL is `NEXT_PUBLIC_APP_URL`.
- **Reminders:** the calendar's default.
- **Status:** `confirmed`, so an event cancelled in Google comes back when it is updated.
- **Marker:** `extendedProperties.private` holds `lifequestBlockId` and `lifequestPlanDate`.

An update is detected by a SHA-256 over the title, description, start and end (`hashEvent`); the hash is stored in the sync row. LifeQuest only changes events it created itself. It knows them by the event ids in `calendar_synced_blocks`; other events in the chosen calendar are never read or changed by the sync.

## Sync

`runCalendarSync` (`src/lib/integrations/google-calendar/sync.ts`) is one reconcile run:

1. **Lock** the connection for 120 s (`LOCK_SECONDS`). Another run holding it: the run answers `remaining: -1` and does nothing.
2. **Check the calendar.** No chosen calendar ends the run with "Choose a calendar first." before anything is sent to Google.
3. **Refresh** the access token. Access tokens are never stored.
4. **Read** the plans dated today or later (`loadUpcomingPlans`) and all sync rows, both in pages of 1000. A failed read ends the run before any write and changes nothing.
5. **Plan** (`planCalendarSync`, `plan.ts`, pure): a block without a row gets a create; a row in another calendar than the chosen one gets a move (delete there, create here); a row whose content hash differs gets an update; a row whose block or plan is gone gets a delete. Creates, moves and updates go by date and start time, deletes last. Rows dated before today are left to step 7.
6. **Apply** at most 50 writes (`MAX_WRITES_PER_RUN`), one after another, and start none after 40 s (`MAX_RUN_MS`). The rest is counted in `remaining`. The first failing write stops the run; what was applied before it stays recorded.
   - An update of an event that is gone in Google (`404`/`410`) creates it again; a delete of one that is gone just drops the row.
   - A delete in a calendar other than the chosen one (the block's row still points to the old calendar) whose calendar refuses it (`403`) also just drops the row, like a move; the event stays there. A `403` on the chosen calendar stops the run.
   - A move whose old calendar refuses the delete (`403`) or no longer has the event (`404`/`410`) leaves it there and creates the new one.
7. **Prune** sync rows dated before today. Their events stay in Google as a record of past days. A run that stopped at an error does not reach this step.
8. **Finish:** store the time of the run, or the first error, and release the lock (only while the run still owns it). `invalid_grant` or a `401` also sets status `error`.

Each Google request gives up after 15 s (`REQUEST_TIMEOUT_MS`, "Google Calendar did not answer within 15 seconds. Try again later."); a `429` or a `403` with reason `rateLimitExceeded` or `userRateLimitExceeded` is retried once after `Retry-After` (1 s without it, at most 10 s), and so is a `5xx` of a read, patch or delete. A `5xx` (or a timeout) on the insert that creates an event is not retried, because Google may already have created it and a second insert would leave a duplicate; the run stops with the error and the next run creates the event. The route exports `maxDuration = 60`; a write started late can still be cut off, and its row is then not saved (see [Known limitations](../reference/known-limitations.md#google-calendar-sync)).

**When it runs:**

- after a plan is saved on `/plan` (`savePlanEdits` and `commitPlan` in `src/components/planning/TodayPlanner.tsx`);
- after a journal entry is saved that has a Day planner field with at least one block (`src/components/journal/entry-form.tsx`);
- from the picker's **Save and sync**.

The first two call `requestCalendarSync()` (`src/lib/integrations/google-calendar/request-sync.ts`), a `keepalive` POST that is never awaited and never fails the save. When the answer says work is left (`remaining` is `-1` because another run held the lock, or above 0 because the write cap was reached) it asks again after 3 seconds, at most 3 times per save, so a save made during a running sync is not lost. A newer save replaces a follow-up that is still waiting, and nothing more is sent once the switch is off or the answer is `204`, unreadable or has nothing left. It is switched on by `<CalendarSyncFlag>` (`src/components/integrations/CalendarSyncFlag.tsx`) in the `(app)` layout only when `calendarSyncEnabled(user)` is true: a trusted admin whose connection is `connected`. There is no scheduled sync.

## Calendar events on the timeline

For a trusted admin whose connection is `connected` (`calendarSyncEnabled`, the same switch as the after-save sync), `/plan` and the planner embedded in Work show the plan day's Google events as fixed time. `TodayPlanScreen` passes `calendarEventsEnabled`, and `useCalendarEvents` (`src/components/planning/useCalendarEvents.ts`) asks `GET /api/integrations/google-calendar/events?date=<plan date>` once when the planner opens. The planner is usable at once; the events appear when they arrive. They are not refreshed while the page stays open.

- **Which events:** events from every calendar ticked as visible in Google, except LifeQuest's own synced events, cancelled events, timed events marked free and events the admin declined (`loadBusyEvents` in `src/lib/integrations/google-calendar/busy.ts`). An event crossing midnight is cut at it; an untitled one shows as "Busy". Nothing is stored. A timed event marked free is left out, but an all-day event marked free is still shown as a chip. A timed event that, cut to the plan day, covers the whole day (a multi-day trip) and any Out-of-office event (`eventType` `outOfOffice`) show as chips too and do not block time, because they say "away" rather than "busy at these minutes"; a 00:00–23:00 event is still a fixed span. If a calendar is over its quota (`403` `dailyLimitExceeded` or `quotaExceeded`), the request fails (`502`) like a rate limit, so the day is not shown as free; the client does not retry it, since a daily cap will not clear in a second.
- **On the timeline** (`fixedEvents` on `PlanTimeline`): a striped, muted item with a calendar icon, title, times and the calendar's name. It can't be dragged, resized, tapped or tabbed to; its accessible name is "Calendar event: Standup, 10:00–10:30. Can't be changed here." All-day events, whole-day timed events and Out-of-office events are chips above the day ("All day: Holiday") and hold no time. Free time ("+ 45m free", Compact view) leaves events out.
- **Blocks fit around them:** dragging or arrow-moving a block stops at an event (`clampMoveToFixed`), lengthening stops at the next one (`clampResizeToFixed`), and later blocks carried along jump past events (`applyBlockTimeChange`). A block that already sat on an event can still be moved off it.
- **Dialogs:** "Edit block" names a time on an event at its field ("Overlaps calendar event “Standup” (10:00–10:30).") and disables Apply; a time past the event is allowed. A block that already sat on an event when the dialog opened can be edited (title, kind, ...) while its times stay unchanged; it stays flagged on the timeline and the plan save is still refused until it is moved or spaced out. In "Add to your day" the message is an error: the "Starts" field is `aria-invalid`, the message is a `role="alert"` tied to it by `aria-describedby`, and it holds the "Start at … instead" button. "Add to your day" shows the same message (see above) with "Start at … instead" and disables its confirm button; its suggested start skips events.
- **Conflicts:** a block on an event (saved before the event existed, or made from the priorities) is flagged like an overlap. The banner reads "A block overlaps a calendar event.", "Space them out" moves blocks past events too (`resolveOverlaps`), and saving is refused with "A block overlaps a calendar event. Choose “Space them out”, or move the block." (`fixedOverlapBlockIds` from `findTodayPlanBlockProblems`). Both save paths, the ritual's "Save plan" (`commitPlan`) and the editor's (`savePlanEdits`, also from the leave dialog), run the same check. A draft kept in the tab is not affected.
- **When loading fails:** "Calendar events couldn't be loaded. Your plan works without them." above the timeline, and no fixed time. When access expired or the token can't be read (`409`): "Google Calendar access expired. Reconnect in Settings.", with a link; the server has already set the connection to `error`.

The journal's Day planner field does not show calendar events.

## The Settings card

`GoogleCalendarCard` (`src/components/settings/GoogleCalendarCard.tsx`, "Google Calendar (experiment)"), under the Notion card in `src/components/settings/settings-form.tsx`:

| Status | The card shows |
| --- | --- |
| loading | a spinner |
| the call failed | the route's error text, for example "Google Calendar is not configured on this server." (`503`) or "Trusted admin access required." (`403`); otherwise "Google Calendar is unavailable right now." |
| `none` | **Connect Google Calendar** |
| `setup` | **Choose a calendar** and **Disconnect** |
| `connected` | the calendar, "N blocks" (blocks with an event), "Last synced <time>", **Change calendar** and **Disconnect** |
| `error` | the last error, **Reconnect** and **Disconnect** |

The last error, if any, is also shown in the other states (for example after a failed run that left the connection `connected`).

**Disconnect** asks "Disconnect Google Calendar? Events already in your calendar stay there.", revokes the token at Google (best effort), and deletes the connection and the sync rows (`DELETE /api/integrations/google-calendar`). If the request is refused or cannot be sent, the card shows "Could not disconnect Google Calendar. Try again." After every attempt it reloads its status and re-renders the `(app)` layout (`router.refresh()`), so the after-save switch follows. After the picker closes it does the same.

The card, the picker (`src/components/settings/GoogleCalendarDialog.tsx`, built on `src/components/ui/dialog.tsx`) and the Notion card share `src/components/settings/integration-client.ts`: the `call` JSON helper, `formatTime`, the `Load` state with `useIntegrationStatus`, and `useDisconnect` (the confirmation, the `DELETE` and the failure message).

## Data

- `integration_connections` with `provider = 'google_calendar'`: the encrypted refresh token, `settings` `{ calendarId, calendarTitle }`, status, lock, last sync and last error. Service-only.
- `calendar_synced_blocks`: one row per block with an event (`user_id`, `plan_date`, `block_id`, `calendar_id`, `event_id`, `content_hash`, `synced_at`). Service-only.

See [Data model](../backend/data-model.md). Migration: `supabase/migrations/20261211120000_google_calendar_sync.sql`.

## Setup

1. Apply `supabase/migrations/20261211120000_google_calendar_sync.sql` (after `20261210120000_integration_connections.sql`).
2. In Google Cloud: enable the Google Calendar API; configure the OAuth consent screen as External, in Testing, with the admin's Google account as a test user; create an OAuth client of type "Web application" with the redirect URI `<NEXT_PUBLIC_APP_URL>/api/integrations/google-calendar/callback` (and `http://localhost:3000/api/integrations/google-calendar/callback` for local work).
3. Set `GOOGLE_CALENDAR_CLIENT_ID` and `GOOGLE_CALENDAR_CLIENT_SECRET`. `INTEGRATIONS_ENCRYPTION_KEY`, the service-role key and `NEXT_PUBLIC_APP_URL` must already be set. Missing any of them: every route answers `503` and the card says Google Calendar is not configured (`connect` and `callback` redirect to Settings with `reason=config` instead).

See also [Deployment](../operations/deployment.md#integrations-admin-experiment) and [Getting started](../getting-started.md#integrations-admin-experiment).

## Tests

See [Testing and quality checks](../operations/testing.md#google-calendar-sync).

## Source locations

- `src/lib/integrations/google-calendar/`: `config.ts`, `oauth.ts`, `client.ts`, `busy.ts`, `events.ts`, `plan.ts`, `plans.ts`, `store.ts`, `sync.ts`, `route-context.ts`, `enabled.ts`, `request-sync.ts`, `types.ts`.
- `src/components/planning/useCalendarEvents.ts`, and the optional fixed spans in `src/lib/today-plan.ts` (`FixedSpan`, `clampMoveToFixed`, `clampResizeToFixed`, `fixedOverlapping`).
- `src/lib/integrations/`: `connection-store.ts`, `secret.ts`, `http.ts`, `enabled.ts`, `types.ts`, shared with the [Notion export](./notion-export.md).
- `src/app/api/integrations/google-calendar/`: the routes ([API](../backend/api.md#google-calendar-integration-apiintegrationsgoogle-calendar)).
- `src/components/settings/GoogleCalendarCard.tsx`, `GoogleCalendarDialog.tsx`, `integration-client.ts`; `src/components/integrations/CalendarSyncFlag.tsx`.
- `supabase/migrations/20261211120000_google_calendar_sync.sql`.

## Limitations

See [Known limitations](../reference/known-limitations.md#google-calendar-sync).
