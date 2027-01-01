# Known constraints and technical debt

This is an honest description of the current application, not a promise that every item must be fixed immediately.

## Database reproducibility

- The visible migrations are additive feature migrations, not the complete original schema.
- Foundational tables such as `tasks` and `day_plans` are used but their creation migrations are not in the current repository history.
- `database.types.ts` mixes generated-style definitions with handwritten `MutableTable` mappings.
- `tasks` and `day_plans` are not represented as complete mappings in the main `Database` table map.

Impact: a new Supabase project cannot be recreated safely from this repository alone.

Recommended direction: export/reconstruct the production base schema, commit a verified baseline, then regenerate types.

## Sequential multi-table writes

The following flows are not fully atomic:

- Journal submission and all of its task/habit/day-plan/XP/streak side effects.
- Routine item replacement.
- City building placement plus coin deduction.
- Saved meal/recipe definition creation.
- Imported food upsert plus portion replacement.
- Ordinary task XP read/check/event/profile update.

Impact: a failure between writes can leave a partial result.

Recommended direction: move integrity-critical flows into ownership-checking database functions with idempotency keys where appropriate.

## Admin authorization split

The admin shell accepts server allowlists, while protected RLS/RPCs and nutrition APIs require `app_metadata.role=admin`.

Impact: an allowlisted user can enter `/admin` but receive database permission errors.

This is secure by default, but the setup is easy to misunderstand. Prefer the trusted claim for normal admin operation and keep allowlists as a recovery/development mechanism.

## Date and timezone consistency

All date keys now come from `src/lib/dates.ts`. The journal landing page and journal entry submission were moved onto the profile timezone, and a date picker bug that stored the previous day for every user east of Greenwich was fixed.

Quests were brought in line as well. Both challenge surfaces used to compute "today" from the browser while the RPCs behind them resolve it from the profile timezone, so the UI could enable a check-in the server then rejected as outside the window, or report a strict streak as broken while the server still accepted the day. `/quests` now resolves the day server-side and passes it down, and the two computations live in `src/lib/challenges.ts` as pure, unit-tested functions.

Tasks followed. `TaskList`/`TaskManager` now receive the day as a required prop, `tomorrowDateKey` was deleted in favour of `addDays(today, 1)`, and `taskViewForDate`, `groupTasks`, and `countTaskViews` take the day as a **required** argument instead of defaulting to `localDateKey()`. The default was the actual hazard: it let any caller reintroduce the browser day without saying so.

Every user-facing surface now resolves the day from the profile timezone on the server and passes it down as a date key.

Note also that the migrations fall back to `Europe/Berlin` when a profile has no timezone while the application falls back to `UTC`. `profiles.timezone` is non-null in the generated types, so neither fallback should fire; if the base schema is ever reconstructed (see *Database reproducibility* above), make the two agree.

## Waitlist persistence

`POST /api/waitlist` validates and logs a signup but does not save it to `waitlist_signups` or an email provider.

Impact: waitlist submissions are not durable.

## Landing-page traffic is approximate

The numbers on the Landing page traffic card ([Landing-page traffic](../features/landing-traffic.md)) are a rough picture, deliberately:

- Visitors are unique per UTC day only; a returning visitor counts again each day, and people sharing an IP and browser version on one day count once.
- Bot filtering is by user agent and prefetch header. A bot that imitates a browser is counted.
- The rate limit (40 events per ten minutes per visitor) lives in one serverless instance's memory.
- Until `SUPABASE_SERVICE_ROLE_KEY` is set and `anon` execute on `record_landing_event` is revoked, the function can be called directly, skipping the route's bot filter and rate limit.
- Visitors with Global Privacy Control or Do Not Track, and visitors whose blocker refuses the request, are not counted, while their waitlist signup still is. The signup rate can therefore read slightly high.
- Staging and preview deployments share the production database, so their landing-page visits are counted too.

## Evening review push

- The reminder needs the `pg_cron` schedule set up by hand in Supabase; without it nothing is sent.
- A failed send is not retried that day.
- On Sundays the push reminds about the evening review even though the dashboard shows the Weekly Review first.
- On iPhone and iPad, push only works once LifeQuest is added to the home screen (iOS 16.4+).

See [Push notifications](../features/push-notifications.md).

## Task completion time

Tasks store no completion time. "Done today" on `/tasks` and the evening recap read the day of a done task's last change (`updated_at`), so editing a task that was done earlier moves it to the day of the edit.

## Task bets

