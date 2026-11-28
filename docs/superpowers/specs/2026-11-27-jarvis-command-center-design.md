# JARVIS – Personal Command Center (v1) — Design

Date: 2026-11-27
Status: approved (2026-11-27)

## Goal

A dark, cinematic, touch-first dashboard inside LifeQuest at `/jarvis`, shown full-screen in Chromium kiosk mode on a Raspberry Pi 4 with a 7" 1024×600 touch panel. v1 shows the time, a motivating background, LifeQuest tasks with daily progress, and a LifeQuest focus timer (90 minutes by default), with navigation between Home, Focus, Tasks, Automations and Assistant.

## Decisions

| Topic | Decision |
|---|---|
| Placement | Route inside LifeQuest (not a separate app) |
| Data | The existing LifeQuest Supabase project, through the signed-in user's session and RLS |
| Auth | Normal LifeQuest login; the session persists in the kiosk's Chromium profile. No service-role access |
| Focus timer | Real LifeQuest focus sessions via the existing RPCs; XP as in LifeQuest; no pause |
| Tasks | Shown and checked off with XP; creating/editing stays in LifeQuest |
| Backgrounds | 8 curated, freely licensed photos bundled with the app |
| Language | German UI |
| Automations, Assistant | Navigation entries with a "Demnächst" placeholder panel |

## Architecture and routing

- New top-level segment `src/app/jarvis/`, outside the `(app)` route group, so the LifeQuest `AppShell`, its overlays and stats are not loaded on the kiosk.
- Routes:
  - `/jarvis`: Home
  - `/jarvis/focus`: Focus
  - `/jarvis/tasks`: Tasks
  - `/jarvis/automations`: placeholder
  - `/jarvis/assistant`: placeholder
- `src/app/jarvis/layout.tsx`:
  - checks `auth.getUser()` and redirects to `/login` without a user
  - renders the fixed 1024×600 canvas, the background and the navigation rail
  - loads the JARVIS display font via `next/font`
- `src/proxy.ts`: add `/jarvis/:path*` to the matcher so sessions are refreshed and the onboarding gate applies.
- Components live in `src/components/jarvis/`. Existing primitives from `src/components/ui/` (dialog, button, tabs, sonner, progress ring, ...) are reused or extended with a variant instead of duplicated, per `AGENTS.md`.
- Logic is reused, not copied:
  - tasks: `src/lib/tasks.ts` (`fetchTasks`, `completeTaskWithReward`, `toggleTask`)
  - focus sessions: `src/lib/focus-session-actions.ts`
  - daily progress: if the query in `src/app/(app)/dashboard/page.tsx` is not reusable as is, it moves into a shared helper that both pages call
- The kiosk opens `/jarvis` on the LifeQuest production domain configured in Vercel. No new Supabase redirect URL and no second Vercel project are needed.

## Screens

The layout is designed for exactly 1024×600 landscape. Larger viewports show the canvas centred.

- **Navigation rail:**
  - on the left, 96 px wide, five entries (icon + label), each at least 96×96 px
  - the active entry is in the cyan accent
- **Home:**
  - large clock (HH:MM, about 120 px, tabular digits), date and a greeting with the profile's display name
  - a daily progress ring ("x von y erledigt", XP earned today)
  - the next three open tasks, each with a check button
  - a large "90-Min-Fokus starten" tile, which shows the remaining time while a session is active
- **Focus:**
  - a large countdown ring
  - presets for 25 / 50 / 90 (default) / 120 minutes and ±5-minute steps, clamped to 1–240
  - "Aufgaben verknüpfen" opens a dialog to pick 1–3 open tasks
  - while running: "Abschließen" and "Abbrechen" (with a confirmation dialog)
  - at the end, a toast with the XP earned
- **Tasks:**
  - a progress header
  - tabs "Heute & überfällig" (default) and "Alle offenen"
  - 72 px rows with title, priority and due date, and a check button
  - no create or edit
- **Automations / Assistant:** one styled panel each, saying "Demnächst" with one sentence on what is planned.

## Design system

- **Colours:**
  - background `#05080d`
  - panels `rgba(8,14,22,0.72)` with a 1 px cyan edge at about 25 % opacity
  - accent: muted cyan around `#4fd8eb`, used sparingly (active nav, rings, primary actions)
  - text `#e6f1f5`, muted text `#8aa0ad`
  - overdue in a muted amber
- **Typography:**
  - Inter (already global)
  - Space Grotesk (tabular figures) for the clock and numbers, loaded only in the JARVIS layout
  - body text at least 18 px
- **Touch:** targets of at least 56 px, primary actions 72 px or more.
- **HUD details:** corner brackets and thin rings as static CSS/SVG.
- **Backgrounds:**
  - `public/images/jarvis/backgrounds/`, 1024×600, AVIF with a WebP fallback, each under about 150 KB
  - one image per calendar day (chosen deterministically from the date), with a dark gradient overlay for legibility
  - credits in `THIRD_PARTY_NOTICES.md`
