# JARVIS command center

## Purpose

JARVIS is a touch-first kiosk dashboard at `/jarvis`, built for a 7" 1024×600 panel (a Raspberry Pi running Chromium in kiosk mode). It shows the time, a background photo, the signed-in user's LifeQuest tasks with daily progress, the day plan and a seven-day agenda, and a focus timer, and it is reached through a five-item navigation rail on the left.

It is a second front end on the same LifeQuest account and data. It adds no tables, RPCs or environment variables, and it uses the signed-in user's own Supabase session (no service role).

It lives in its own route segment, `src/app/jarvis/`, outside the `(app)` group. The LifeQuest `AppShell`, top bar, bottom navigation and overlays are therefore not loaded on the kiosk. The shell is a fixed 1024×600 box centered on the page (`src/components/jarvis/JarvisShell.tsx`); on a larger window it sits in the middle of a dark page.

The interface text is German (`lang="de"` on the layout).

## Screens

| Route | Source | What it shows |
| --- | --- | --- |
| `/jarvis` | `src/app/jarvis/page.tsx` | Home. Left: greeting, clock and date (`Clock.tsx`), the "Jetzt im Plan" panel (`PlanNowPanel.tsx`) and the focus tile. Right: daily progress ring with XP earned today, and "Als Nächstes" with up to three tasks. |
| `/jarvis/tag` | `src/app/jarvis/tag/page.tsx` | Tag: two link tabs (`TagTabs.tsx`), Plan (`?ansicht=plan`, the default) and Kalender (`?ansicht=kalender`). See [Tag screen](#tag-screen). |
| `/jarvis/focus` | `src/app/jarvis/focus/page.tsx` | Focus timer (`FocusTimer.tsx`): setup, or the running countdown. |
| `/jarvis/tasks` | `src/app/jarvis/tasks/page.tsx` | Progress panel above two tabs: "Heute & überfällig" and "Alle offenen" (`TaskBoard.tsx`), each with a count. |
| `/jarvis/systeme` | `src/app/jarvis/systeme/page.tsx` | Two cards side by side: Automationen ("Demnächst", `ComingSoonPanel` in `ComingSoon.tsx`, later n8n workflow control) and Assistent, a link panel with "Öffnen" to `/jarvis/systeme/assistent`. |
| `/jarvis/systeme/assistent` | `src/app/jarvis/systeme/assistent/page.tsx` | The assistant (`AssistantScreen.tsx`). See [Assistent](#assistent). |
| `/jarvis/automations` | `src/app/jarvis/automations/page.tsx` | Redirects to `/jarvis/systeme` (the former placeholder). |
| `/jarvis/assistant` | `src/app/jarvis/assistant/page.tsx` | Redirects to `/jarvis/systeme/assistent`. |

Behaviour of the home screen:

- The clock shows the profile timezone's time (`HH:mm`, 24-hour) and the long German date. It renders once from the server's `serverNow` so the server render and hydration agree, then switches to the client clock and re-renders once per minute, on the minute.
- The greeting depends on the local hour (`greetingFor` in `src/lib/jarvis/time.ts`): 05–10 Morgen, 11–17 Tag, 18–22 Abend, otherwise "Gute Nacht". The profile `username` is appended when set.
- "Als Nächstes" lists the first three tasks that are due today or overdue. When none are due it lists the first three open tasks instead. When some are due, it does not top the list up from other open tasks (see [Known limitations](../reference/known-limitations.md#jarvis)). With no open tasks it says "Alles erledigt – stark."
- "Jetzt im Plan" (`PlanNowPanel.tsx`) reads `todayPlan` from the snapshot and links to `/jarvis/tag`. It has four states: a running block (time range, title, a progress bar, "noch N Min" or "noch H Std M Min", and "Danach: HH:mm Titel" when another block follows); between blocks "Als Nächstes um HH:mm" with the title; after the last block "Tagesplan erledigt"; without blocks "Kein Tagesplan für heute" with the hint to create one in LifeQuest under "Plan". "Now" comes from `useLocalMinutes`, see [Tag screen](#tag-screen).
- The focus tile (`FocusTile.tsx`) links to `/jarvis/focus`. It reads "90-Min-Fokus starten" with no session, or "Fokus läuft" with the remaining time. It runs the same session hook as the focus screen (`useFocusSession`), so a block that runs out while Home is showing is closed as `completed` with the same XP toast instead of standing at 00:00.

Each task row is 72 px tall with a 56 px check target, shows "Überfällig", "Heute" or `DD.MM.` for the due date, and the priority (Hoch, Mittel, Niedrig).

Navigation (`NavRail.tsx`): a 96 px rail with Home, Tag, Fokus, Aufgaben, Systeme; each item is 120 px tall and as wide as the rail inside its right border. Home is active only on exactly `/jarvis`; the other items are active on their path and anything below it (`aria-current="page"`).

## Data

`loadJarvisSnapshot` in `src/lib/jarvis/data.ts` builds one `JarvisSnapshot` per request: a profile query first (its timezone sets "today" and the day bounds), then five queries in parallel (open tasks, tasks completed today, XP today, the active focus session, today's day plan). All are filtered by `user_id` explicitly:

| Field | Source |
| --- | --- |
| `timezone`, `displayName` | `profiles.timezone` (UTC when empty) and `profiles.username` |
| `openTasks` | `tasks`: top-level (`parent_task_id` null), not cancelled, not completed; earliest due first, undated last, then newest first; **at most 50** |
| `dueTasks` | the subset of `openTasks` with `due_date <= today` |
| `progress` | completed-today count (`tasks` with `is_completed` and `completed_at` inside today's UTC bounds, same filters) plus `dueTasks.length` |
| `xpToday` | sum of `xp_events.xp_amount` created inside today's bounds |
| `activeFocus` | the user's `focus_sessions` row with `status = 'active'` |
| `todayPlan` | `day_plans.blocks` of the row with `plan_date = today`, mapped by `toPlanBlocks` (`[]` without a row) |
| `serverNow` | `Date.now()` at the time of the snapshot, used by the client clock |

Any failed query throws, so the snapshot is all or nothing.

`src/lib/jarvis/server.ts` wraps the loader in React `cache()` as `getJarvisContext()`, so the layout and the page share one snapshot per request. It redirects a signed-out user to `/login?next=/jarvis`.

### "Today" and the day bounds

"Today" is the date in `profiles.timezone`, not the browser's or the server's. `src/lib/jarvis/day.ts` converts that local day into the UTC instants `[start, end)` used by the queries (`dayBoundsUtc`); it resolves the offset twice so daylight-saving switch days come out right. `msUntilNextLocalMidnight` feeds the midnight refresh.

### Progress

`dailyProgress` in `src/lib/jarvis/progress.ts`: `done` = tasks completed today; `total` = completed today + open tasks due today or overdue; `ratio` = `done / total`, or 0 when `total` is 0 (the panel then reads "Heute ist nichts fällig"). Overdue tasks stay in `total` until they are done, while the completed count starts again at midnight, so the ring restarts each day.

### Layout failures

`src/app/jarvis/layout.tsx` also calls `getJarvisContext()`, to pick the background and timezone. `error.tsx` does not wrap its own segment's layout, so the layout catches a failed snapshot (rethrowing Next control-flow errors such as the login redirect with `unstable_rethrow`) and renders the shell with UTC fallbacks. Only the three data screens (Home, Fokus, Aufgaben) call `getJarvisContext()` again; React's `cache()` replays the same rejection there and `src/app/jarvis/error.tsx` takes over inside the shell, so the navigation rail stays visible. The Tag screen loads its own data through `getJarvisDay()` (see [Tag screen](#tag-screen)); a failure there also ends in `error.tsx`. Systeme and the Assistent screen load no snapshot data: on them a failed snapshot only shows as the shell's UTC fallbacks (background and midnight refresh by the UTC date), with no retry screen; the next scheduled refresh tries again.

`error.tsx` shows "Verbindung wird wiederhergestellt …", retries on its own after 30 seconds (there is nobody at a kiosk to press a button) and has a "Jetzt neu laden" button.

## Tag screen

`/jarvis/tag` (`src/app/jarvis/tag/page.tsx`) shows the day plan and a seven-day agenda. Both views only display data; the plan is edited in LifeQuest under `/plan`, and nothing on this screen checks off tasks. The plan view links to a pre-filled focus screen (see [Plan view](#plan-view)), but the block is only started there. The view comes from `?ansicht` (`kalender` shows the agenda, anything else the plan); the tabs in `TagTabs.tsx` are links, so the selected view survives `router.refresh()`.

### Data

`loadJarvisDay` in `src/lib/jarvis/day-data.ts`, exposed request-cached as `getJarvisDay()` in `src/lib/jarvis/server.ts` (signed out → `/login?next=/jarvis/tag`), runs only on this screen. After the profile query (timezone, "today") it loads in parallel:

- today's `day_plans` row;
- `loadCalendarData` (`src/lib/calendar/calendar-data.ts`) for today to today + 6: day plans and top-level, not cancelled tasks by due date;
- `loadContactOccurrences` (`src/lib/contacts/data.ts`) for the same range. A failure here is caught: the agenda shows without occasions and `occasionsAvailable` is false. Any other failure throws.

When today's plan links tasks, one more query (`tasks`, `.in('id', …)`, filtered by `user_id`) fills each block's `taskCompleted`; a deleted task leaves it undefined.

### Plan view

`src/lib/jarvis/plan.ts` maps `DayPlanBlock`s with `toPlanBlocks`: a block links a task when `source_type` is `task`; an end earlier than the start counts as `24:00`; a block whose end equals its start, or with an unparsable time, is dropped. `planNow` uses `splitPlanByTime` from `src/lib/dashboard-plan.ts`, so blocks are sorted and classified exactly as on the LifeQuest dashboard (past = ended, current = the first block running now, upcoming = starting later), and adds the next block, the minutes left and the progress through the current block.

`PlanTimeline.tsx` lists the blocks as rows: past rows are dimmed and, when they link a task, show "erledigt" with a check or "offen" in `--jv-warn`; the current row has an accent border, a progress bar and the time left; on mount and whenever the current block changes it is scrolled to the middle of the list. Without blocks the view shows the same empty state as the Home panel.

The current block and the next block (`planNow().next`) carry a 56 px "Fokus starten" link built by `focusHref`: `/jarvis/focus?dauer=N`, plus `&aufgabe=<taskId>` when the block links a task. `focusMinutesFor` sets `N` to the time left for a running block and to the full length for a block that has not started, clamped to 1–240; it follows the minute tick, so the link stays current. The focus screen pre-fills duration and task from these parameters (see [Focus timer](#focus-timer)); the link itself starts nothing.

"Now" is the minute of the day in the profile timezone (`minutesNowInTimezone`). `useLocalMinutes` (`src/components/jarvis/useLocalMinutes.ts`) renders first from the loader's `serverNow`, so server render and hydration agree, then switches to the client clock and re-renders once per minute, on the minute. It is shared by the plan view and the Home panel.

### Kalender view

`buildAgenda` in `src/lib/jarvis/agenda.ts` builds exactly seven days, today to today + 6, in the profile timezone. Each day has a label ("Heute", "Morgen", then the German short weekday and date such as "Mo, 30.11."); today and tomorrow also carry the weekday and date as a second part ("Heute · Sa, 28.11."). Entries per day, in this order:

1. the day plan, when the day has one: "Tagesplan · N Blöcke · HH:mm–HH:mm" (earliest start to latest end; "1 Block" in the singular);
2. contact occasions, by title: the kind as a word (Geburtstag, Jahrestag, Gedenktag, Termin for `custom`) and the event title, e.g. "Geburtstag · Anna";
3. tasks due that day: open before done, then by title (German collation). Done tasks are dimmed and struck through.

`AgendaList.tsx` renders a day without entries as "Nichts geplant", and adds "Anlässe gerade nicht verfügbar" below the list when occasions could not be loaded. The list scrolls by touch.

## Assistent

`/jarvis/systeme/assistent` (`src/components/jarvis/AssistantScreen.tsx`) asks the LifeQuest chat (`POST /api/chat`, see [API](../backend/api.md)) preset questions; there is no keyboard on the kiosk. The questions are `ASSISTANT_QUESTIONS` in `src/lib/jarvis/assistant.ts`: "Was steht heute an?" and "Was sollte ich als Nächstes tun?". It is reached from the Assistent card on Systeme, and the rail keeps "Systeme" active.

- Left: one large tile per question (about 140 px high); the last asked one is highlighted in the accent colour. Right: the answer panel. Before the first question it reads "Tippe links auf eine Frage.".
- A tap calls `ask(question)` in `useAssistant.ts`, which posts `{ messages: [{ role: 'user', content: question }] }` to `/api/chat`. Each tap is a fresh, single question; there is no conversation history. While waiting the panel reads "JARVIS denkt nach …" and both tiles are disabled; a second ask is ignored. After 30 seconds the request is aborted.
- The reply is rendered with `react-markdown`, limited to paragraphs, lists, emphasis and strong text, and scrolls by touch. The asked question stands above it.
- The chat may run one of its actions. When the response reports `status: 'completed'` for `create_task`, `complete_task`, `create_habit` or `check_habit`, the panel shows "✓ Aufgabe angelegt", "✓ Aufgabe abgehakt", "✓ Habit angelegt" or "✓ Habit abgehakt" (`assistantActionNotice`), a toast repeats it and `router.refresh()` reloads the data. Journal analysis and `none` change nothing and show no notice.
- Errors are shown in German (`assistantErrorMessage`), never the server's English text: 401 "Du bist abgemeldet. Melde dich in JARVIS neu an.", 403 (no admin account or the assistant not enabled) "Schalte den Assistenten in LifeQuest unter Einstellungen ein.", 503 "Der Assistent ist noch nicht eingerichtet.", the timeout "JARVIS hat zu lange auf eine Antwort gewartet.", anything else "JARVIS konnte gerade nicht antworten.". An "Erneut fragen" button repeats the last question.
- Voice input is planned for later; it is meant to call the same `ask(question)`.

## Checking off tasks

`src/components/jarvis/useTaskCheckOff.ts` (used by `TaskList` on Home and Tasks):

1. The row turns done immediately (dimmed, struck through, button disabled).
2. `completeTaskWithReward` (`src/lib/tasks.ts`) marks the task complete and awards 5 XP **once per task**; a task that was already rewarded earns nothing again.
3. A toast shows "Erledigt · +N XP" with the XP actually gained (or "Erledigt" when none was paid) for 5 seconds with a "Rückgängig" action, and the page data is refreshed.
4. Undo calls `toggleTask(…, false)` and reopens the task. XP already paid stays, and so do bets that were settled by the completion; checking the task off again pays nothing more.
5. If saving fails, the row reverts and "Aufgabe konnte nicht gespeichert werden." appears. If undo fails, "Rückgängig hat nicht geklappt." appears.

## Focus timer

`/jarvis/focus` reuses the existing focus-session RPCs through `src/lib/focus-session-actions.ts`: `start_focus_session`, `start_committed_focus_session` and `finish_focus_session`. It changes no SQL.

Setup:

- Duration 1–240 minutes (`clampFocusMinutes` in `src/lib/jarvis/time.ts`), default 90, changed in steps of 5 with the minus and plus buttons, or by the presets 25, 50, 90 and 120.
- Pre-fill from a plan block: `src/app/jarvis/focus/page.tsx` reads `?dauer` and `?aufgabe` through `focusPrefill` (`src/lib/jarvis/time.ts`). Only a single numeric `dauer` counts (clamped to 1–240, otherwise 90), and `aufgabe` only when it is one of the open tasks (otherwise no task). They become the timer's starting duration and linked task; a running session is still shown instead.
- "Aufgaben verknüpfen" opens a dialog with the open tasks; one to three can be linked (none is also allowed). Starting with linked tasks calls `start_committed_focus_session`; starting without calls `start_focus_session`. Both RPCs return the session row as jsonb (the already running session if there is one), and `src/lib/focus-session-actions.ts` passes it on as a `FocusSessionRow`, so nothing is read back.
- A failed start shows "Fokus konnte nicht gestartet werden."

Running:

- A ring and the remaining time, with the linked tasks, "Abschließen" and "Abbrechen". Cancelling asks for confirmation first ("Abgebrochene Blöcke bringen keine XP."); "Abschließen" closes the block as completed before the time is up.
- The block closes itself as `completed` when it reaches zero, through one `setTimeout` for the remaining time (not a per-second poll). A session that is already expired when the page loads is closed at once. The attempt is made once per session and snapshot (`${session.id}|${serverNow}`); if it fails, "Die Fokus-Sitzung konnte nicht beendet werden." appears, the "Abschließen" button stays available, and the next refresh tries once more. A toast reports "Fokus abgeschlossen · +N XP" when XP was paid.
- The screen follows the refreshed snapshot. Each new `serverNow` replaces the local session with the snapshot's `activeFocus` (`useFocusSession` in `src/components/jarvis/useFocusSession.ts`), so a block started, cancelled or finished on another device shows up at the next refresh; a block cancelled elsewhere stops counting. Two exceptions keep a local change from being undone: while a start or finish is in flight the snapshot waits until it has settled, and a snapshot taken before the last local start or finish (compared in server time through the clock offset) is ignored.
- There is **no pause**.
- Linked task ids that are no longer in the open-task list (completed elsewhere) are dropped before sending and from the picker state, and the selection is cleared after a block finishes.

Clock accuracy: a kiosk clock can drift, so the countdown follows the server. `useClockOffset` (`src/components/jarvis/useCountdown.ts`) measures server time minus client time once per `serverNow` value (it changes only when the page data refreshes), and `remainingSeconds` applies it. Only `FocusCountdown.tsx` (and the home tile) re-render each second through `useCountdown`; the rest of the focus screen does not. Before the offset is known the countdown renders from `serverNow`, so server and client markup match. A countdown that appears after the page was loaded starts from the real clock instead of the old snapshot. The offset is not exact: `serverNow` is taken when the server renders, and the client measures against it only after the response has arrived and hydrated, so the network and hydration delay is folded in. The countdown can therefore be about 1–3 seconds off and jump by a second when a refresh brings a new offset (see [Known limitations](../reference/known-limitations.md#jarvis)).

Dialogs use `JarvisDialogContent`, which carries the theme (dialogs portal to `<body>`, outside the themed shell) and removes the backdrop blur through the optional `overlayClassName` prop of `DialogContent` in `src/components/ui/dialog.tsx`; blur is too expensive for the kiosk's GPU. `TabsList` in `src/components/ui/tabs.tsx` has a `size` variant (`default` or `touch`) that the task tabs use for larger touch targets.

## Night mode

`src/components/jarvis/NightMode.tsx`, mounted in `JarvisShell.tsx`, covers the whole 1024×600 box from **20:00 to 06:00** in the profile timezone (`NIGHT_START_MINUTES` and `NIGHT_END_MINUTES` in `src/lib/jarvis/night.ts`; `isNight` handles the window across midnight). It shows a black screen with only the time (`HH:mm`, display font, 20 % opacity), no photo and no navigation. The clock moves to another of six positions every 5 minutes (`nightClockOffset`), so nothing burns into the panel.

A tap anywhere wakes the kiosk for 2 minutes (`NIGHT_WAKE_MS`), after which night mode returns. The wake is handled on `click` on the overlay itself, so the tap never reaches the button underneath. "Now" comes from `useLocalMinutes`, seeded by the layout's `serverNow` (the snapshot's, or the render time when the snapshot failed), so the overlay switches on at 20:00 without a refresh. Auto-refresh keeps running underneath. The browser cannot switch the panel's backlight off, so black still glows slightly.

## Refresh

`src/components/jarvis/AutoRefresh.tsx` calls `router.refresh()`:

- every 5 minutes;
- when the page becomes visible again;
- one second after each local midnight in the profile timezone, so "today", the progress, the day plan, the agenda and the background roll over.

Before every refresh, scheduled or on recovery, it probes the server: a `HEAD` request for `/logo.svg` with `cache: 'no-store'` and a 5-second timeout (`AbortController`). `navigator.onLine` alone is not enough: with Wi-Fi up but the internet down it stays true, and in Next 16.2 a `router.refresh()` that fails at network level falls back to a hard browser navigation, which would leave the kiosk on Chromium's error page. The probe file sits outside the `/jarvis/:path*` proxy matcher, so it needs no session. While `navigator.onLine` is false the probe fails without a request.

When the probe fails (no network, a timeout, or a non-2xx response) the page is not refreshed. An "Offline" badge appears at the top right, and a 30-second retry starts that probes again and refreshes once as soon as the server answers, then clears the badge and stops. The badge also appears when the page loads offline or an `offline` event fires; the `online` event triggers the same probe-then-refresh. Overlapping triggers share one probe, so the `online` event and a retry tick cannot both refresh.

`src/app/jarvis/error.tsx` and its 30-second retry take over only when the server answers with an error response while rendering, not when it cannot be reached.

## Theme

Tokens (`--jv-bg`, `--jv-panel`, `--jv-edge`, `--jv-accent`, `--jv-text`, `--jv-muted`, `--jv-warn`, plus derived scrim and rail colours) live in `src/app/jarvis/jarvis.css` under `[data-jarvis-theme='cyan']`. JARVIS components use only these variables. The shared primitives they reuse (dialog, tabs, the sonner toaster, the progress ring) read the LifeQuest/shadcn variables instead, so `[data-jarvis-theme]` maps those to the JARVIS tokens: `--background`, `--popover` and `--primary-foreground` to `--jv-bg`; `--foreground`, `--card-foreground` and `--popover-foreground` to `--jv-text`; `--card` to `--jv-panel`; `--primary` and `--ring` to `--jv-accent`; `--muted` (the progress-ring track) to 15 % of `--jv-accent`; `--muted-foreground` to `--jv-muted`; `--border` and `--input` to `--jv-edge`. No LifeQuest colour reaches the kiosk, whichever LifeQuest theme the browser profile has. A new theme is a new `[data-jarvis-theme='name']` block with the same `--jv-*` tokens, selected by the attribute in `JarvisShell.tsx` and `JarvisDialogContent.tsx`. The same file also holds the kiosk behaviour: no mouse cursor on coarse pointers, no text selection, a short fade-in per screen (off under reduced motion), and no overscroll bounce. The bounce is stopped on `html:has([data-jarvis-theme])` and its `body`, because the page scrolls on the root element (`:has()` needs Chromium 105, below the kiosk's 116). The display font (Space Grotesk) is loaded in the layout.

## Backgrounds

`src/lib/jarvis/backgrounds.ts` lists eight photos in `public/images/jarvis/backgrounds/` with a German alt text and a credit. They must not live under `public/jarvis/`: the proxy matcher `/jarvis/:path*` in `src/proxy.ts` also matches public files, and the image optimizer fetches the source without the session cookie, so it would be redirected to `/login` and every image would fail with a 400. `backgroundForDate` picks one per local day from the day number, so the picture is stable all day and changes at midnight, cycling through the list. `JarvisShell.tsx` renders the photo with `next/image` (`fill`, `sizes="1024px"`, `preload`, which replaced the `priority` prop deprecated in Next 16). The default image optimizer serves it as WebP; the global `images.formats` in `next.config.ts` is left at its default, so there is no AVIF variant. A dark gradient (`.jv-scrim`) keeps text readable over the photo. The photos are used under the Unsplash License; credits are in `THIRD_PARTY_NOTICES.md`. Adding a photo means a file, an entry in the list and an entry in the notices file.

## Access and kiosk setup

- Every route requires a signed-in user with completed onboarding. `/jarvis/:path*` is in the middleware matcher in `src/proxy.ts`. A signed-out request goes to `/login?next=<path>`, and after signing in the user lands back on that JARVIS path. `/login` honours only JARVIS paths as `next`; the `next` handling and why `safeNextPath` is strict are in [Authentication, authorization, and privacy](../backend/auth-security.md).
- On the kiosk, open `/jarvis` on the production domain and sign in once; the session persists in the browser profile. No extra Supabase redirect URL or second deployment is needed.
- Browser floor: Chromium 116 (the Pi's current version). Avoid CSS or JavaScript features newer than that.
- Kiosk autostart, the display mode and the operating system are outside this repository.

## Tests

See [Testing and quality checks](../operations/testing.md#jarvis-tests).
