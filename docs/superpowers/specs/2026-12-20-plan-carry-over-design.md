# Carry-over into the next day's plan: design

Sub-project 4b of the journal overhaul. 4a (`feat/plan-tomorrow`, PR #93) made it possible to plan tomorrow the evening before and to confirm that plan in a morning check-in. 4b adds two things to that planning:

- **Focus from the Evening Review:** the answer to "Tomorrow I will focus on..." pre-fills the next day's main focus.
- **Open priorities:** priorities whose task is still open are offered again as suggestions.

Branch `feat/plan-carry-over`, based on `feat/plan-tomorrow`, because 4b needs the planner flows from 4a.

## Decisions

- **Read when the planner opens, write nothing ahead.** `TodayPlanScreen` reads the source day when `/plan` loads. No `day_plans` row is created before the user saves, so "tomorrow is planned" keeps its 4a meaning.
- **The focus field is marked, not guessed.** A new config flag `tomorrowFocus: true` on a `text` or `textarea` field marks the field whose answer feeds the next day's main focus. A migration sets it on the existing Evening Review field. There is no builder switch for it in 4b.
- **Focus pre-filled, still changeable.** An empty main focus starts with the review's text and a hint saying where it came from. Removing or changing it uses the existing picker.
- **Open priorities are suggestions.** Only priorities with a linked task that is still open are offered. Text priorities have no done state, so they are not carried over.
- **Evening and morning both carry over:**
  - Evening flow (`/plan?day=tomorrow`): today → tomorrow.
  - Morning full ritual without a plan from the evening before: yesterday → today.
- **Out of scope:**
  - matching the review text against task titles;
  - carrying blocks or times;
  - a builder or admin switch for `tomorrowFocus`;
  - the Weekly Plan (4c).

  Nothing is punitive: a priority left open is only offered again.

## Source day

`carryOverSourceDay({ flow, startAt, planDate, calendarToday, plannedAhead })` in `src/lib/carry-over.ts` returns a date key or `null`:

| Planner entry (from `plannerEntryFor`) | Source day |
| --- | --- |
| `flow: 'tomorrow'`, `startAt` undefined (tomorrow not planned yet) | `calendarToday` |
| `flow: 'today'`, `startAt` undefined, today's plan has no `planned_ahead_at` | `addDays(planDate, -1)` |
| `flow: 'tomorrow'` or `'today'` with `startAt: 'timeline'` (editor) | `null` |
| `flow: 'checkin'` | `null` |
| `flow: 'today'`, `startAt` undefined, `planned_ahead_at` set (`?step=ritual` on a planned-ahead day) | `null` |

With `null`, no carry-over is read.

## Data

- **Flag:** `template_fields.config.tomorrowFocus === true`.
  - `tomorrowFocusField(fields)` returns the first field by `sort_order` with `field_type` `text` or `textarea` and the flag set, or `null`.
  - The template builder saves `field.config` as is, and the admin insight-defaults route merges into `config`, so the flag survives both.
- **Migration** `supabase/migrations/20261220120000_evening_review_tomorrow_focus.sql`:
  - It merges `{"tomorrowFocus": true}` into the config of the field of the template set in `ritual_settings` (`ritual = 'evening_review'`), where `field_type` is `text` or `textarea` and `lower(trim(label))` starts with `tomorrow i will focus on`.
  - It is idempotent and changes nothing when no such field exists, for example on a database without the hand-made Evening Review template.
- **Focus answer:**
  - The source is the user's complete entry (`journal_entries.is_complete = true`) for the Evening Review template with `entry_date = sourceDay`, latest `created_at` first.
  - The value is that entry's `journal_responses.value_text` for the flagged field, normalised once: whitespace collapsed to single spaces, trimmed, cut to the plan's 160-character title limit (`MAX_OUTCOME_TITLE_LENGTH`) and trimmed again, so it round-trips through the saved plan unchanged. Empty means no focus.
  - The Evening Review template id comes from `normalizeRitualSettings(...).evening_review.templateId`. Without a template id, no focus is read.
- **Open priorities:**
  - `openCarryOverTaskIds(metadata)` returns the distinct `task_id`s of the source day's `outcomes` with role `must_win` or `progress` and a non-empty title, in role order.
  - Those tasks are read separately: the user's own, top-level, `is_completed = false`, `status <> 'cancelled'`. They are mapped to `TodayPlannerTask` the way `TodayPlanScreen` maps its task list, including the overdue flag against `planDate`.
  - They are read separately because the screen's task list is limited to 40 entries.
- **`fetchCarryOver(supabase, userId, { sourceDay, planDate, eveningReviewTemplateId })`** returns `{ focus: string | null; openTasks: TodayPlannerTask[] }`. Any read error returns `{ focus: null, openTasks: [] }` and is logged with `console.error` without user data.

## Screen

- `TodayPlanScreen` computes the source day after `plannerEntryFor`.
- When the source day is set, it reads `ritual_settings` and calls `fetchCarryOver`.
- Carried-over tasks missing from the task list are merged into it, so the picker and the planner know them.
- It passes `carryOver={{ focus, openTasks, source: day === 'tomorrow' ? 'today' : 'yesterday' }}` to `TodayPlanner`, or nothing without a source day.

## Planner

### Focus pre-fill

- **New prop** on `TodayPlanner`: `carryOver?: { focus: string | null; openTasks: TodayPlannerTask[]; source: 'today' | 'yesterday' }`.
- **When it applies:** the initial metadata is built from the stored plan as today. If its main focus (`must_win` with a non-empty title) is empty and `carryOver.focus` is set, a text outcome is added with:
  - role `must_win`;
  - title = focus;
  - `task_id: null`;
  - `duration_minutes` = the main focus default (90).
- **A restored draft wins.** Draft restore replaces the metadata as today, so a draft without a main focus stays without one.
- **Hint:** `focusFromReview` is derived, not stored. It is true while the main focus is a text priority (`task_id: null`) whose trimmed title equals the trimmed `carryOver.focus`.
  - `TodayPriorities` then shows "From your Evening Review" under the main focus row.
  - Changing, removing or replacing the main focus with a task ends it. A draft that kept the pre-filled text keeps the hint, because the text still came from the review.
- **The pre-fill counts as the starting state.** It is part of the initial metadata the dirty check compares against, so opening and closing the planner without touching anything asks nothing.
- **Step:** in the morning ritual the pre-filled focus appears at the priorities step (step 4 of 5). The step flow and its checks are unchanged.

### Open priorities

- **Row:** `TodayPriorities` gets `carryOverTasks: TodayPlannerTask[]` and `carryOverLabel: string`.
  - The label is "Still open from today" for `source: 'today'` and "Still open from yesterday" for `source: 'yesterday'`.
  - Below the priorities it shows a row with that label and one chip (`Button`, outline, small) per task title.
- **Chip action:** a chip calls the existing `onSelectTask(role, task)` for the first empty role of `must_win`, then `progress`. `health` is never filled from here.
- **Filtering:**
  - Tasks already chosen as a priority (`task_id` match) are left out.
  - The row is hidden when no task is left, or when both `must_win` and `progress` are filled.
- **Flows:** the row and the pre-fill appear in the `today` and `tomorrow` flows only, because the check-in and the editor get no `carryOver`.

## Unchanged

- The 4a flows, their entry rules, save rules, streak and drafts.
- No write happens before the user saves. A plan saved with a carried-over focus stores it as an ordinary text priority.
- The Evening Review form itself, and the field's insight default.

## Tests

- **`src/lib/carry-over.test.ts`:**
  - every row of the source-day table;
  - `tomorrowFocusField`: flag on text and textarea, ignored on other types, first by `sort_order`, none;
  - `openCarryOverTaskIds`: roles, empty titles, duplicates, text priorities left out;
  - `fetchCarryOver`: the focus from the latest complete entry, trimmed, empty → `null`; open tasks only; a read error → empty result.
- **`src/components/planning/TodayPlanScreen.test.tsx`:**
  - the evening flow reads today;
  - the morning ritual without a planned-ahead plan reads yesterday;
  - the editor and the check-in read nothing;
  - carried-over tasks are merged into the task list;
  - `carryOver.source`.
- **`src/components/planning/TodayPlanner.test.tsx`:**
  - the focus pre-fills an empty main focus, with the hint;
  - a stored main focus is kept, and a restored draft wins;
  - changing the main focus removes the hint;
  - a chip fills the main focus, then the second task;
  - the row hides when both are filled, and leaves out already chosen tasks;
  - the saved plan stores the pre-filled focus as a text priority.
- **`src/components/planning/TodayPriorities.test.tsx`:** the label, the chips, the click target role and the hint text.

## Docs

- `docs/features/planning-tasks-habits.md`: new section "Carry-over" covering the source day, the focus pre-fill, open priorities and what is not carried.
- `docs/features/journal.md`: the `tomorrowFocus` field flag and the Evening Review field it is set on.
- `docs/backend/data-model.md`: `config.tomorrowFocus` and the migration.
- `docs/operations/testing.md`: the new and extended tests.
- `docs/README.md` "Last verified" stays untouched.
