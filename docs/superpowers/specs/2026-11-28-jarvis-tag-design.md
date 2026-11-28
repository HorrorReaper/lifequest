# JARVIS "Tag" (day plan and calendar) — Design

Date: 2026-11-28
Status: approved (2026-11-28)
Builds on: `docs/superpowers/specs/2026-11-27-jarvis-command-center-design.md` (JARVIS v1, shipped)

## Goal

Add the user's day plan and a 7-day agenda to the JARVIS kiosk (`/jarvis`, 1024×600 touch panel, Chromium 116):
- a "Jetzt im Plan" panel on Home
- a new "Tag" screen with two views, Plan and Kalender

Both views only display existing LifeQuest data. Automations and Assistant are merged into one navigation entry "Systeme", so the rail keeps five entries.

## Decisions

| Topic | Decision |
|---|---|
| Navigation | Five entries at 120 px: Home, Tag, Fokus, Aufgaben, Systeme |
| Systeme | One route showing both "Demnächst" panels (Automationen, Assistent). The old routes redirect to it |
| Tag | One route with two tabs, Plan (default) and Kalender. The active tab is kept in the URL (`?ansicht=plan` or `?ansicht=kalender`) |
| Plan | Display only: timeline of today's blocks with past / current / upcoming state. No editing, no check-off, no focus start |
| Kalender | Agenda for 7 days (today to today + 6), grouped by day, from LifeQuest data only: day plans, task due dates, contact occasions |
| Data loading | The existing snapshot gains only today's plan, for the Home panel. A separate request-cached loader runs on `/jarvis/tag` only |
| Metrics | Out of scope for this stage |
| External calendars | Out of scope (Google, Outlook, ICS) |
| Schema | No database changes |

## Architecture and routing

- **Navigation:**
  - `src/components/jarvis/NavRail.tsx` `JARVIS_NAV` becomes Home (`/jarvis`), Tag (`/jarvis/tag`, calendar icon), Fokus, Aufgaben, Systeme (`/jarvis/systeme`, `Cpu` icon).
  - Rows stay 120 px high (5 × 120 = 600).
  - The active-state rule is unchanged: Home matches exactly; other entries match on the path or a `/`-boundary prefix.
- **`src/app/jarvis/systeme/page.tsx`:** renders two `ComingSoon`-style panels side by side.
  - Automationen: "Hier steuerst du später deine n8n-Workflows direkt vom Dashboard."
  - Assistent: "Dein KI-Assistent für Fragen, Planung und Notizen zieht hier bald ein."
  - `ComingSoon` may get a prop or layout variant for this rather than being copied (AGENTS.md).
- **Old routes:** `src/app/jarvis/automations/page.tsx` and `src/app/jarvis/assistant/page.tsx` call `redirect('/jarvis/systeme')`.
- **`src/app/jarvis/tag/page.tsx`:**
  - A server component. It reads `searchParams.ansicht` (a Promise in Next 16); any value other than `kalender` means `plan`.
  - It calls `getJarvisDay()` and renders the tab bar plus the selected view.
  - Tabs are links (`/jarvis/tag?ansicht=plan` and `?ansicht=kalender`), so the selected tab survives `router.refresh()`.
  - The tab bar reuses the touch styling of the Tasks screen tabs (`TabsList` `size="touch"` look) as a link-based segmented control.
- **New pure modules in `src/lib/jarvis/`:**
  - `plan.ts`: block mapping and now / next / past split.
  - `agenda.ts`: building the 7-day agenda.
- **New loader:** `src/lib/jarvis/day-data.ts` with `loadJarvisDay`, exposed request-cached as `getJarvisDay()` in `src/lib/jarvis/server.ts`. It is called only by the Tag page.
- **Snapshot:** `loadJarvisSnapshot` in `src/lib/jarvis/data.ts` gains `todayPlan: JarvisPlanBlock[]`, from one extra `day_plans` query that runs in parallel with the existing ones.

## Data

### Plan blocks (`plan.ts`)

- **Input:** `DayPlanBlock` from `src/lib/types.ts` (`id`, `start_time` and `end_time` as "HH:mm", `title`, `source_type`, `source_id`).
- **Output:** `JarvisPlanBlock { id, startTime, endTime, title, taskId: string | null, taskCompleted?: boolean }`.
  - `taskId` is set when `source_type === 'task'` and `source_id` is a string.
  - `taskCompleted` is filled by the Tag loader only.
- **Split:**
  - The past / current / upcoming split reuses `splitPlanByTime` from `src/lib/dashboard-plan.ts`, mapping to its `PlanStatusBlock` shape, so JARVIS and the LifeQuest dashboard classify blocks the same way.
  - "Now" is the current minute in `profiles.timezone`.
- **Edge cases:**
  - A block whose end is earlier than its start counts as ending at 24:00.
  - Blocks with an unparsable time are dropped.
  - Overlapping blocks: the earliest-starting running block is "current".
  - The block after the current one, or the first upcoming one between blocks, is "next".

### Agenda (`agenda.ts`)

- Exactly 7 days, today to today + 6, as date keys in the profile timezone (`dateInTimezone`, `addDays` from `src/lib/dates.ts`).
- **Day labels:** "Heute", "Morgen", then the German short weekday and date ("Mo, 30.11.").
  - Today's and tomorrow's labels also carry the weekday and date as a secondary part ("Heute · Sa, 28.11.").
- **Entry kinds:**
  - `plan`: one per day with a non-empty plan, "Tagesplan · N Blöcke · HH:mm–HH:mm" (earliest start to latest end).
  - `occasion`: from contact occurrences. Label = kind word + event title: Geburtstag, Jahrestag, Gedenktag, or Termin for `custom`.
  - `task`: from tasks due that day, with `done` from `is_completed`.
