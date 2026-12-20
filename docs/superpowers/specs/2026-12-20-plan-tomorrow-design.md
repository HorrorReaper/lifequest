# Plan tomorrow the evening before: design

Sub-project 4a of the journal overhaul. The overhaul's order is:

1. Step shell.
2. Completion animation.
3. Per-field insight defaults.
4. Plan tomorrow, in three parts:
   - **4a** (this spec): evening planning and the morning check-in.
   - **4b**: carry-over suggestions.
   - **4c**: weekly outcomes visible all week.
5. Journal picker redesign.

In the evening you plan the next day: intention, priorities and the timeline. In the morning a short check-in (mood, gratitude, a look at the plan) confirms that plan. Only then does the morning ritual count as done.

## Decisions

- **Same plan, different date.** The evening writes tomorrow's `day_plans` row through the existing planner. A new metadata key marks a plan saved ahead. No migration.
- **Entry points.**
  - A "Plan tomorrow" action on the completion page of a new Evening Review.
  - A "Plan tomorrow" state in the dashboard's Next up card in the evening.
  - No Today/Tomorrow switch on `/plan`.
- **The morning check-in lives on `/plan`.** It is the Daily Plan ritual.
- **Morning Reflection stays unchanged.** That system journal remains a separate, optional journal. Cleaning up the overlap belongs to sub-project 5.
- **Out of scope:**
  - Prefilling tomorrow from the Evening Review focus or from today's unfinished priorities (4b).
  - Weekly outcomes (4c).
  - Changing the journal `day_planner` field.

## Data

- **New key** in `TodayPlanMetadata` (`src/lib/today-plan.ts`):
  - `planned_ahead_at: string | null`, the ISO time the plan was saved from the evening flow.
  - `createDefaultTodayPlanMetadata` sets it to `null`.
  - `normalizeMetadata` keeps a string and turns anything else into `null`.
  - It is stored in the existing `notes` envelope (`LIFEQUEST_TODAY_PLAN_V1`).
- **Done** still means `ritual_completed_at` is set. An evening save never sets it.
- **New helper** `tomorrowInTimezone(timezone: string, now = new Date()): string` in `src/lib/dates.ts`. It returns `addDays(dateInTimezone(now, timezone), 1)`, so after midnight "tomorrow" is the calendar day after the new day.
- **"Tomorrow is planned"** means tomorrow's `day_plans` row exists and has at least one block, or `planned_ahead_at`, or `ritual_completed_at`. Helper: `isPlanStarted(blocks, metadata): boolean` in `src/lib/today-plan.ts`.

## Planner flows

### Pure model

The pure flow model lives in `src/components/planning/planner-steps.ts`.

- `type PlanDay = 'today' | 'tomorrow'` and `parsePlanDay(value: unknown): PlanDay`. Only the string `'tomorrow'` gives `'tomorrow'`.
- `type PlannerFlow = 'today' | 'tomorrow' | 'checkin'`.
- A new step id `overview` is added to `PlannerStepId`. It is not in the legacy aliases; the legacy `review` keeps mapping to `timeline`.
- `plannerStepsFor(flow): PlannerStepId[]`:
  - `today`: `mood`, `gratitude`, `intention`, `priorities`, `timeline` (unchanged).
  - `tomorrow`: `intention`, `priorities`, `timeline`.
  - `checkin`: `mood`, `gratitude`, `overview`.
- `furthestStepFor(metadata, flow)`. The required answers per flow are:
  - `today`: mood, one gratitude line, main focus (unchanged).
  - `tomorrow`: main focus.
  - `checkin`: mood, one gratitude line.
- `plannerEntryFor({ day, metadata, blocks, requestedStep }): { flow: PlannerFlow; startAt: 'timeline' | undefined }`:

| Case | Result |
| --- | --- |
| `day === 'tomorrow'`, plan started | `{ flow: 'tomorrow', startAt: 'timeline' }` |
| `day === 'tomorrow'`, plan not started | `{ flow: 'tomorrow', startAt: undefined }` |
| today, `planned_ahead_at` set, `ritual_completed_at` empty, `requestedStep !== 'ritual'` | `{ flow: 'checkin', startAt: undefined }` |
| today, blocks present, `requestedStep !== 'ritual'` | `{ flow: 'today', startAt: 'timeline' }` (editor, unchanged) |
| otherwise | `{ flow: 'today', startAt: undefined }` (full ritual, unchanged) |