- **Motion:**
  - only `transform`/`opacity`: a screen cross-fade, the ring easing, a short glow on check-off
  - no continuous animation, no `backdrop-filter` blur, no WebGL, no framer-motion on JARVIS routes
- **Cursor:** hidden on JARVIS routes for coarse pointers (`cursor: none` under `@media (pointer: coarse)`).
- **Theming readiness:** all JARVIS colours, the accent, panel styles and the background set are defined as CSS custom properties on the JARVIS root element (for example `data-jarvis-theme="cyan"`), not hard-coded in components. v1 ships one theme, and selectable designs can be added later without touching components.

## Data flow

- **Server components and client:**
  - Each JARVIS page loads its initial data in a server component through `src/lib/supabase/server.ts`: profile name and timezone, tasks, daily progress, the active focus session.
  - Interactions use the browser client.
- **"Today":** the day in `profiles.timezone`, consistent with the LifeQuest dashboard.
- **Daily progress:** completed today ÷ (completed today + open tasks due today or overdue), using the dashboard's exact definition.
- **Refresh:**
  - `router.refresh()` every 5 minutes, on returning to a screen, and at local midnight (so progress and background switch to the new day)
  - the clock re-renders once per minute, aligned to the minute boundary

### Checking off a task

1. The row shows as done immediately (optimistic update).
2. `completeTaskWithReward` marks the task done and awards 5 XP. The XP is awarded at most once per task.
3. On error, the row reverts and a toast explains it.
4. The success toast offers "Rückgängig" for 5 seconds, which reopens the task with `toggleTask(false)`. The XP and any settled task bet stay as they are, as when reopening in LifeQuest.

### Focus timer

- **Remaining time:** On load, the active `focus_sessions` row is read. Remaining time = `started_at` + `planned_minutes` − now, corrected by the server/client clock offset (the server passes its current time with the initial data).
- **Countdown:** The client ticks once per second, re-rendering only the number and the ring.
- **Start:**
  - `start_committed_focus_session(minutes, taskIds)` with 1–3 tasks, otherwise `start_focus_session(minutes, null)`
  - if a session is already active, for example started in LifeQuest, the RPC returns it and JARVIS shows that one
- **At zero:** JARVIS calls `finish_focus_session(id, 'completed')` and shows the XP toast.
- **Expired session on load:** an active session found past its planned end is finished the same way. The RPC caps the counted time at the planned duration.
- **Abbrechen:** `finish_focus_session(id, 'cancelled')` after confirmation, no XP.

## Error handling

- **Network loss:** keep the last rendered state, show an "Offline" badge, retry every 30 seconds.
- **Render errors:** `src/app/jarvis/error.tsx` in JARVIS style retries automatically after 30 seconds, so the kiosk never shows a blank error page.
- **Expired session:**
  - the proxy redirects to `/login`
  - the login flow must return to `/jarvis` afterwards: `src/app/auth/callback/route.ts` already supports `next` through `safeNextPath`, and the password login path is checked during implementation and extended if needed
- **Failed RPCs:** a toast with a German message, and the UI returns to the last confirmed state.
- **Browser floor:** the code must run on Chromium 116 (the Pi's current browser). No CSS/JS features newer than that. Tailwind v4 needs Chrome 111 or newer.

## Testing

- **Vitest unit tests for pure logic:**
  - remaining time with clock offset
  - expired-session detection
  - duration clamping (1–240)
  - daily progress calculation
  - today in a given timezone
  - midnight scheduling
  - image of the day
- **Testing Library component tests:**
  - task check-off (optimistic, revert on error, undo)
  - focus controls (presets, ±5, start/finish/cancel calls)
  - navigation rail active state
- **Manual:**
  - in a 1024×600 browser viewport on the PC
  - on the Pi with a temporarily launched Chromium window (only after the user approves that step)
- `npm run lint`, `npm test` and `npm run build` pass.

## Documentation

Per `AGENTS.md` and `docs/reference/maintenance.md`:
- a new `docs/features/jarvis.md`
- route entries in `docs/routes.md`
- the proxy matcher change in `docs/backend/auth-security.md`
- image credits in `THIRD_PARTY_NOTICES.md`

## Out of scope for v1

- Creating or editing tasks, focus pause, sounds.
- n8n, Notion and the AI assistant (placeholders only).
- Kiosk autostart on the Pi, persisting the 1024×600 mode, the new OS on a separate medium. These are separate later steps outside this repository.
- Database schema changes. v1 uses only existing tables and RPCs.
- A theme picker with several selectable designs (planned later; v1 prepares for it through theme tokens).