- **Order within a day:** plan, then occasions (by title), then tasks (open before done, then by title, case-insensitive, German collation).
- A day with no entries yields an empty list. The view renders it as "Nichts geplant".

### Loaders

- **Snapshot addition:**
  - `day_plans` → `select('blocks')`, filtered by `user_id` and `plan_date = today`, `maybeSingle()`.
  - A missing row or non-array `blocks` gives `[]`. A query error throws, as the other snapshot queries do.
- **`loadJarvisDay(supabase, userId, now?)` returns `JarvisDay { today, timezone, serverNow, plan: JarvisPlanBlock[], agenda: AgendaDay[], occasionsAvailable: boolean }`:**
  1. Profile timezone (fallback `UTC`) and today, as in the snapshot.
  2. In parallel:
     - today's `day_plans` row
     - `loadCalendarData(supabase, userId, today, today+6)` from `src/lib/calendar/calendar-data.ts`
     - `loadContactOccurrences(supabase, today, today+6)` from `src/lib/contacts/data.ts`, wrapped in its own try/catch. On failure the occurrences are `[]` and `occasionsAvailable` is `false`.
  3. If today's plan links tasks, one `tasks` query (`id, is_completed`, `.in('id', ids)`, `.eq('user_id', userId)`) fills `taskCompleted`.
  4. Any other failure throws, and `src/app/jarvis/error.tsx` handles it.
- **`getJarvisDay()`:** `cache()`-wrapped, redirects to `/login?next=/jarvis/tag` without a user, as `getJarvisContext()` does.

## Screens

- **Home "Jetzt im Plan" panel:**
  - **Placement:** in the left column between the date and the focus tile, about 130 px high. The right column is unchanged.
  - **States:**
    - running block: time range and title (primary size), "noch N Min", a thin progress bar, and "Danach: HH:mm Titel" as secondary text
    - between blocks: "Als Nächstes um HH:mm" plus title
    - plan finished: "Tagesplan erledigt"
    - no plan: "Kein Tagesplan für heute", with the hint that it is created in LifeQuest under Plan
  - The panel links to `/jarvis/tag`.
- **Tag, Plan view:**
  - A vertical timeline, one 64 px row per block: time range, title, state.
  - **Past rows** are dimmed. If they link a task, they show "erledigt" with a check, or "offen" in the amber `--jv-warn` colour.
  - **The current row** has an accent edge, the remaining minutes and a progress bar.
  - **Upcoming rows** are rendered normally.
  - On mount the list scrolls the current row into view (`scrollIntoView({ block: 'center' })`). The list scrolls by touch.
  - With an empty plan it shows the same empty state as Home.
- **Tag, Kalender view:**
  - Grouped list, with a day header in the display font.
  - Entry rows have an icon per kind: plan, occasion (`Gift`), task (check square; done tasks dimmed with a check).
  - Empty days show "Nichts geplant".
  - When `occasionsAvailable` is false, a footer note says "Anlässe gerade nicht verfügbar".
- **Systeme:** two panels side by side, as above.
- **Styling:** everything uses the existing JARVIS tokens and primitives (`Panel`, HUD corners, `--jv-accent`, `--jv-warn`). No new animation beyond the existing screen fade.
- **Sizes:** primary text ≥ 18 px; secondary captions 13–14 px (ruling R2 of v1); touch targets ≥ 56 px.

## Time handling

- The Home panel and the Plan view compute "now" in the browser.
  - The first render is seeded from the snapshot's or day's `serverNow`, so server and first client render match.
  - They then re-render once per minute, aligned to the minute boundary (same pattern as `Clock`).
  - "Now" means minutes since local midnight in the profile timezone.
- The existing `AutoRefresh` (5 minutes, visibility, local midnight, with the reachability probe) also refreshes `/jarvis/tag`.

## Testing

- **Unit (Vitest):**
  - `plan.ts`: mapping (task link, non-task), past / current / next at several times, between blocks, after the last block, empty plan, a block across midnight, invalid times dropped, overlapping blocks.
  - `agenda.ts`: always 7 days, German labels (Heute, Morgen, weekday and date), grouping and order, empty days, occasion kind words, `occasionsAvailable=false`.
  - `day-data.ts`: with a fake Supabase builder; date bounds passed to the calendar and contacts loaders; task-id lookup; contacts failure → `occasionsAvailable=false` with the rest intact; other failures throw.
  - Snapshot: `todayPlan` from `day_plans`, `[]` without a row.
- **Component (Testing Library):**
  - Home plan panel in its four states.
  - Plan timeline row states, and `scrollIntoView` called for the current row.
  - Agenda rendering (labels, empty day, unavailable note).
  - Tag tabs from `ansicht` (plan default, kalender).
  - NavRail with five entries and Tag / Systeme active states.
  - Redirects of the old routes.
- **Gates:** full `npm test`, `npm run build`, `npx eslint` clean on touched files. `npm run lint` has pre-existing failures elsewhere.
- **Manual:**
  - 1024×600 in the browser pane, signed in: Home panel, both Tag views, Systeme.
  - Afterwards the Pi kiosk picks the change up on its next refresh after deployment.

## Documentation

- `docs/features/jarvis.md`: navigation, Home panel, Tag screen, Systeme, data loading.
- `docs/routes.md`: `/jarvis/tag`, `/jarvis/systeme`, and the redirects.
- `docs/reference/repository-map.md` if new folders appear.
- `docs/operations/testing.md`: new tests.
- `docs/reference/known-limitations.md`: no metrics, no external calendars, plan is read-only.

## Out of scope

- Metrics.
- External calendars (Google, Outlook, ICS).
- Editing the plan, checking off blocks, starting focus from a block.
- Real Automations and Assistant (they stay "Demnächst").
- Database schema changes.
