# Today planning, tasks, habits, and routines

## Today Plan

`/plan` is the daily planner implemented by `TodayPlanner`. It has two modes:

- **Plan editor.** When today already has blocks, `/plan` opens straight on the timeline (`TodayPlanScreen` passes `startAt="timeline"`), except while a plan saved the evening before is unconfirmed: then it opens the morning check-in (see "Planning tomorrow and the morning check-in" below). The header shows "Edit today's plan" and a save state ("All changes saved", "Unsaved changes", "Saving…", "Saved at HH:mm") instead of step numbers. The page is the same timeline as the ritual's timeline step ("Add to your day" and the whole day from 00:00). The footer has "Dashboard" and "Save plan"; Save is disabled until something changed. Saving (`savePlanEdits`) writes the plan and stays on the timeline. It does not require a main priority, keeps `ritual_completed_at` (or sets it if the plan never had one), and on failure keeps the edits on screen with "Not saved. Your changes are still here in this tab.", turns the header status red ("Not saved") and scrolls the message into view, since Save sits in the footer and the message at the end of the page.
 Leaving with unsaved changes offers "Save plan", "Continue editing", "Leave and keep draft" and "Discard draft". `?step=timeline` opens the same editor, with the same exception.
- **Daily ritual.** Without blocks, or with `?step=ritual` (the only step value that skips the check-in) (linked from the editor as "Start the full daily ritual instead (mood, intention, priorities)"), the five-step ritual below runs from the start.

### Steps

The step order lives in `src/components/planning/planner-steps.ts` (`PLANNER_STEP_IDS`). The header reads "Step N of 5", from 640px up with the step name in front ("Shape your day · Step 5 of 5"), over a five-part progress bar. Each step shows only its title as the heading, without a line of explanation under it. The header (close button, title, date, step status, progress bar) and the footer frame come from `StepFlowShell` (`src/components/ui/step-flow-shell.tsx`), which the journal uses too; the planner passes its own status and footer buttons.