### Route and screen

- `src/app/(app)/plan/page.tsx` reads `?day=` in addition to `?step=` and passes `parsePlanDay(day)` to `TodayPlanScreen`. An unknown value means today.
- `TodayPlanScreen` computes `planDate`: today, or `tomorrowInTimezone(timezone)`. Every date-bound read uses `planDate` instead of today:
  - the plan row (`plan_date`);
  - habit logs (`log_date`);
  - journal entries (`entry_date`);
  - the overdue flag on tasks. For tomorrow, tasks due before tomorrow count as overdue and sort first, then tasks due tomorrow.
- It passes `date={planDate}`, a `dateLabel` and the `flow` / `startAt` from `plannerEntryFor` to `TodayPlanner`. For tomorrow the label reads "Tomorrow · Monday, December 21", with the weekday, month and day of `planDate`.
- Calendar events are loaded for `date` by the planner as today.

### Evening flow (`tomorrow`)

- **Steps:** intention, priorities, timeline, with the step count "Step 1 of 3".
- **Copy overrides:**
  - Intention title: "What should guide tomorrow?"
  - Priorities title: "What matters most tomorrow?"
  - Timeline title: "Shape tomorrow"
  - Save button: "Save plan for tomorrow"
- **Main focus** is required, as on the today flow.
- **Saving** writes `blocks` and `notes` for `plan_date = planDate`.
  - `planned_ahead_at` is set to now if it was empty, otherwise kept.
  - `ritual_completed_at` is left as stored.
  - Mood and gratitude are left as stored.
  - The save does not call `recordStreakDay` and earns no XP.
  - It calls `requestCalendarSync()` and then goes to `returnHref` (default `/dashboard`).
- **Editor save:** when the flow starts at the timeline (tomorrow already planned), the editor save follows the same rules. It never sets `ritual_completed_at`, unlike today's editor save.

### Morning check-in (`checkin`)

- **Steps:** mood and gratitude, both unchanged, then `overview`, with the step count "Step 1 of 3".
- **Overview step**, titled "Your day", description "Planned last night. Start your day with it, or adjust it first." It shows:
  - the intention, when not empty;
  - the priorities with their labels (`PRIORITY_LABELS`), empty ones left out;
  - the blocks as a compact list of start–end time and title, in time order;
  - "Nothing on the timeline yet." when there are no blocks.
- **"Start my day"** (primary):
  - saves `notes` with the new mood and gratitude, sets `ritual_completed_at` to now and leaves the blocks unchanged;
  - calls `recordStreakDay` as the today flow's save does;
  - calls `requestCalendarSync()` and goes to `returnHref`.
- **"Adjust plan"** (secondary) switches to the `today` flow at the `priorities` step ("Step 4 of 5"), keeping all answers. From there the today flow runs unchanged: Back reaches intention, gratitude and mood, and "Save plan" commits and sets `ritual_completed_at`.
- A step's Back and the close button behave as in the today flow.

### Drafts

- The sessionStorage draft (key per user and date) also stores `flow`.
- A restored draft always restores its answers.
- It resumes at its stored step only when its flow equals the current flow. In every case the step is clamped by `furthestStepFor(metadata, currentFlow)`.
- A draft from the evening, restored into the morning check-in, therefore opens the check-in at mood, with the evening's priorities kept.

## Entry points

### Evening Review completion

- `JournalComplete` gets an optional prop `nextAction?: { href: string; label: string } | null`.
  - When set, it renders as the primary button above the existing buttons.
  - It does not change `returnTo`, which still decides the close destination.
  - It is shown only in `mode === 'new'`: not after an edit, and not on the onboarding's first entry (`'first'`), which has its own single way on.
- `EntryForm` passes a new optional `nextAction` prop through to `JournalComplete`.
- `src/app/(app)/journal/new/[templateId]/page.tsx` sets `nextAction` when the template is the Evening Review ritual's template (`ritual_settings.evening_review` resolved with `normalizeRitualSettings`) and the Daily Plan ritual is enabled:
  - `{ href: '/plan?day=tomorrow', label: 'Plan tomorrow' }` when tomorrow is not planned;
  - `{ href: '/plan?day=tomorrow', label: "Open tomorrow's plan" }` when it is.

  "Tomorrow" here is `tomorrowInTimezone(profile timezone)`.

