# Weekly outcomes visible all week: design

Sub-project 4c of the journal overhaul. The Weekly Plan asks for a theme and up to three outcomes, stores them as journal answers, and shows them nowhere afterwards. 4c shows them for the rest of the week in two places:

- **Dashboard:** a "This week" section with the theme and the outcomes.
- **Day planner:** a "This week" row in the priorities step that turns an outcome into a priority with one tap.

Branch `feat/weekly-outcomes`, based on `feat/plan-carry-over` (PR #94), because the planner row extends the suggestion row from 4b. Merge order: #93, #94, then 4c.

## Decisions

- **Read from the journal entry, store no copy.** The Weekly Plan entry stays the only source, so an edited entry shows up on the next load.
- **Fields are marked, not guessed.** `config.weeklyRole` is `"theme"` or `"outcome"`, set by a migration on the seeded Weekly Plan fields. A renamed label keeps working.
- **Show only.** Outcomes cannot be checked off and earn nothing.
- **Text, not a task.** An outcome taken into the day becomes a text priority. No task is created.
- **Out of scope:** checking off outcomes, XP or coins for them, links to tasks or goals, a builder or admin switch for `weeklyRole`, and the other Weekly Plan answers (what to protect, obstacles).

## Data

### Flag

- `template_fields.config.weeklyRole` is `"theme"` or `"outcome"`, and counts only on `text` and `textarea` fields.
- Migration `supabase/migrations/20261225120000_weekly_plan_field_roles.sql` sets it by the fixed ids seeded in `20260918120000_create_weekly_ritual_templates.sql`:

| Field | `weeklyRole` |
| --- | --- |
| Theme of the week | `theme` |
| Outcome 1, Outcome 2, Outcome 3 | `outcome` |

- The migration merges into `config`, keeps other keys, is idempotent, and changes nothing where the fields don't exist.

### Reading

`src/lib/weekly-plan.ts` holds the reading. `fetchWeeklyPlan(supabase, userId, { day, templateId })` returns one of:

| Result | When |
| --- | --- |
| `{ state: 'planned', plan: { entryId, theme, outcomes } }` | The week has a complete entry with at least one marked answer |
| `{ state: 'open' }` | The template has marked fields, but the week has no complete entry |
| `{ state: 'unavailable' }` | No template id, no marked fields (migration not applied), an entry without marked answers, or a failed read |

- **Template:** `ritual_settings.weekly_plan.templateId`, through `normalizeRitualSettings`.
- **Week:** Monday to Sunday around `day` (`weekStart`), compared with `journal_entries.entry_date`.
- **Entry:** the user's own, `is_complete = true`, latest `created_at` first.
- **Answers:** `journal_responses.value_text` of the marked fields.
  - Each is read as one line and capped with `capOutcomeTitle`, like the focus in 4b, so an outcome taken into a plan stays the same after saving.
  - Outcomes keep the order of `sort_order`. Empty and repeated ones are left out.
  - `theme` is the first marked theme field with an answer, or `null`.
- **Errors:** it never throws. A failed read logs "Weekly plan could not be loaded" without user data.

## Dashboard section

- **Component:** `src/components/dashboard/ThisWeekSection.tsx`, placed between Next up and Today's Plan.
- **Day:** today in the profile time zone.
- **Planned:** a `ClickableSection` linking to `/journal/[entryId]`, headed "This week", with the theme as a line of its own and the outcomes as a numbered list. A missing theme or missing outcomes leave no gap.
- **Open:** the text "No plan for this week yet." and a button "Plan the week" to `/journal/new/[templateId]`.
  - It is shown from Monday to Saturday, because the Weekly Plan prompt only opens on its configured weekday.
  - It is hidden on Sunday. An entry counts for the week it is dated in, so a plan written on Sunday belongs to the week that ends that night and would be gone on Monday. Counting Sunday plans for the next week is a separate decision. (Changed afterwards on `feat/weekly-plan-sunday`: a plan written on Sunday now counts for the coming week.)
  - It is hidden when the Weekly Plan ritual is switched off.
- **Unavailable:** the section is not rendered.
- **Ritual switched off:** an existing plan of the week is still shown.
- **Setting:** a new entry `this_week` in `DASHBOARD_SECTIONS`, before `today_plan`, so it can be hidden in Settings. While it is hidden, the plan is not read. No migration is needed for the setting.

## Day planner

- **Read:** `TodayPlanScreen` calls `fetchWeeklyPlan` with `day: planDate`. On Sunday evening, planning Monday therefore reads the new week, which usually has no plan yet, and no row appears.
- **Flows:** unlike carry-over, it is read for the evening flow, every full ritual and the check-in. The timeline editor has no priorities step, so nothing is read for it.
- **Prop:** `TodayPlanner` gets `weeklyOutcomes?: string[]` and passes it to `TodayPriorities`. The theme is not shown in the planner.
- **Row:** headed "This week", below the still-open tasks from 4b, with one chip per outcome in the same style.
- **Tap:** calls the existing `onUseText(role, title)` for the first empty slot, main focus and then second task. Recharge is never filled. The slot's default length applies (90 or 60 minutes). The choice is announced and keyboard focus moves to the filled row, as for the task chips.
- **Left out:** an outcome whose text is already the title of one of the day's priorities. The row disappears when nothing is left or both slots are filled.
- **Nothing is written before the user saves,** and the outcomes don't affect the dirty check or drafts.

## Unchanged

- The Weekly Plan form, its prompt and its XP.
- The carry-over rules, the planner's steps and what a saved plan contains.

## Tests

- **`src/lib/weekly-plan.test.ts`:**
  - each result state, including missing flags and an entry without marked answers;
  - the week's bounds for a Monday and a Sunday;
  - order, empty and repeated outcomes, a multi-line and an over-long answer;
  - flags ignored on other field types;
  - a failed read gives `unavailable` and a fixed log line.
- **`src/components/dashboard/ThisWeekSection.test.tsx`:** planned with and without a theme, the link to the entry, the open state with its button, the open state hidden with the ritual off, and nothing when unavailable.
- **`src/lib/dashboard-sections.test.ts`:** the new section id.
- **`src/components/planning/TodayPriorities.test.tsx`:** the chips, the slot they fill, chosen outcomes left out, the row hidden when both slots are filled, and focus moving to the row.
- **`src/components/planning/TodayPlanner.test.tsx`:** a tapped outcome is saved as a text priority, and an untouched planner with weekly outcomes is not dirty.
- **`src/components/planning/TodayPlanScreen.test.tsx`:** the plan date and template id passed on, the outcomes passed in the ritual and the check-in, no read for the editor, and none for `open` and `unavailable`.

## Docs

- `docs/features/core-app.md`: the section, its place in the order and what it opens.
- `docs/features/planning-tasks-habits.md`: the "This week" row.
- `docs/features/journal.md` and `docs/backend/data-model.md`: `config.weeklyRole` and the migration.
- `docs/operations/testing.md`: the new and extended tests.
- `docs/README.md` "Last verified" stays untouched.