1. **Mood** — "How are you feeling right now?"; once a mood is picked, "Why is that?" offers optional reasons. Required to go on.
2. **Gratitude** — "What are you grateful for?", the three lines Morning Reflection asks: "I'm grateful for…", "I'm also grateful for…" and "And grateful for…" (the last two marked "Optional"), up to 200 characters each (`PlanGratitude.tsx`). One filled line is required; "Next" without one shows "Write down one thing you are grateful for before moving on." and marks the first line. Spaces alone do not count.
3. **Intention** — "What should guide today?". Optional.
4. **Priorities** — "Set your priorities". One main focus (required), one optional second task, and a separate, optional moment to recharge. See [Priorities step](#priorities-step). "Next" turns the chosen priorities into blocks (`buildTodayPlanSchedule`). They start at 08:00, or, when today is planned later than that, at the next quarter hour at least five minutes after now in the profile time zone. Blocks that already have a time keep it. A priority that no longer fits before midnight gets no block.
5. **Shape your day** — "Schedule your day". The timeline with "Add to your day". See [Timeline step](#timeline-step). It is the last step: the footer button reads "Save plan · +15 XP" ("Save plan" when the day was confirmed before) and saves the day (`commitPlan`). Saving is refused, with the reason under the page, while a block is invalid, two blocks overlap or (with a connected Google Calendar) a block sits on a calendar event. A saved plan counts as a streak day, see [XP and streak](#xp-and-streak).

**A first plan is shorter.** Someone who has never planned a day (no other `day_plans` row) gets two steps instead of five: "What matters most today?" and "Schedule your day" (flow `first`), also from links with `?step=ritual`. Mood, gratitude and intention come with the second plan. If the check for other plans fails, the full ritual runs.

Daily anchors used to be a step of their own between the priorities and the timeline, and a review step used to follow the timeline; both are gone. The footer shows "Back" (on the first step "Dashboard") and "Next", on the last step "Save plan".

Each outcome can include a duration and a linked existing task. The plan metadata still carries `day_start`, `day_end` and `shutdown_time` from when the day had set hours and a day-end reminder; the planner no longer shows or changes them.

### Priorities step

`src/components/planning/TodayPriorities.tsx` renders the step as an overview with no form on it. There are three rows, plus the carry-over suggestions and hint when the planner carries a day over (see [Carry-over](#carry-over)) and the week's outcomes (see [Weekly outcomes](#weekly-outcomes)). They are separated by hairlines rather than boxed in cards, so the main focus visibly outweighs the rest:

- **Your main focus** (`must_win`). It has a thin primary-coloured accent on the left. The chosen title is set larger than the line under it, which shows the block length and, for a linked task, its due date (`describeTaskDue` in `src/lib/today-plan.ts`: "Due today", "Due tomorrow", "Due Aug 3", "Overdue since Jul 20"). A plain-text focus shows "Not saved as a task" instead. Empty, the row reads "Choose your main task", with "Required. If you finish one thing today, make it this." under it. "Next" without a main focus shows "Choose your main focus before moving on." and turns the accent to the destructive colour. The main focus can be changed but not removed.
- **Also worth doing** · Optional (`progress`). Less weight: base-size title, muted empty state "Choose a second task". When filled it has a "Remove second task" button beside the row.
- **Suggestions** (`carryOverTasks`, `carryOverLabel`; see [Carry-over](#carry-over)). Under the second task, when a slot is still free and the day carried over open tasks, a small row under the heading the caller passes in `carryOverLabel`, with one outline chip per task, its title as the whole label. A tap fills the main focus first, or the second task once the main focus is set, through `onSelectTask`. Tasks already chosen for a role are left out, and the row disappears when both slots are filled or nothing is left. Recharging is never filled from here.
- **This week** (`weeklyOutcomes`; see [Weekly outcomes](#weekly-outcomes)). Below the suggestions and in the same style, one chip per outcome of the Weekly Plan. A tap fills the same slots, through `onUseText`.
- **"From your Evening Review"** (`focusHint`; see [Carry-over](#carry-over)). A small primary-coloured line under a main focus the planner pre-filled from the Evening Review. It is shown only when the caller sets `focusHint`.
- **A moment to recharge** (`health`). Its own section under a second hairline, with a leaf icon and "Make room for yourself, too.". The action button reads "Add", or the chosen activity once there is one, with "Remove recharge moment" beside it. Recovery is not a third priority level.

Every row is a single button with a visible change indicator (chevron; "Change" from 400px up). It opens `src/components/planning/PriorityPickerDialog.tsx`, a compact dialog with:

- The current choice, if any. Its "Block length" in minutes (5–240, digits only, typed digit by digit, snapping back on blur when unusable) lives here instead of on the overview. For the second task and recharge there is also "Remove from today". When tomorrow is being planned, the dialog says "tomorrow" instead (`day`).
- The task search: `TaskCombobox` in its `inline` mode (`src/components/planning/TaskCombobox.tsx`). The list stays under the field instead of in a popup, shows every loaded task with due date, estimate and "High priority" on a second line, and is navigated with the arrow keys through `aria-activedescendant`. A title with no exact match offers "Create task “…”" and "Plan “…” without a task". The first creates a real task through `createTask` with only the title. The second keeps the outcome as plain text (`task_id: null`), as earlier plans could.
- For recharge only, while the search is empty, three starting points as plain text: "Go for a walk", "Stretch for 10 minutes", "Read a book".

Choosing closes the dialog straight away. The overview shows the result, a polite live region announces it, and focus returns to the row that opened the picker. Removing from the overview also puts focus back on that row. With a pointer or keyboard the search field takes focus on open. On touch the dialog title does, so the on-screen keyboard does not cover the list. A task creation that fails keeps the dialog open with "Could not create the task. Please try again." and the typed title. A second create cannot start while one is running.

A task can hold only one role for the day. The picker leaves out tasks used by another role, and `assignTaskToRole` in `TodayPlanner` refuses one that slipped through. Choosing a task for today only writes the plan: the task's record, including its due date, is not updated. A created task gets no due date.

Going back from the timeline and changing a priority updates its block: `buildTodayPlanSchedule` gives an existing block with that `outcome_role` the new title and task link (`source_type`/`source_id`) and keeps its times, and drops the block of a priority that was removed. Going back and forward again never adds a second block for the same priority.

### Timeline step

From top to bottom, in one column of at most 48rem (no side panels):

1. **"Add to your day"**, the step's main action, with "Tasks, habits, reflections, breaks or anything else." beside it.
2. A conflict banner when blocks overlap: "Two blocks want the same minutes." with "Space them out" (`resolveOverlaps`). For a block on a calendar event it reads "A block overlaps a calendar event." (see [Calendar events on the timeline](#calendar-events-on-the-timeline)).
3. **The timeline** (`src/components/planning/PlanTimeline.tsx`), described below.

There is no day-hours setting, no summary of scheduled and unplanned time and no list of flexible items: the timeline always covers the whole day, 00:00 to 24:00 (`FULL_DAY_START` / `FULL_DAY_END` in `TodayPlanner`, passed to the timeline and both dialogs).

#### The timeline

A block is as tall as it is long (1.2px per minute). Each shows its title and, from 40 minutes up, "08:00–09:30 · 1h 30m" plus its priority ("Main focus", "Second task", "Recharge"), "Outside day hours" and "Overlaps" where they apply. Shorter blocks show title and times on one line. The timeline sits on a surface of its own (`data-slot="plan-timeline"`: card colour, border, light shadow; in the dark theme a lighter muted fill, since there the card colour equals the page colour), the one card on the step. Each block has its category or mission colour on the left edge and a fill of the same hue mixed into the card colour (`color-mix`, 10–15 %), opaque so hour lines do not show through; the main focus has the strongest fill, plain blocks a muted one. `PlanTimeline` can still mark a block outside the day hours (dashed border, `data-outside="true"`, shaded time), but with the whole day as the window the planner never triggers it.

On today's plan a red line with a dot marks the current time, with the time in the hour gutter (`src/components/planning/NowLine.tsx`). It follows the profile time zone and moves every minute (`useMinuteClock` in `src/lib/use-minute-clock.ts`). It is not drawn on tomorrow's plan, and it goes away when the plan's day ends. The view does not scroll to it, and past time stays editable.

Free time at least 20 minutes long carries a visible "+ 45m free" label. Hovering previews the hour that would be offered; tapping (or Enter on the focused gap) opens "Add to your day" with that start filled in and suggested lengths capped to the room before the next block.

The timeline opens with the day drawn at scale, except the free hours before the first block: from two hours on they start folded, because on a phone they pushed the day itself off the screen. An empty day is not folded. The button above it reads "Compact view" and folds free time of two hours or more (`COMPRESS_FREE_MINUTES`) into one 48px row each: "12:00–18:00 · 6h 15m free" with "Show" (`aria-expanded="false"`). Only free time folds, so every block keeps its real height and its real distance to its neighbours (`timelineSegments`, `offsetForMinute`, `minuteForOffset` in `src/lib/today-plan.ts`). "Show" opens one folded stretch at scale; once any stretch is open, the button above the timeline still reads "Compact view" and folds them all again, and "Show full day" reappears after that to open every stretch at once. The button is only shown when the day has a free stretch long enough to fold. The layout is held still while a block is dragged. The state is `view` (`day`, `full`, `compact`) in `src/components/planning/PlanTimeline.tsx`; it is not remembered between visits.

Blocks are dragged to move and pulled at the always-visible bar on their bottom edge to lengthen (a thin strip on blocks under 20 minutes, so a tap still opens them). Both go through `applyBlockTimeChange`, which carries every later block along by the same amount. While dragging, a polite line above the timeline says where the block is and how many later blocks it moves ("Also moves 2 later blocks."). A drag that moved does not also open the block.

Tapping a block, or Enter/Space on it, opens `BlockEditorDialog.tsx` ("Edit block"), the full alternative to dragging: title, "Starts", "Ends" (moving the start keeps the length), "Type", and for a priority block "Main focus for today · linked to a task". Nothing changes until Apply; Cancel leaves the day as it was. Problems are stated at their field ("Give this block a title.", "Enter a start time.", "The end time has to be after the start time.") and disable Apply. When the new times would push later blocks, a group titled "This change moves N later blocks" lists them with their new start and shift ("Side quest → 09:45 (+30m)") and offers "Move them along" or "Keep them where they are". An overlap that results is named at the start or end field ("Overlaps “Side quest” (09:15–10:00). You can still apply and space them out on the timeline."). "Remove from plan" takes the block out of today's plan and says what stays ("Removing it keeps the task in your task list."); the planner does not offer "Keep flexible instead" (`onKeepFlexible` is not passed). Arrow keys move a focused block by 5 minutes, Shift with an arrow changes its length; the hint is tied to each block through `aria-describedby`. A block whose times cannot be drawn is listed under the timeline with "needs a valid time" and opens the same editor.

#### Add to your day

`src/components/planning/AddToDayDialog.tsx`, opened by "Add to your day" and by tapping free time. "What to add" is a row of choices: Task, Habit, Reflection, Break, General, and for admins with workouts Training. When tomorrow is being planned, its texts say "tomorrow" instead of "today" (`day`).

- **Task**: the inline `TaskCombobox` (search, "Create task “…”", "Plan “…” without a task"). Tasks already on the timeline are not offered. The chosen task shows its due date with "its due date stays as it is"; the planned time is stored in the block only.
- **Habit** and **Reflection**: a list of the user's habits or journal templates. Habits and reflections already done today are hidden; "Show completed (N)" shows them, marked "Done today". Each row says its suggested length and, when already planned, "In today's plan · 10:00–10:15" or "In today's plan · no time reserved". Reflections say "Built-in template" or "Your template", and templates with the same name keep the "(standard)" / "(your copy)" names from `journalAnchorTitles`. Then a time block (start and length). The dialog can also offer "Keep flexible" ("On today's list, no time reserved."), but the planner passes `allowFlexible={false}`, so every habit or reflection added gets a time.
- **Break**: a name ("Break" by default) and a time block.
- **General**: a "Title" (required: "Give the block a title.") and a time block, for anything that is neither a task nor a habit, such as lunch or a call. It is saved as a plain block (`category: "other"`, `source_type: "manual"`, no `source_id`, no mission) and creates no task, habit or anchor; "Plan “…” without a task" under Task does the same from the search field.
- **Training**: always a time block.

Time blocks take "Starts" and "Length" (5 minutes to 4 hours). The field states problems ("Enter a start time.", "This would run past midnight. …"), a collision ("Overlaps “Side quest” (09:15–10:00).") with a button to "Start at 10:00 instead" (`firstFreeStart`), otherwise "Ends at 10:45". Without a choice, confirming says "Choose a task, or type a title." (or "Choose a habit." / "Choose a reflection."). The confirm button reads "Add to your day", or "Update today's plan" for a habit or reflection already in the plan.

Nothing is planned twice: the dialog accepts one confirm and closes, a task already on the timeline is retimed instead of added again, and habits and reflections go through `reserveAnchorBlock` and `keepAnchorFlexible`, which keep one anchor and at most one block per habit or template. Planning is not doing: nothing here checks off a habit or writes a journal entry, and habits stay on their normal pages whether planned or not.

#### Flexible habits and reflections

A habit or reflection kept flexible is stored in `metadata.anchors` without a block (`flexibleAnchors`). A reserved one is the same anchor plus one block with `mission_type: "anchor"`, `source_type` `habit` or `journal` and `source_id` the habit or template id (`blockForAnchor` matches on these, never on the title). Training (`source_type: "workout"`) always gets a block.

The planner no longer creates flexible items and no longer lists them: "Also today" was removed together with "Keep flexible" in its dialogs. Flexible anchors saved before stay in the plan's metadata and are saved again unchanged, but they are not shown anywhere in the planner.

At least one main priority is required to finish the ritual; the plan editor does not ask for one.

### Calendar events on the timeline

Admin experiment. For a trusted admin with a connected Google Calendar, the plan day's Google events are drawn on the timeline as fixed, striped items, and all-day events as chips above it ([details](./google-calendar-sync.md#calendar-events-on-the-timeline)). Blocks can't be dragged onto an event, "Edit block" and "Add to your day" refuse a time on one, "Space them out" moves blocks past events, and a plan with a block on an event is not saved until the block moves. Without a connection, and in the journal's Day planner field, nothing changes: the helpers in `src/lib/today-plan.ts` take the events as an optional `fixed` argument and behave as before without it.

### Persistence and drafts

The committed plan is stored in `day_plans`. Rich Today Plan metadata is serialized into the notes field with the prefix:

```text
LIFEQUEST_TODAY_PLAN_V1:
```

The envelope preserves legacy free-form notes rather than replacing them. `gratitude` holds the gratitude lines: a draft keeps all three in place, empty ones included, and the final save keeps only the filled ones, trimmed (`gratitudeToSave`). Plans saved before the step existed have none. `shutdown_time` is `""` when the day-end reminder is turned off; a missing or unreadable value still falls back to the day's end, as plans from before the switch expect.

Before commitment, the planner stores a user-and-date-scoped draft in `sessionStorage` (`lifequest:today-plan:<userId>:<date>`): the metadata, the blocks, and the step it was on as a step id (`"timeline"`). A restored draft shows "Your unfinished plan was restored." and reopens on that step, but never past a missing answer: without a mood on the mood step, without a gratitude line on the gratitude step, without a main focus on the priorities (`furthestStepFor`). Drafts from before the anchors step was folded in carry no step (reopen at the start), an old step index (0–5 of the six-step order) or the name `anchors`; `resolvePlannerStep` maps the old anchors step to the timeline, and the old `review` (or `commit`) step too. The plan editor ignores the stored step. Closing or leaving a dirty plan asks for discard confirmation. No database write occurs until commit, apart from creating a task from a picker or "Add to your day".

Saving is guarded against double taps by a ref, so a second tap while a save runs sends nothing. A failed final save keeps every choice on screen and in the draft, shows "Your plan is still safe in this tab, but it could not be saved." with "Retry save", and stays on the timeline. Removing anything from the plan only changes `day_plans`; tasks, habits, journal templates and their history are separate records. After a successful save, both `savePlanEdits` and `commitPlan` call `requestCalendarSync()` (`src/lib/integrations/google-calendar/request-sync.ts`). For a trusted admin with a connected Google Calendar it sends one fire-and-forget request that brings the calendar up to date ([Google Calendar sync](./google-calendar-sync.md)); for everyone else it does nothing. The save never waits for it.

### XP and streak

Confirming a plan (the ritual's final save, or the check-in's "Start my day") earns 15 XP (`DAILY_PLAN_XP`), once per day: `recordPlannedDay` (`src/lib/plan-xp.ts`) writes one `xp_events` row of type `daily_plan` pointing at the `day_plans` row, and pays nothing when that row exists. If the XP cannot be recorded, the plan and the streak still count.

The ritual's final save also counts the day for the streak like a saved journal entry. After the plan is stored, `recordPlannedDay` calls `recordStreakDay` (`src/lib/streak-day.ts`) with the plan's date and the `day_plans` row id. It applies `resolveStreak` and settles a spent freeze, an archived broken streak, a milestone bonus (`streak_bonus` XP event pointing at the plan) and the profile's streak, best streak and `last_journal_date`. A second plan or entry on the same day changes nothing (`same_day`). Saving edits in the plan editor does not count.

The result goes to the user store as after a journal entry: the top bar's streak (`updateStreak`) and any milestone bonus (`addXp`) change at once, and a streak that grew opens the streak celebration (`notifyStreakExtended`). `StreakOverlay` is mounted in the app layout, so it opens on the page the planner returns to. If counting the day fails, the plan stays saved and the planner continues as usual without a celebration; the error is only logged.

### Planning tomorrow and the morning check-in

`/plan?day=tomorrow` (`src/app/(app)/plan/page.tsx`, `parsePlanDay`) plans the next calendar day in the profile timezone (`tomorrowInTimezone`). `TodayPlanScreen` reads that day's plan, habit logs and entries; tasks overdue for that day come first, then those due that day. The header reads "Tomorrow · {weekday, month day}".

Which steps run is decided by `plannerEntryFor` (`src/components/planning/planner-steps.ts`):

| Case | Flow |
| --- | --- |
| `?day=tomorrow`, no plan for tomorrow yet | Evening flow from the start |
| `?day=tomorrow`, tomorrow has a plan (a block, `planned_ahead_at` or `ritual_completed_at`) | Tomorrow's plan on the timeline (editor) |
| Today, plan saved the evening before and not confirmed, no `?step=ritual` | Morning check-in |
| Today, blocks present, no `?step=ritual` | Editor (unchanged) |
| Today, nothing planned on any day yet | First plan: two steps |
| Otherwise | Full five-step ritual (unchanged) |

- **Evening flow:**
  - Three steps: "What should guide tomorrow?", "What matters most tomorrow?" (main focus required) and "Shape tomorrow".
  - "Save plan for tomorrow" stores the plan with `planned_ahead_at` and leaves `ritual_completed_at`, mood and gratitude as they were. It earns no XP, counts no streak day and syncs the calendar.
  - Editing tomorrow's plan on the timeline never confirms it either, and has no link to the full ritual.
  - Due labels still read against the real today (a task due tomorrow says "Due tomorrow"): `TodayPlanScreen` passes `calendarToday` and the planner describes due dates against it. The main-focus hint says "If you finish one thing tomorrow, make it this."
- **Morning check-in:**
  - Mood, gratitude, then "Your day" (`src/components/planning/PlanOverview.tsx`). That step shows the intention, the filled priorities and the blocks in time order, or "Nothing on the timeline yet."
  - "Start my day" stores the new mood and gratitude and sets `ritual_completed_at`. It counts the streak day and syncs the calendar like the ritual's last step, and leaves the blocks as planned.
  - "Adjust plan" continues in the full ritual at the priorities (step 4 of 5), keeping the answers; "Save plan" there confirms the plan.
- **Unchanged:** the dashboard and the morning reminder still treat the Daily Plan ritual as done only once `ritual_completed_at` is set, so a plan made ahead is still offered and reminded until the check-in.
- **Drafts** store the flow they were left in. A draft restored into another flow keeps its answers but starts that flow at its first step. The step is clamped by the flow's required answers: tomorrow needs a main focus; the check-in needs a mood and one gratitude line.

### Carry-over

When a plan is started, `TodayPlanScreen` carries over from the day before it (`src/lib/carry-over.ts`):

| Planner opens as | Carried over from |
| --- | --- |
| Evening flow (`/plan?day=tomorrow`, tomorrow not planned yet) | Today |
| Full ritual today, no plan made the evening before | Yesterday |
| Editor, morning check-in, or `?step=ritual` over a plan made ahead | Nothing |

- **Focus from the Evening Review:**
  - The answer of the field marked `config.tomorrowFocus` in that day's complete Evening Review (the template set as `ritual_settings.evening_review`) fills an empty main focus as a text priority of 90 minutes.
  - The answer is read as one line: whitespace collapsed, cut to 160 characters (the plan's title limit) and trimmed, so it stays the same once saved. An emoji the cut would split is dropped (`capOutcomeTitle`).
  - The row shows "From your Evening Review" while the main focus is still that text, and its button label says so too.
  - A stored main focus and a restored draft win over it.
  - It is part of the starting state, so closing without a change asks nothing.
- **Priorities left open:**
  - Main focus and second task priorities of that day whose task is still open (not completed, not cancelled) appear under the priorities as "Still open from today" or "Still open from yesterday".
  - A tap makes the task the main focus, or the second task once the main focus is set. Recharge is never filled from here. Keyboard focus then moves to the filled row, since the chip is gone.
  - Chosen tasks are left out, and the row disappears once both slots are filled.
  - Text priorities are not carried over, because they have no done state.
  - The carried tasks are added to the planner's task list, which is otherwise limited to 40 open tasks.
- **No writes and no blocks:**
  - Nothing is written before the user saves.
  - Blocks and times are not carried over.
  - Any failed read means no carry-over, and the planner works as without it. The one exception is the `ritual_settings` read: if it fails, the planner logs "Planner settings could not be loaded" and still carries the open tasks, but no focus, because the Evening Review template is unknown.

### Weekly outcomes

The priorities step offers the outcomes of the Weekly Plan in a "This week" row. `TodayPlanScreen` reads them with `fetchWeeklyPlan` (`src/lib/weekly-plan.ts`) for the week of the planned day, so planning Monday on Sunday evening reads the new week, including a Weekly Plan written that same Sunday. Unlike carry-over, they are also read for the check-in ("Adjust plan" leads to the priorities) and for the ritual over a plan made ahead. The timeline editor has no priorities step, so nothing is read for it.

- A tap makes the outcome the main focus, or the second task once the main focus is set, as a text priority with the slot's default length (90 or 60 minutes). No task is created. Recharge is never filled from here, and keyboard focus moves to the filled row.
- An outcome that is already the title of one of the day's priorities is left out. The row disappears when nothing is left or both slots are filled.
- Without a plan for the week, or when it could not be read, there is no row. The theme is only shown on the dashboard (see [This week](./core-app.md#this-week)).

## Task manager

`/tasks` is the full user task manager. `TaskList` remains a compact, backward-compatible dashboard consumer.

### Views and sorting

`TaskManager` renders the whole page: header, views, rows and dialogs. The header says how many tasks are left for today, "Done for today", or the date on a day with nothing due. The views are underlined tabs (`ViewTabs` in `src/components/ui/view-tabs.tsx`) with the number of open tasks:

| View | Groups |
| --- | --- |
| Today | "From earlier" (overdue open tasks) and "Today", then "Done today" |
| Upcoming | "Tomorrow", "Next 7 days", "Later", by date |
| No date | One list; each row offers "Do today" |
| Done | "Today" and "Earlier", latest first |

Apart from Upcoming and Done, tasks are ordered by priority: high, medium, low. The groups come from `groupTasks` in `src/lib/task-manager.ts`. An overdue task is not called overdue: its row says "From Dec 30".

On a day with nothing due and nothing done, Today says so and offers up to three tasks without a date ("Waiting without a date"). After a finished day it offers none.

The search button in the header opens the search field and the priority filter ("Any priority", "High", "Medium", "Low"). Searching looks through title and description of every task, in all views, open ones first (`searchTasks`); closing it clears both.

### Rows

A row (`src/components/tasks/TaskRow.tsx`) has the check circle, the task, and a "More for <title>" menu. Pressing the task opens the editor. The menu holds "Do today", "Move to tomorrow", "Bet coins", "Edit" and "Delete", each only where it applies; a done task has "Reopen" and "Delete" besides "Edit".

Every open task shows its priority twice: a flag with the word and the colour of its circle (`src/components/tasks/task-priority.tsx`), so the colour is never the only sign. The row also shows the description on one line, the due date where no heading says it already, a bet, and "In today's plan" when today's plan has a block for the task (`plannedTaskIds`, read on the server page). Planning a task never changes its due date.

The check circle is `CompletionToggle` (`src/components/ui/completion-toggle.tsx`): a single `role="checkbox"` button named "Complete <title>" or "Reopen <title>" with a 44px hit area. The Checkbox primitive it replaced paired its box with a hidden native input, which accessibility tooling listed as a second, unnamed checkbox.

### Ticking off

Ticking a task pops the circle, sends out a few leaves (`src/components/ui/check-burst.tsx`) and strikes the title through, with a short wooden knock. The row stays in place for that moment, then closes and the task moves to "Done today" (`src/components/ui/use-settling.ts`). Under reduced motion only the tick and the line show, and the row moves without closing. A note says "+5 XP", or "Task done" when it paid nothing, with "Undo" (on `/tasks` only, which mounts the `Toaster`).

The sounds are synthesised in `src/lib/check-sound.ts`, so no file is loaded. They are on by default and switched off per device under [Settings](./core-app.md#settings) (`lifequest:check-sounds` in `localStorage`). The dashboard's Tasks and Habits sections play the same knock.

### Finishing the day

Ticking the last open task of the Today view, overdue ones included, plays a closing scene in place of the list: the user's avatar, in the gear worn, walks up a hill to the rising sun and throws up their arms, four notes sound, and the check circles of "Done today" turn green one after another. The page scrolls to it. "That was everything for today." stays as a still picture for the rest of the day, also after a reload. There is no overlay and no extra reward.

- Only ticking starts it. Moving or deleting the last task does not, and neither does a tick while searching or in another view. Work never plays it.
- It plays once per user and day (`src/lib/day-celebration.ts`, in `localStorage`), so unticking and reticking does not repeat it. If the tick fails to save, the claim is given back and the retry plays it.
- Screen readers hear "All tasks for today are done" once, from a live region.
- Under reduced motion the finished picture appears at once.

The scene is `SummitCard` with `SummitScene` in `src/components/scene/`. `completesTaskDay` and `tasksDoneToday` in `src/lib/task-manager.ts` decide when a day is finished.

### Supported operations

- Create and edit title, description, priority, and due date. The dialog asks for the title first; the description sits under a collapsed "Details (optional)" that opens by itself when the task already has one. The due date is four buttons, "Today", "Tomorrow", "Choose date" and "No date" (`DueDateField` in `src/components/tasks/DueDateField.tsx`, computed from the profile day passed in as `today`), with a line under them saying what will be saved ("Due tomorrow. Planning it into a day is separate."). Only "Choose date" shows the calendar, and it stays selected once pressed, also on a task already due today or tomorrow.
- `/tasks?new=1` opens the create dialog directly (the quick action sheet's "Task").
- Complete and reopen.
- Move an open task to today or tomorrow, with "Undo" (not while a bet runs on it).
- Bet coins that a task gets done by its due date, see [Task bets](#task-bets).
- Delete after confirmation.
- Retry a failed mutation.

The editor uses a full-height sheet on mobile and a centered dialog on desktop.

The popover is capped to the height Base UI measures as available (`--available-height`) and scrolls inside it, so in a short window (200 % zoom) the calendar stays on screen instead of flipping up past the top edge. The calendar popover is layered above the dialog on its positioned wrapper (`PopoverPrimitive.Positioner` in `src/components/ui/popover.tsx`, `z-[90]`), not only on the inner popup. With the layer on the popup alone, the wrapper stayed at the page's base layer: the calendar opened behind the task dialog and clicks on its days hit the dialog's priority buttons. Select, dropdown and tooltip positioners use the same layer. Below `sm` the field is the native date input.

### Dates

Task due dates are stored as `YYYY-MM-DD`. Helpers parse date-only values at local noon so that neither a positive nor a negative UTC offset can shift them into an adjacent day.

`taskViewForDate`, `groupTasks`, `tasksDoneToday`, `completesTaskDay`, and `countTaskViews` take the current day as a required argument, and `TaskManager` receives it as a prop resolved from the profile timezone on the server. Do not reintroduce a `localDateKey()` default: it silently swaps the profile day for the device day, which is how the Today column used to roll over at a different moment than the dashboard and habits.

### Mutation behavior and XP

Task mutations use locks to prevent repeated submission, optimistic updates where helpful, rollback on failure, and a visible error with "Retry". The loading placeholder shows only for the first load; the reload after a change is silent, so the list stays in place, and a failed reload keeps the list that is there.

Completing an ordinary task awards 5 XP once, through `completeTaskWithReward` in `src/lib/tasks.ts` wherever a check-off is offered (task list, dashboard section, Next up). Reopening keeps the XP, and completing again does not pay twice. The client checks for an existing `xp_events` row with the task as its source before applying the reward. Create dialogs guard submit with a ref set before the first `await`, so a double tap creates one task. This check and the subsequent writes are not one atomic RPC, so the database remains the correct place for any future stronger idempotency guarantee.

The public task manager deliberately exposes only durable basic fields. Project status, estimates, subtasks, and blocked states belong to the admin project workspace.

### Task bets

A user can stake coins that an open task gets done by the end of its due day, in the profile timezone. Done in time pays back twice the stake. Tables, functions and triggers are in `supabase/migrations/20261119120000_task_bets.sql`; the client side is `src/lib/task-bets.ts`, `TaskBetDialog.tsx` and `TaskManager.tsx` in `src/components/tasks/`.

- **Where.** On the user's own task lists (`/tasks` and the dashboard's task list), where tasks earn rewards. Not in Work (`projectId` set or `awardCompletionXp` off).
- **Which tasks.** Open, due today or later, and never bet on before (`canBetOn`). Such a task has "Bet coins" in its row menu.
- **Placing.** "Bet coins" opens `TaskBetDialog`: "Bet on this task", the task and its deadline ("by the end of today" or of its date), a stake from 1 to 20 coins with − and + buttons and "5 coins", "10 coins", "20 coins", "If done in time +N coins", "Your coins" and a line on losing ("If it is not done by then, or the task is deleted, the stake is gone. The due date is locked while the bet runs."). The stake starts at 10, or at the balance when that is lower. More than the balance shows "Not enough coins for this bet." and disables "Bet N coins". `place_task_bet` checks everything again on the server and takes the stake from `city_states.coins`; a refusal shows its reason in the dialog (`PLACE_BET_MESSAGES`: stake, task gone, already done, no date or past, "This task already had its bet.", "That makes 3 bets today. Try again tomorrow.", not enough coins). The new balance goes to the top bar (`setCoins`).
- **Running.** The row shows "Bet 20 · win 40", and its menu cannot move the task. The editor disables the due date with "The due date is locked while a bet runs on this task.", and the database refuses any due date change for a task with an open bet (`bet:due_date_locked`, shown in those words).
- **Won.** Completing the task on or before its due day settles the bet in the same database update (trigger `tasks_settle_bet_on_completion`) and pays twice the stake. Completing it later loses. The row then reads "Won 40" or "Lost 20".
- **Lost.** A bet whose due day has passed is lost the next time a task list loads (`settle_task_bets`). Deleting the task loses it too (`tasks_lose_bet_on_delete`); the bet keeps the task's title.
- **Results.** `settle_task_bets` returns each settled bet once (`seen_at`). The task list calls it on load and right after a task with an open bet is completed, and shows "You won 40 coins on “…”." or "You lost 20 coins on “…”." in an amber notice until dismissed, with the balance updated.
- **Against farming.** One bet per task, ever (a reopened task cannot be bet on again, and reopening keeps a win), and at most three new bets per local day. Completion is the user's own check-off, so a bet is a promise to oneself; the limits cap what a dishonest check-off can earn.

## Habit manager

`/habits` manages daily, binary habits using the existing `habits` and `habit_logs` data.

### Views

`HabitManager` renders the page: header, views and dialogs. The header says "N of M done today", "All done today", or the date while nothing is done. With the first check-in a progress bar opens under it.

- **Today** lists the open habits, and under "Done today" the ones checked off.
- **History** shows one day at a time: fourteen days as buttons, older ones through the date field. The heading counts what was done that day ("Dec 31: 4 of 6 done").
- **Archived habits** is in the "More options" menu beside "Add habit" and lists paused habits with "Restore".

A row (`src/components/habits/HabitRow.tsx`) shows the check circle, the icon and the name on up to two lines. On Today it also shows the last seven days as dots, with today as a ring until it is done, and from two days on the streak ("9 days"). Days before the habit was created have no dot. A habit with nothing done in that time shows neither: no row of empty dots, no zero (`recentHabitDays` in `src/lib/habit-manager.ts`).

The check circle is the same `CompletionToggle` as on [Tasks](#rows), named "Check in <name> today" or "Undo check-in for <name> today", with the day in place of "today" in History. Done is always the filled primary circle with a tick, whatever the habit's colour, and turns green only while the whole day is done (see [All habits done](#all-habits-done)). Checking in plays the same leaves and knock as a task, and the row moves to "Done today" once its tick has played ([Ticking off](#ticking-off)). In History the row stays where it is.

"Add habit" is a button in the page header (`PageHeader` in `src/components/ui/page-header.tsx`). It used to float at the bottom of the list, where on a phone the fixed navigation covered it and took its taps. `/habits?new=1` opens the create dialog directly.

### Supported operations

- Create/edit name, emoji, color, and an optional skill category. Creating asks for the name; icon, colour and skill sit under a collapsed "Icon, color and skill (optional)" (open when editing). New habits start with a neutral seedling icon (`DEFAULT_HABIT_EMOJI`, 🌱) instead of the green tick, which looked like a finished check-in. Existing habits keep their icon.
- A "Daily habit" note: checked off once a day, and days before creation never count as missed. Habits are daily only for the first beta; flexible weekdays and weekly targets ("3× a week") are a later extension and are not offered.
- Check or uncheck today.
- Check a past, non-future day after the habit's creation date.
- Reorder by dragging a row within its list on Today: a long press (250 ms) on touch, so a normal swipe still scrolls, or a 6 px mouse drag. "Change order" in the "More options" menu shows all habits in one list with a grip each, which is also the keyboard route (Space to pick up, arrows to move); "Done" leaves it. The new order is saved as `sort_order`.
- The create dialog on `/habits` shows "Ideas for you" when the user said what they want help with: up to three habits they do not have yet; a tap fills in the form ([Personalization](./personalization.md)).
- Pressing a row (anywhere but the check circle) opens it in `HabitEditorDialog`. In edit mode the dialog also links to the habit's stats page (`/habits/[habitId]`, "Details & stats") and offers "Archive habit". Archiving hands over to the existing confirmation dialog, so it stays two steps. The rows carry no separate edit or archive icons.
- Archive with confirmation. Long names wrap in the confirmation title and are clamped to two lines in the Archived list, clear of the Restore button. On a phone the editor's Save/Cancel footer sticks to the sheet's bottom edge and covers its padding, so the form never shows underneath it.
- Restore.
- Retry failed mutations after optimistic rollback.

Active habits cannot share the same normalized name.

Unchecking updates the matching log to `completed=false`; it does not delete the row. This preserves history and any journal linkage.

### Check-in rewards

Checking a habit true for the day grants XP and coins; unchecking claws them back. See [Gamification](./gamification.md#habit-check-in-xp) for the streak-multiplier formula and dedup guarantee. Reward failures are caught separately from the log save — a failed reward grant is logged to the console but does not roll back the check-in itself, since the log write is the source of truth for completion state.

The optional skill category set on a habit is copied onto its XP events, feeding the per-category totals on `/analytics`.

### All habits done

Checking off the last open habit of today is celebrated on both surfaces, once per user and day.

- **On `/habits`** the hiker climbs to the sun in place of the open list, as on [Tasks](#finishing-the-day): "All habits done today." with "All 6 are checked off. See you tomorrow.". Once they are up, the check circles pop one after another from the top. The habits stay in one list in their own order, and the picture stays for the rest of the day.
- **In the dashboard's Habits section** there is no scene. The check marks pop one after another, each turning green as it is reached, and the day's count gives way to an "All done today" badge that pops in.

On both, the progress bar turns green, and screen readers hear "All habits done today" once, from a live region. There is no overlay and no extra reward.

- "All" means every active (not archived) habit. A day filled in from History does not count, and neither does a habit checked off anywhere else (routines, the journal's habit-tracker field, the chat).
- The first completion claims the day in `localStorage` (`src/lib/day-celebration.ts`), shared by both surfaces, so unticking and reticking the last habit does not replay it, and a day finished on the dashboard shows the still picture on `/habits`. Without usable storage it plays on every completion rather than never.
- If the check-in fails to save, the claim is given back, so the retry plays it.
- The green end state shows whenever every habit is done today, also after a reload. Unticking a habit returns everything to normal.
- Under reduced motion there is no pop and no climb; the colours change directly.

`completesHabitDay` in `src/lib/habit-day-complete.ts` decides when a check-in finishes the day. `useDayCelebration` in `src/components/scene/use-day-celebration.ts` runs the celebration for Tasks and Habits alike; the dashboard's wave and badge are in `src/components/habits/day-complete.tsx`.

### Timezone

Habit date keys use the profile's IANA timezone. Do not replace this with the browser timezone or raw UTC date.

## Habit analytics

`/habits/[habitId]` provides the following. For a habit younger than 14 days it shows only the current streak and total check-ins, a "Not enough data yet … (day N of 14)" note, and, before the first check-in, a highlighted "Ready for the first check-in" card; completion rate, longest streak, weekly trend and weekday pattern appear from day 14:


- Current and longest streak.
- 30-day, 90-day, and all-time completion rates.
- A 42-day heat map.
- An eight-week trend.
- Weekday consistency.
- Recent completions.

Date arithmetic uses day-number helpers so daylight-saving changes do not change streak length.

## Routines

Routines group habits for a focused execution session.

Capabilities include:

- Create, update, archive, and delete a routine.
- Add and reorder routine items.
- Calculate completion progress from habit logs.
- Run a routine at `/routines/[routineId]/run`.
- Upsert the included habit completions during the run.

Current migrations restrict routine access to trusted admins even though routines appear in some shared application components. Routine item replacement currently deletes and reinserts items sequentially rather than using an atomic RPC.

## Shared integration contract

Tasks and habits are consumed by the dashboard, Today Plan, journal fields, and admin productivity hub. Changes should preserve:

- Compact component props used by dashboard widgets.
- `lifequest-data-updated` refresh events.
- Profile-timezone date keys.
- Journal-created task and habit flows.
- Existing Supabase columns and RLS boundaries.


## Project checklist compatibility

Main tasks remain the canonical Tasks/Planner items. `parent_task_id` identifies one-level project checklist rows; ordinary task reads, dashboard counts, Daily Planner suggestions, calendar and Productivity task lists exclude them and cancelled tasks. Task IDs in saved day plans remain unchanged when project assignments change. The shared editor's optional project context is used only by Projects. Completing checklist items neither auto-completes the parent nor awards admin XP.

Contacts link to existing main tasks via task_contacts. Editing contact assignments preserves project/Planner metadata; completion does not imply a real-world interaction. TaskEditorDialog accepts optional contact selectors and creation defaults. Public task screens do not query private contact attributes.
