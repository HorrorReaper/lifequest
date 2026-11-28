# JARVIS command center

## Purpose

JARVIS is a touch-first kiosk dashboard at `/jarvis`, built for a 7" 1024×600 panel (a Raspberry Pi running Chromium in kiosk mode). It shows the time, a background photo, the signed-in user's LifeQuest tasks with daily progress, and a focus timer, and it is reached through a five-item navigation rail on the left.

It is a second front end on the same LifeQuest account and data. It adds no tables, RPCs or environment variables, and it uses the signed-in user's own Supabase session (no service role).

It lives in its own route segment, `src/app/jarvis/`, outside the `(app)` group. The LifeQuest `AppShell`, top bar, bottom navigation and overlays are therefore not loaded on the kiosk. The shell is a fixed 1024×600 box centered on the page (`src/components/jarvis/JarvisShell.tsx`); on a larger window it sits in the middle of a dark page.

The interface text is German (`lang="de"` on the layout).

## Screens

| Route | Source | What it shows |
| --- | --- | --- |
| `/jarvis` | `src/app/jarvis/page.tsx` | Home. Left: greeting, clock and date (`Clock.tsx`) above the focus tile. Right: daily progress ring with XP earned today, and "Als Nächstes" with up to three tasks. |
| `/jarvis/focus` | `src/app/jarvis/focus/page.tsx` | Focus timer (`FocusTimer.tsx`): setup, or the running countdown. |
| `/jarvis/tasks` | `src/app/jarvis/tasks/page.tsx` | Progress panel above two tabs: "Heute & überfällig" and "Alle offenen" (`TaskBoard.tsx`), each with a count. |
| `/jarvis/automations` | `src/app/jarvis/automations/page.tsx` | "Demnächst" placeholder (`ComingSoon.tsx`) for later n8n workflow control. |
| `/jarvis/assistant` | `src/app/jarvis/assistant/page.tsx` | "Demnächst" placeholder for a later AI assistant. |

Behaviour of the home screen:

- The clock shows the profile timezone's time (`HH:mm`, 24-hour) and the long German date. It renders once from the server's `serverNow` so the server render and hydration agree, then switches to the client clock and re-renders once per minute, on the minute.
- The greeting depends on the local hour (`greetingFor` in `src/lib/jarvis/time.ts`): 05–10 Morgen, 11–17 Tag, 18–22 Abend, otherwise "Gute Nacht". The profile `username` is appended when set.
- "Als Nächstes" lists the first three tasks that are due today or overdue. When none are due it lists the first three open tasks instead. When some are due, it does not top the list up from other open tasks (see [Known limitations](../reference/known-limitations.md#jarvis)). With no open tasks it says "Alles erledigt – stark."
- The focus tile links to `/jarvis/focus`. It reads "90-Min-Fokus starten" with no session, or "Fokus läuft" with the remaining time.

Each task row is 72 px tall with a 56 px check target, shows "Überfällig", "Heute" or `DD.MM.` for the due date, and the priority (Hoch, Mittel, Niedrig).

Navigation (`NavRail.tsx`): Home, Fokus, Aufgaben, Automationen, Assistent. Home is active only on exactly `/jarvis`; the other items are active on their path and anything below it (`aria-current="page"`).

## Data

`loadJarvisSnapshot` in `src/lib/jarvis/data.ts` builds one `JarvisSnapshot` per request from four parallel queries, all filtered by `user_id` explicitly:

| Field | Source |
| --- | --- |
| `timezone`, `displayName` | `profiles.timezone` (UTC when empty) and `profiles.username` |
| `openTasks` | `tasks`: top-level (`parent_task_id` null), not cancelled, not completed; earliest due first, undated last, then newest first; **at most 50** |
| `dueTasks` | the subset of `openTasks` with `due_date <= today` |
| `progress` | completed-today count (`tasks` with `is_completed` and `completed_at` inside today's UTC bounds, same filters) plus `dueTasks.length` |
| `xpToday` | sum of `xp_events.xp_amount` created inside today's bounds |
| `activeFocus` | the user's `focus_sessions` row with `status = 'active'` |
| `serverNow` | `Date.now()` at the time of the snapshot, used by the client clock |

Any failed query throws, so the snapshot is all or nothing.

`src/lib/jarvis/server.ts` wraps the loader in React `cache()` as `getJarvisContext()`, so the layout and the page share one snapshot per request. It redirects a signed-out user to `/login?next=/jarvis`.

### "Today" and the day bounds

"Today" is the date in `profiles.timezone`, not the browser's or the server's. `src/lib/jarvis/day.ts` converts that local day into the UTC instants `[start, end)` used by the queries (`dayBoundsUtc`); it resolves the offset twice so daylight-saving switch days come out right. `msUntilNextLocalMidnight` feeds the midnight refresh.

### Progress

`dailyProgress` in `src/lib/jarvis/progress.ts`: `done` = tasks completed today; `total` = completed today + open tasks due today or overdue; `ratio` = `done / total`, or 0 when `total` is 0 (the panel then reads "Heute ist nichts fällig"). Overdue tasks stay in `total` until they are done, while the completed count starts again at midnight, so the ring restarts each day.

### Layout failures

`src/app/jarvis/layout.tsx` also calls `getJarvisContext()`, to pick the background and timezone. `error.tsx` does not wrap its own segment's layout, so the layout catches a failed snapshot (rethrowing Next control-flow errors such as the login redirect with `unstable_rethrow`) and renders the shell with UTC fallbacks. The page calls `getJarvisContext()` again; React's `cache()` replays the same rejection there and `src/app/jarvis/error.tsx` takes over inside the shell, so the navigation rail stays visible.

`error.tsx` shows "Verbindung wird wiederhergestellt …", retries on its own after 30 seconds (there is nobody at a kiosk to press a button) and has a "Jetzt neu laden" button.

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
- "Aufgaben verknüpfen" opens a dialog with the open tasks; one to three can be linked (none is also allowed). Starting with linked tasks calls `start_committed_focus_session` and reads the new session back, because that RPC returns nothing. Starting without calls `start_focus_session`, which returns the already running session if there is one.
- A failed start shows "Fokus konnte nicht gestartet werden."

Running:

- A ring and the remaining time, with the linked tasks, "Abschließen" and "Abbrechen". Cancelling asks for confirmation first ("Abgebrochene Blöcke bringen keine XP."); "Abschließen" closes the block as completed before the time is up.
- The block closes itself as `completed` when it reaches zero, through one `setTimeout` for the remaining time (not a per-second poll). A session that is already expired when the page loads is closed at once. The attempt is made once per session; if it fails, "Die Fokus-Sitzung konnte nicht beendet werden." appears and the "Abschließen" button stays available. A toast reports "Fokus abgeschlossen · +N XP" when XP was paid.
- There is **no pause**.
- Linked task ids that are no longer in the open-task list (completed elsewhere) are dropped before sending and from the picker state, and the selection is cleared after a block finishes.

Clock accuracy: a kiosk clock can drift, so the countdown follows the server. `useClockOffset` (`src/components/jarvis/useCountdown.ts`) measures server time minus client time once per `serverNow` value (it changes only when the page data refreshes), and `remainingSeconds` applies it. Only `FocusCountdown.tsx` (and the home tile) re-render each second through `useCountdown`; the rest of the focus screen does not. Before the offset is known the countdown renders from `serverNow`, so server and client markup match. A countdown that appears after the page was loaded starts from the real clock instead of the old snapshot.

Dialogs use `JarvisDialogContent`, which carries the theme (dialogs portal to `<body>`, outside the themed shell) and removes the backdrop blur through the optional `overlayClassName` prop of `DialogContent` in `src/components/ui/dialog.tsx`; blur is too expensive for the kiosk's GPU. `TabsList` in `src/components/ui/tabs.tsx` has a `size` variant (`default` or `touch`) that the task tabs use for larger touch targets.

## Refresh

`src/components/jarvis/AutoRefresh.tsx` calls `router.refresh()`:

- every 5 minutes;
- when the page becomes visible again;
- one second after each local midnight in the profile timezone, so "today", the progress and the background roll over.

While `navigator.onLine` is false these scheduled refreshes are skipped. An "Offline" badge appears at the top right when the page loads offline or an `offline` event fires. While it shows, a 30-second retry checks `navigator.onLine` as a safety net for a missed `online` event; on reconnecting (the `online` event or the retry) the badge clears and the page refreshes once.

"Online but the server is unreachable" is not covered by the badge; a failing refresh ends in `error.tsx` and its 30-second retry.

## Theme

Tokens (`--jv-bg`, `--jv-panel`, `--jv-edge`, `--jv-accent`, `--jv-text`, `--jv-muted`, `--jv-warn`, plus derived scrim and rail colours) live in `src/app/jarvis/jarvis.css` under `[data-jarvis-theme='cyan']`. Components use only these variables. A new theme is a new `[data-jarvis-theme='name']` block with the same tokens, selected by the attribute in `JarvisShell.tsx` and `JarvisDialogContent.tsx`. The same file also holds the kiosk behaviour: no mouse cursor on coarse pointers, no overscroll bounce, no text selection, and a short fade-in per screen (off under reduced motion). The display font (Space Grotesk) is loaded in the layout.

## Backgrounds

`src/lib/jarvis/backgrounds.ts` lists eight photos in `public/images/jarvis/backgrounds/` with a German alt text and a credit. They must not live under `public/jarvis/`: the proxy matcher `/jarvis/:path*` in `src/proxy.ts` also matches public files, and the image optimizer fetches the source without the session cookie, so it would be redirected to `/login` and every image would fail with a 400. `backgroundForDate` picks one per local day from the day number, so the picture is stable all day and changes at midnight, cycling through the list. A dark gradient (`.jv-scrim`) keeps text readable over the photo. The photos are used under the Unsplash License; credits are in `THIRD_PARTY_NOTICES.md`. Adding a photo means a file, an entry in the list and an entry in the notices file.

## Access and kiosk setup

- Every route requires a signed-in user with completed onboarding. `/jarvis/:path*` is in the middleware matcher in `src/proxy.ts`. A signed-out request goes to `/login?next=<path>`; the `next` handling and why `safeNextPath` is strict are in [Authentication, authorization, and privacy](../backend/auth-security.md).
- On the kiosk, open `/jarvis` on the production domain and sign in once; the session persists in the browser profile. No extra Supabase redirect URL or second deployment is needed.
- Browser floor: Chromium 116 (the Pi's current version). Avoid CSS or JavaScript features newer than that.
- Kiosk autostart, the display mode and the operating system are outside this repository.

## Tests

See [Testing and quality checks](../operations/testing.md#jarvis-tests).