- Whether a task is really done is the user's own check-off. The limits (one bet per task, three a day, 20 coins each) cap what a dishonest check-off earns; nothing checks the work itself.
- A bet whose day has passed is settled the next time a task list opens (`/tasks` or the dashboard), not at midnight, so the loss and its notice can arrive late.
- Bets are not offered in Work, and there are no habit bets yet; the streak-goal bet for habits is the planned second step.
- Reopening a task after its bet was won keeps the coins; the task cannot be bet on again.

## Diary

- Images are links, not uploads. An image whose host goes away or blocks hotlinking disappears from the entry, and the host sees the reader's IP address when it loads.
- A diary entry is always for today; a missed day cannot be written afterwards.
- Only the Diary template makes diary entries for now; marking a Free Write as the day's diary is planned.

## Email links

Password reset and sign-up confirmation work end to end through `/auth/confirm` ([Authentication](../backend/auth-security.md#email-links)), with these limits:

- Until the LifeQuest templates are pasted into Supabase, emails use the default links to `/auth/callback`, which only work in the browser that asked for the email.
- Email confirmation is switched off in the hosted project until the dashboard steps in [Deployment](../operations/deployment.md#supabase-auth-email-setup) are done. Until then, anyone can sign up with an address they do not own.
- The links are one-time. A mail security scanner that opens every link before the user does uses the link up. The user then sees "That link has expired or was already used." and has to request a new one.

## PWA/offline behavior

- A web manifest exists, with `/icons/icon-192.png` and `/icons/icon-512.png` generated from `public/logo.svg`.
- `public/sw.js` handles web push only. There is no offline application shell or caching.
- Browser drafts and local food history provide limited resilience, but most features require Supabase connectivity.

Impact: the application is not generally usable offline.

## Testing gaps

- No end-to-end browser test framework is configured.
- RLS/security tests are not automated in the repository.
- Barcode and food-import route handlers lack dedicated route tests.
- The full journal multi-table submission pipeline is not integration-tested.
- Deployment smoke tests are manual.

## Observability

There is no dedicated error-monitoring, tracing, product analytics, or alerting integration in the repository.

Impact: failures are primarily found through browser, Vercel, Supabase, and provider logs.

## Experimental duplicate surfaces

- `/dashboard2` remains available alongside `/dashboard`.

Impact: behavior can drift and future contributors may update the wrong implementation.

`src/lib/city.ts` and `src/lib/city/city.ts` used to duplicate the entire building catalog and XP/unlock logic — the dashboard's "next unlock" preview read one copy while `/city` read the other, so an edit to one would silently desync from the other. Resolved by moving the "next unlock" display itself onto `/city` (`NextUnlockCard`, next to the building picker it's describing) and deleting `src/lib/city.ts`; every consumer now reads `src/lib/city/city.ts`.

## Knowledge scaling

The knowledge hub loads a bounded note collection for rich client-side filtering/linking.

Impact: large vaults will eventually require server-side search, pagination, or indexing.

## Third-party provider limits

- USDA requires configuration and is disabled without a key.
- Open Food Facts data quality and coverage vary.
- Provider responses can change.
- The application has per-request timeouts but no dedicated application-level provider rate limiter or cache layer.

Local foods remain the resilience path.

## Browser capability differences

- Workout sound/vibration depends on permission, user interaction, and device support.
- Camera barcode scanning depends on secure context, camera permission, and browser compatibility.
- Manual barcode entry remains necessary.

## Product scope constraints

These are intentional current boundaries:

- Workouts and nutrition are admin-only.
- Habits are daily and binary. Flexible weekdays and weekly targets ("3× a week"), with streaks and stats counting only due days, are the planned extension after the first beta; they are not promised in the app or in acquisition copy.
- Onboarding writes nothing before its last question, so reloading the page starts the questions over.
- Onboarding shows the hiker in a starter outfit (Trail Cap and Day Pack) that a new account does not own; on the dashboard it then wears what was bought, so hair and no pack until the first purchase.
- Habits and reflections kept flexible in plans saved before the planner dropped "Also today" stay in the plan's metadata but are no longer shown anywhere; they can only be planned again with a time.
- The dashboard's plan section shows time blocks only. They stay on their normal habit and journal pages either way.
- The dashboard hero moves for as long as the page is open (paused when scrolled out of view, or for good with its pause button). It is cheap CSS, but it is continuous motion on the main page; reduced motion turns it off. The avatar's strides are timed to the near path as a phone scales it; other widths scale the scene up to about 6% differently from the avatar, a slip too small to see. A viewer who paused the scene still sees the walk-in, with the path standing still, so its brisk strides run a little ahead of the ground for those 1.6 s.
- The dashboard hero's block scenes (the office during Deep Work, the jog during Exercise, the bench during a Break) are picked when the page loads. A block that starts or ends while the dashboard stays open changes the hiker only on the next load, and so does the bubble's "... until" line. Meetings, personal and other blocks have no scene yet and keep the plain walk. The pack the hiker takes off for the jog and the bench is not shown anywhere in the scene.
- The next-up card shows no journal streak and only counts reflections chosen in today's plan; a reflection the user writes without planning it does not appear there.
- "Add to your day" offers the training block only to admins with workouts, like the anchor step did before it.
- Timeline blocks and free-time gaps are drawn at true scale (1.2px per minute), so anything shorter than about 37 minutes is less than 44px tall. Such a block is still a full-width target, reachable by Tab with Enter opening its exact times; a short gap can also be filled through "Add to your day".
- The timeline's folded free time (two hours or more) is laid out from the blocks on every change; while a block is being dragged the layout is held still, so dragging a block into a folded stretch moves it through that stretch quickly and the stretch only opens around it when the drag ends.

- Journal and Today Plan drafts do not sync between devices.
- Admin work does not award XP/coins.
- Workout social features and licensed media are excluded.
- Nutrition excludes water, meal planning, full micronutrients, and health integrations.


## Challenge images are links, not uploads

Challenge and day images (`challenge_templates.cover_image_url`, `challenge_days.image_url`) are image links, like the article covers on `/learn`. Any https host is accepted, but only hosts in `next.config.ts` (`OPTIMIZED_IMAGE_HOSTS` in `src/lib/challenge-images.ts`, today `images.unsplash.com`) are resized by the image optimizer. Images from other hosts are loaded by the viewer's browser as they are, rendered `unoptimized` and without a referrer.

Impact:
- A large image on another host is downloaded at full size, and if that host removes or changes the file, the challenge shows a broken image. Adding a host to both `next.config.ts` and `OPTIMIZED_IMAGE_HOSTS` gets it resized.
- The viewer's browser contacts the image host directly, which sees the viewer's IP address (not which page, since no referrer is sent).
- There is no upload. Using own photos means hosting them somewhere, for example a public Supabase Storage bucket.

## Standalone metrics

Metrics (`metrics`, `metric_values`; behaviour in `docs/features/journal.md`) accept these compromises.

- No daily sums. A day holds one value and the latest write wins, so glasses of water cannot be added up through repeated logging; the user enters the running total. Sums and averages are not planned yet.
- The metric page shows 180 days. It loads the values of the last 180 days (the longest chart range), so older values are not listed in the history, cannot be edited or deleted there and are not on the chart; only the newest value overall (the one the log box starts from) is read regardless of age. There is no paging yet.
- No logging for past dates. A value is logged for today, or by a journal entry for the entry's day. Past values can be edited or deleted but a missing day cannot be added and a value cannot be moved to another day.
- The legacy tables and function are still in the database. `metric_targets`, `metric_legacy_fields` and `public.backfill_metric_values()` are no longer read by the application (`metric_legacy_fields` and the function only matter for the post-deploy re-run in `docs/operations/deployment.md`) and are to be dropped in a later migration. `config.track_as_metric` stays in `template_fields.config` unread, which keeps a rollback possible.
- Tracked fields on system templates are not migrated. The data migration converts only fields of user-owned templates (`journal_templates.user_id is not null`). The deployment pre-flight count in `docs/operations/deployment.md` must return 0 before the migration is applied; otherwise such fields would be skipped silently and the rollout is blocked.
- `metrics.template_id` ownership is enforced only by the UI. RLS on `metrics` checks `user_id`, not that the linked template belongs to the same user (a system template is legitimately linked by everyone), so a hand-written request could link a metric to another user's template id. The settings dialog only offers the user's own templates and the system templates. Such a link changes nothing for the template's owner: the metric is only asked for in entries of a template the owner of the metric can open.

## JARVIS

Compromises of the kiosk dashboard ([JARVIS command center](../features/jarvis.md)).

- No focus pause. A block can only run, be finished early or be cancelled; a cancelled block earns no XP.
- The Tasks screen lists at most 50 open tasks (`OPEN_TASK_LIMIT` in `src/lib/jarvis/data.ts`), earliest due first. The tab counts, and the focus task picker, show only those; a task beyond the 50th is invisible there until others are done. The same cap applies to the daily progress: `progress.total` counts the due tasks among those 50, so with more than 50 open tasks due, the total and the ring understate what is due.
- "Completed today" differs from the LifeQuest dashboard. JARVIS counts it from midnight in the profile timezone with its own query; the dashboard counts from UTC midnight. Around local midnight the two can disagree by the UTC offset. The two do not share a progress helper; the dashboard's UTC bounds are left as they are.
- The focus countdown can be about 1–3 seconds off and jump by a second on a refresh. The server-clock offset is measured against `serverNow` after the page has arrived and hydrated, so the network and hydration delay is part of it. The same offset dates local focus starts and finishes when deciding whether a refreshed snapshot is older than them, so a snapshot taken within those seconds of a local change can be judged on the wrong side; the next refresh corrects it.
- The Offline badge means "the reachability probe before a refresh failed" (`/logo.svg`, 5-second timeout, see [Refresh](../features/jarvis.md#refresh)). It appears only at the next scheduled refresh, visibility change or `offline` event, so a connection that drops between refreshes shows up to five minutes late. A server that answers the probe but fails the refresh with an error response still ends in `src/app/jarvis/error.tsx`, which retries every 30 seconds.
- Home shows tasks due today or overdue only, when any exist; it does not top the three slots up from other open tasks. With one task due, the list has one row even though more are open.
- Automationen is still a placeholder on `/jarvis/systeme`.
- The Assistent offers only two preset questions: no voice input and no free text (the kiosk has no keyboard), and no conversation history or follow-up questions.
- The Assistent uses the LifeQuest chat, so it works only for an admin account with the assistant enabled in Settings, and the chat's actions (creating or completing a task, creating or checking a habit) run without a confirmation step; JARVIS reports them afterwards.
- The Tag screen only displays: the day plan cannot be edited there and blocks cannot be checked off. "Fokus starten" on a plan block only opens the pre-filled focus screen; the start is a second tap there.
- Night mode times (20:00–06:00) and the 2-minute wake are constants in `src/lib/jarvis/night.ts`, not a setting. The panel's backlight stays on.
- The agenda shows LifeQuest data only (day plans, task due dates, contact occasions). External calendars (Google, Outlook, ICS) are not connected.
- Contact occasions show the event title and its kind, not the contact's name, because the occurrence data carries no name.
- JARVIS shows no metrics.

## Notion export

Compromises of the admin-only [Notion export](../features/notion-export.md).

- One way. LifeQuest writes to Notion and never reads it back. Edits made in Notion to a synced page's properties or body are overwritten the next time that answer changes in LifeQuest, because the page is rewritten from the answer. Pages and columns an admin adds in Notion are left alone.
- A page trashed by hand in Notion is not restored on its own. Notion reports a trashed page like a missing one, so the page is created again, and the sync record points to the new page, when its answer next changes. Answers that did not change are not touched, so until then the page stays in the trash.
- Admin only. The routes and the after-save trigger require a trusted admin (`app_metadata.role = admin`); the Settings card is shown to anyone `showAdminUi` admits, including admins who are only on the `ADMIN_EMAILS` / `ADMIN_USER_IDS` allowlists, and for them every call answers 403 "Trusted admin access required.". There is no OAuth, so an admin pastes an internal integration's secret.
- At most 25 writes per run, and a run stops starting new ones after 40 seconds. What is left waits for the next journal save (or for another "Save and sync"); there is no scheduled or background sync. A large backlog therefore arrives over several saves, except the first sync after connecting, whose dialog keeps asking until nothing is left.
- A save made while a sync run is going does not start another (the lock answers `remaining: -1`), and the running run may already have read the answers. That change reaches Notion with the next save.
- The after-save trigger is switched on when the `(app)` layout renders on the server (`notionSyncEnabled`). The Settings card re-renders the layout (`router.refresh()`) after the connect dialog closes and after **Disconnect**, but a status change seen anywhere else (a 401 from Notion turning the connection to `error`, another tab) applies only at the next render; until then saves either make a request the sync route answers with 204, or none at all. Neither loses data, since the next run reconciles everything.
- The answers and sync rows are read in pages of 1000 and the loop stops at the first short page. If the Supabase API's `max-rows` were set below 1000, only the first page would be read, and the sync would trash and recreate pages. The default is 1000.
- A sync failure is visible only on the Settings card (`last_error`); a journal save never reports it.
- An answer longer than 100 paragraphs of 2000 characters (200,000 characters) is cut in the page body.
- Choosing another database leaves the pages in the old one. Disconnecting keeps the pages in Notion and forgets which answer each belongs to, so connecting again to the same database creates them a second time.
- `INTEGRATIONS_ENCRYPTION_KEY` has no rotation: a new key makes every stored secret unreadable. The next route that needs the secret marks the connection `error` ("The saved secret can't be read. Reconnect to continue.") and each admin reconnects; the sync records are kept.

## Google Calendar sync

Compromises of the admin-only [Google Calendar sync](../features/google-calendar-sync.md).

- While the Google Cloud consent screen is in Testing, the refresh token expires after 7 days. The next sync then fails, the connection becomes `error` ("Google Calendar access expired. Reconnect to continue.") and the admin reconnects from Settings. Publishing the app would need Google's verification for the calendar scopes.
- Reconnecting stores status `setup` even when a calendar was chosen before. The chosen calendar and the sync rows are kept, but the sync answers `204` and the after-save switch stays off until the admin picks the calendar again in the card (it opens the picker after a successful return from Google, with the saved calendar preselected). Closing the picker without **Save and sync** leaves the card at **Choose a calendar** and nothing is sent.
- One way. LifeQuest writes to Google and never reads its events back into plans (the planner only displays them, see below). An event edited in Google is overwritten the next time its block changes; until then the edit stays.
- An event deleted in Google comes back only when its block changes (the update then finds it gone and creates it again).
- Only plans dated today or later are synced. Sync rows of past days are deleted, and their events stay in Google as they were.
- At most 50 writes per run, and none started after 40 seconds. The rest is asked for again up to 3 times (see the follow-up bullet below), then waits for the next save; there is no scheduled sync. The picker's **Save and sync** keeps asking until nothing is left.
- The trigger runs in the browser after a save. A save made while a run is going gets `remaining: -1`; the browser then asks again after 3 seconds, up to 3 times, and a newer save replaces that chain. If the other run is still going after the third follow-up (about 9 seconds), the change reaches Google only with the next save. The follow-ups need the page to stay open: closing it during the wait drops them. A journal entry triggers the sync only when its Day planner field has at least one block, so emptying a plan there does not remove its events until another save.
- An insert that times out (15 s) or fails with a `5xx` is not retried, because Google may have created the event anyway. If it had, the row was not saved and one run later the block's event is created a second time; the first stays until deleted by hand. Rate-limit refusals (`429`, rate-limit `403`) are retried, since Google applied nothing.
- An event created in Google whose row could not be saved (the function was cut off, or the database failed) has no row, so the next run creates the block's event a second time. The first one stays until deleted by hand.
- The after-save switch is set when the `(app)` layout renders (`calendarSyncEnabled`). The card re-renders the layout after the picker and after **Disconnect**; a status change seen elsewhere (expiry, another tab) applies at the next render.
- A sync failure is visible only on the Settings card (`last_error`); a plan save never reports it.
- Changing the calendar moves the events of today and later. If the old calendar can no longer be written to (`403`), its events stay there, also when the block was removed meanwhile (its row is dropped).
- Disconnecting keeps the events in Google and forgets which block each belongs to, so connecting again creates them a second time in the chosen calendar.
- Calendar events on `/plan` are read when the planner opens and not refreshed while it stays open; an event added in Google meanwhile appears after a reload.
- If the events can't be loaded, the planner works without them, so a plan can then be saved on top of an event.
- Every calendar ticked as visible in Google counts; there is no choice of calendars.
- Whole-day timed events (for example a multi-day trip), Out-of-office events and free all-day events show as chips and do not block time; only a timed event shorter than the whole plan day, not marked free, is a fixed span.
- On the autumn daylight-saving day, an event spanning the repeated hour can be dropped or shown shorter: events are placed by wall-clock date and time in the profile timezone (`src/lib/integrations/google-calendar/busy.ts`), and the repeated hour has the same wall-clock time twice.
- A drag stops at an event rather than jumping over it. To put a block on the other side, type its time in "Edit block".
- Blocks made from the priorities on the way into the timeline are placed without looking at events; any that land on one are flagged for "Space them out".
- The journal's Day planner field does not show calendar events.

## Journal insight defaults

Compromises of the admin route that sets insight defaults on system templates (`src/app/api/admin/templates/[id]/insight-defaults/route.ts`).

- It writes the fields one at a time, not in one transaction. If a write fails, the fields of the same request that were already written stay saved.
- Each field's `config` is read, changed and written back. A concurrent change to the same field's `config` between that read and the write can be overwritten.