### Next up card

- New kind `{ kind: 'plan-tomorrow' }` in `NextUp` (`src/lib/dashboard-plan.ts`). `nextUpFor` gets a new option `planTomorrowDue?: boolean` (default `false`).
- **Order:**
  - Without blocks: `evening-review`, then `plan-tomorrow`, then the existing rest.
  - With blocks: `current`, `next`, `evening-review`, `plan-tomorrow`, then the existing rest (`open-after-plan`, …).
- **When it is due:** the dashboard computes `planTomorrowDue` as all of the following:
  - `rituals.daily_plan.enabled`;
  - the current minutes in the profile timezone are at or after `rituals.evening_review.fromMinutes` (used as "evening" even when the Evening Review is off);
  - the evening review is not due;
  - tomorrow is not planned (tomorrow's `day_plans` row read with `plan_date = tomorrowInTimezone(timezone)`).
- **`NextUpCard`** renders it with:
  - title "Plan tomorrow";
  - text "Shape tomorrow while today is fresh.";
  - a primary link "Plan tomorrow" to `/plan?day=tomorrow`.

  Icon and styling follow the existing `plan-day` state.

## Unchanged

- Dashboard "plan committed", the briefing prompt and the morning push (`claim_daily_plan_reminders`) still test `ritual_completed_at` of today's plan. A planned-ahead plan therefore still gets the morning reminder, which now opens the check-in.
- `TodayPlanSection` and the hero scene show today's blocks whether confirmed or not.
- Google Calendar sync already handles future plan dates.
- A tomorrow plan written by a journal `day_planner` field has no `planned_ahead_at`, so the morning opens the editor as today.

## Tests

- `src/lib/today-plan.test.ts`:
  - `planned_ahead_at` default, normalization and round trip;
  - `isPlanStarted`.
- `src/lib/dates.test.ts`: `tomorrowInTimezone` across a UTC date boundary, with a non-UTC zone.
- `src/components/planning/planner-steps.test.ts`:
  - `parsePlanDay`;
  - `plannerStepsFor` for each flow;
  - `furthestStepFor` per flow;
  - every row of the `plannerEntryFor` table;
  - `resolvePlannerStep` still mapping `review` to `timeline`.
- `src/lib/dashboard-plan.test.ts`: `plan-tomorrow` order with and without blocks, and not shown when not due.
- `src/components/dashboard/NextUpCard.test.tsx`: the `plan-tomorrow` copy and link.
- `src/components/journal/journal-complete.test.tsx`: `nextAction` rendered as the first button with its href; absent in edit mode and on a first entry.
- `src/components/planning/TodayPlanner.test.tsx`:
  - Tomorrow flow: three steps and their copy. Saving writes `plan_date` = tomorrow with `planned_ahead_at` set, `ritual_completed_at` empty and no streak call. The editor save for tomorrow does not set `ritual_completed_at`.
  - Check-in: three steps and the overview content. "Start my day" saves mood and gratitude, sets `ritual_completed_at`, keeps the blocks and records the streak day. "Adjust plan" lands on priorities with step 4 of 5 and commits from the timeline.
  - Drafts: an evening draft restored into the check-in opens at mood with the priorities kept.

## Docs

- `docs/features/planning-tasks-habits.md`: evening planning (`/plan?day=tomorrow`), the check-in, what counts as done, drafts per flow.
- `docs/features/core-app.md`: the Next up card table gets the `plan-tomorrow` row and order.
- `docs/features/journal.md`: the completion page's "Plan tomorrow" action after a new Evening Review.
- `docs/routes.md`: `/plan?day=tomorrow`.
- `docs/backend/data-model.md`: `planned_ahead_at` in the `day_plans.notes` metadata.
- `docs/features/push-notifications.md`: a planned-ahead plan still gets the morning reminder, which opens the check-in.
- `docs/operations/testing.md`: the new and extended tests.
- `docs/README.md` "Last verified" stays untouched.
