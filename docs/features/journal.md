# Journal and insights

## Purpose

Journaling is the core reflection loop in LifeQuest. A journal template defines a sequence of fields; an entry stores the user's responses, can create related application data, awards progression, and can surface durable learnings.

Primary implementation areas:

- `src/app/(app)/journal/`
- `src/components/journal/`
- `src/components/template-builder/`
- `src/lib/field-registry.ts`
- `src/lib/insights.ts`
- `src/lib/learnings.ts`

## Journal home

`/journal` (`src/app/(app)/journal/page.tsx`) shows, from top to bottom:

- The recommended template for the current part of the day as a large card (`src/components/journal/recommended-reflection.tsx`) with a "Start · +N XP" button. The line above the name reads "Recommended now", or "Reflect again" when that kind of reflection was already written today. The card also says how many kinds of reflection are saved today, and is left out when there is no active template.
- Five tiles for the sub-pages (`src/components/journal/journal-section-nav.tsx`): Diary, Prompts (the [prompt library](./prompt-library.md)), Insights, Metrics and Templates.
- All other active system and user templates as tiles (`src/components/journal/template-picker.tsx`), then "New template". The recommended template is not repeated here, and the "Journal Prompt" template is left out because it needs a prompt from the library. Descriptions show from the `sm` breakpoint up.
- The five most recent entries as rows (`src/components/journal/entry-timeline.tsx`) with the entry's date, its first written answer (`entryExcerpt` in `src/lib/entry-excerpt.ts`, see [Archive](#archive-reading-and-editing); an answer to a library prompt has the prompt as its title) and up to two insight labels. "View all" opens the archive.

The current recommendation rule prefers a morning template before noon and an evening template after 17:00, with free writing as the middle-of-day fallback. If the preferred template has already been completed, the UI can indicate that it is a repeat.

The hour and the day both come from the profile's IANA timezone via `src/lib/dates.ts`. They used to be read from a hard-coded `Europe/Berlin`, which recommended the wrong template and counted today's entries against the wrong date for everyone else.

## Templates

System templates are globally readable and protected from user modification. There is one built-in Weekly Review, the one the weekly ritual uses; the older template of the same name is switched off (`is_active = false`, `20270102150000_one_weekly_review.sql`). Users can create and edit their own templates.

The field registry supports:

| Field type | Intended use |
| --- | --- |
| `heading` | Section title |
| `divider` | Visual separation |
| `text` | Short response |
| `textarea` | Long response |
| `markdown` | Long text with formatting and images from https links, written with a toolbar and Write / Preview (see [Diary](#diary)) |
| `number` | Numeric value, decimals allowed ("72,5" or "72.5"); optional min/max |
| `slider` | Bounded numeric reflection; unanswered until a number is picked (see below) |
| `select` | One option from a configured list |
| `mood` | Mood selection |
| `rating` | Star/scale rating |
| `checkbox` | Single boolean |
| `checklist` | Multiple checklist items |
| `prompt` | Random or configured writing prompt |
| `tasks` | Create tasks from the entry |
| `day_planner` | Define a day plan from the entry |
| `habit_tracker` | Check configured habits |
| `learning` | Capture a structured learning |

A slider starts without an answer (`src/components/journal/slider-input.tsx`): the thumb waits hollow in the middle, the readout shows "–", screen readers hear "Not answered yet", and a required slider holds the step until a number is picked. Every value can be picked, including the lowest and the one the thumb waits on. An optional slider left alone is saved as empty, not as its lowest value. Entries saved before January 2027 may hold the lowest value without anyone having chosen it, because the slider used to start there. `src/components/ui/slider.tsx` positions the thumb by percentage only: the journal mounts its steps hidden, and a thumb that has to be measured first stayed invisible.

Template fields carry position, labels, descriptions, required state, and type-specific configuration. The builder supports reordering and editing these definitions.

In the field editor (`src/components/template-builder/field-config-editor.tsx`), `text`, `textarea` and `markdown` fields have an "Automatically mark as" select (`src/components/template-builder/insight-default-select.tsx`) with "Nothing" and the five insight types. A type is stored as `config.defaultInsightType`; "Nothing" removes the key. New answers of the field start with that mark (see [Insights and learnings](#insights-and-learnings)). Duplicating a template copies the setting with the rest of `config`. Like every other field change, the default of an own template can only be changed while the template has no entries; a template with entries has to be duplicated first.

A `text` or `textarea` field can also carry `config.tomorrowFocus: true`. The answer of such a field in the Evening Review then pre-fills the next day's main focus in the planner (see [Carry-over](./planning-tasks-habits.md#carry-over)). The flag is set by migration on the Evening Review's "Tomorrow I will focus on..." field and has no control in the builder.

The Weekly Plan's theme and outcome fields carry `config.weeklyRole` (`theme` or `outcome`), also set by migration. Their answers in the week's latest complete Weekly Plan are shown on the dashboard (see [This week](./core-app.md#this-week)) and offered as priorities in the planner (see [Weekly outcomes](./planning-tasks-habits.md#weekly-outcomes)). Editing the entry changes both on the next load.

System templates stay read-only, with one exception for admins. On a system template's page (`src/app/(app)/journal/templates/[id]/edit/page.tsx`), a user with the trusted `admin` role who is not previewing as a normal user (`hasTrustedAdminRole` and `showAdminUi`) sees an "Insight defaults" button. It opens `src/components/template-builder/system-insight-defaults-dialog.tsx`, which lists the template's text fields, each with the same select. Save sends only the changed fields to [`PATCH /api/admin/templates/[id]/insight-defaults`](../backend/api.md#patch-apiadmintemplatesidinsight-defaults); with nothing changed it just closes. On success the dialog closes and the page refreshes; on error the message shows inside the dialog and the chosen values stay. A template without text fields shows "This journal has no text fields."

## Entry experience

### Number fields

A number field takes decimals with a comma or a point, so a weight like 72,5 can be tracked. It is a text field with the decimal keyboard (`DecimalInput` in `src/components/ui/decimal-input.tsx`, parsing in `src/lib/decimal.ts`) rather than `type="number"`: some mobile browsers drop a typed comma, and the browser's own step/min/max check blocked saving silently, since the invalid field was usually on a wizard step that was not shown. Any `step` stored in a template's config is ignored for number fields.

Min and max are optional (empty in the template editor means no limit), and new number fields start without them. When set, they are checked by the journal itself (`numberRangeError` in `src/components/journal/journal-wizard.tsx`): Next stays on the step and Save jumps back to it, with "Enter 100 or less." or "Enter 40 or more." under the field. Templates created before this keep the 1–100 limits they were saved with until they are cleared in the editor. Metric targets and logged metric values accept a comma too (see Metrics).

The values are stored in `journal_responses.value_number`. This repository's migrations do not define that column, so whether the hosted database keeps decimals is not visible here; check with `select data_type from information_schema.columns where table_name = 'journal_responses' and column_name = 'value_number'` (`numeric`, `real` or `double precision` keep them; `integer` would not).

### Step layout

Journals are filled in one question per step, at every width, inside `StepFlowShell` (`src/components/ui/step-flow-shell.tsx`), the same frame the Daily Planning wizard on `/plan` uses, so both read as the same kind of screen. `EntryForm` (`src/components/journal/entry-form.tsx`) composes it:

- Header: a close button (`Close reflection`; it opens the discard dialog when there are unsaved changes, otherwise leaves), the template icon in a tile, the template name, `Reflection · +{xp} XP · {date}` and `Step N of M` (a polite live region, `role="status"`, so a screen reader hears the step change), over a segmented progress bar. The edit page shows `Reflection · {date}` without the XP, because editing earns none.
- Display-only headings, dividers, and prompts are grouped with the next answerable field. Headings and dividers that lead a step are shown above its question (and above the "Today's question" line); prompts stay in the field column, and display-only fields after the last answer stay below it. Each step shows the answer field's label as the page heading; `FieldRenderer` is given `labelPlacement="external"` for that field so the label, required star and description are not repeated inside the card. The Daily Reflection's rotating question sits above the heading as a "Today's question" line. Under the card the field's description appears, followed by `Required.` when the field is required (`journalAnswerHint` in `src/components/journal/journal-wizard.tsx`, which adds a full stop to a description that does not already end in `.`, `!`, `?`, `…`, `:`, `)` or a quote); a required field without a description shows only `Required.`
- Required fields block forward navigation and show an inline error. Optional fields may be skipped.
- Footer: `Journal` (first step, same as close) or `Back`, and `Next` or, on the final step, `Save Reflection`. These are two separate buttons (`key`s in the footer in `src/components/journal/entry-form.tsx`), never one whose `type` flips. Closing, `Journal` on the first step and discarding a draft all navigate with `router.push` to `returnTo` or `/journal` rather than `router.back()`, because a reflection opened straight from a push notification has no history to go back to. Moving to another step (Next, Back, or Save jumping back to a step with a problem) scrolls the page to the top, as the planner does. When the footer buttons were one, tapping Next on the second-to-last step re-rendered it as a submit button before the browser ran the tap's default action, so the entry was saved without the last step ever being shown.
- The Metrics block (final step only), an error message and the bonus-XP note sit below the steps, in the same column and at every width (the note is no longer desktop-only). The area only takes space when one of them is shown, so other steps end directly under their field.
- The saved screen sits in the same shell without a progress bar; its close button goes to `returnTo` or `/journal`. What it shows is described under [Completion page](#completion-page).

The earlier desktop header card (with its required-field meter) and the desktop Cancel button were removed, and the edit page (`src/app/(app)/journal/[entryId]/edit/page.tsx`) no longer has its own "← Back" and date header; the shell's header carries the name and the entry's date. `JournalStepProgress` (`src/components/journal/journal-wizard.tsx`) remains for the landing-page reflection dialog.

All field components remain mounted and inactive steps are hidden with CSS. This preserves random prompt selection and local child state while moving between steps.

### Completion page

After saving, `EntryForm` shows `JournalComplete` (`src/components/journal/journal-complete.tsx`) in the step shell. It uses the same glow, particle burst and ring as the level-up and streak celebrations (`CelebrationGlow`, `CelebrationParticles`, `CelebrationRing` from `src/components/ui/celebration-overlay.tsx`): the template's icon springs into a ring that pulses (twice outside white mode, once in white mode), then the eyebrow, title and text fade up, the XP pill counts up from 0 (`CountUp`, `src/components/ui/count-up.tsx`), and the buttons fade in last.

| Case | Eyebrow | Title | Extra |
| --- | --- | --- | --- |
| New entry (a new Evening Review shows the [Evening recap](#evening-recap) instead) | Reflection saved | {template} complete | `+N XP`; "Back to Journal" and `returnTo` or "Dashboard"; after an Evening Review, the next action first (see below) |
| First entry (onboarding) | Reflection saved | Your first reflection is saved | `+N XP`; the three cards (Tasks & habits, Come back tomorrow, Gear for your avatar) and "See your dashboard" (`/dashboard?welcome=1`) |
| Edit | Changes saved | {template} updated | no XP, no glow, burst or pulse |

The XP pill is left out when the save earned no XP. In white mode and under reduced motion there is no glow and no burst; under reduced motion the ring does not pulse, the XP shows its final value at once and the text appears with a plain fade. The buttons fade in last but can be clicked from the start. A save that earned no XP is announced as "Reflection saved.", an edit as "Changes saved.".

Screen readers: the `role="status"` region starts empty and receives "Reflection saved. +N XP" about 100 ms after the page starts playing (screen readers generally skip text that is already present when a live region is inserted), so it is announced once. Because the Save button that had focus is gone, focus then moves to the title.

A streak, challenge-day or level-up celebration raised by the same save opens on top of the page. While any of them is pending in the user store the page stays invisible and hidden from screen readers; when the last one closes it plays once, and it stays shown from then on.

The start after the celebrations, the focus and the announcement are shared with the evening recap in `src/components/journal/completion-entrance.ts`.

After a new Evening Review (the template set as `ritual_settings.evening_review`), and only while the Daily Plan ritual is on, the page (the recap, or this page when the recap could not be read) leads with a primary button to `/plan?day=tomorrow`: "Plan tomorrow", or "Open tomorrow's plan" when tomorrow already has a plan (`isPlanDateStarted`; a failed read shows "Plan tomorrow"). `src/app/(app)/journal/new/[templateId]/page.tsx` passes it as `nextAction` through `EntryForm` to `JournalComplete`. It is not shown after an edit or on the first entry, and it does not change where closing goes. "Back to Journal" and the `returnTo` or "Dashboard" button stay below it as outline buttons. See [Planning tomorrow](./planning-tasks-habits.md#planning-tomorrow-and-the-morning-check-in).

### Evening recap

A new Evening Review ends on `EveningRecapPage` (`src/components/journal/EveningRecapPage.tsx`) instead of `JournalComplete`: the hiker waves by a campfire (`src/components/scene/CampfireScene.tsx`) and the day is told back in a few lines. It is a whole screen on phones and a card from `sm`. An edit, onboarding's first entry and every other journal keep the plain completion page.

The lines come from fixed rules in `src/lib/evening-recap.ts`. There is no AI, nothing leaves the app and the recap is not stored; it is shown once after the save.

- **Headline.** The first that applies: the main focus is finished, habits checked off, tasks finished, and otherwise "You took a moment to look back." A single habit or task is named in the headline up to 28 characters.
- **Line below.** The first that applies: the main focus is still open and will be suggested tomorrow; the longest habit run of at least 3 days; the streak from 2 days; and, only when nothing is listed, "Your review is saved in your journal." Habit runs are read 60 days back, so a longer one reads "60+ days".
- **List.** Main focus, habits, tasks (each one line, several are counted), then at most one open priority as "Suggested for tomorrow".
- **"Your words for tomorrow".** The answer of the field with `config.tomorrowFocus`; left out without an answer or such a field.
- **Buttons.** The next action ("Plan tomorrow" or "Open tomorrow's plan") and "Dashboard", or only the latter (or `returnTo`) while the Daily Plan ritual is off.

What the rules leave out on purpose: no rate or score, no open habits, and the same scene after every day. An open priority is only mentioned when `/plan?day=tomorrow` will suggest it (`fetchOpenPriorities` in `src/lib/carry-over.ts`, and only while tomorrow has no plan). A main focus typed as free text has no done state, so the recap does not mention it.

"Today" is the entry's day in the profile's time zone, and tasks count by `completed_at` within it. A review written after midnight therefore recaps the new day, which is usually still empty.

`EntryForm` reads the day after everything the review itself checked off is stored and before the streak and level-up celebrations open. A read that fails or takes longer than 3 seconds shows the plain completion page; the entry is saved either way.

## Draft recovery

Drafts use `sessionStorage` and are scoped by:

- User ID.
- Template ID for a new entry, or entry ID for editing.

Only fields belonging to the current template are restored. Malformed drafts are rejected. A saved entry or explicit discard clears the draft. Closing a dirty entry presents Continue and Discard choices.

Drafts intentionally:

- Stay within the current browser tab session.
- Do not sync to another device.
- Cause no Supabase write before final submission.

## Entry submission

The existing final submission pipeline performs the following work as applicable:

1. Create or update the journal entry.
2. Replace stored field responses when editing.
3. Store the current response set.
4. Synchronize structured learning fields to the learning library.
5. Apply habit field check-ins for the day of the entry.
6. Create the tasks that were added in task fields.
7. Upsert day-plan data emitted by planner fields.
8. Record entry XP and update profile progression.
9. Update streak, streak-freeze, milestone, and streak-history state.

Steps 8 and 9 run only for a new entry. Every entry is complete from its first save (drafts live in local storage), so saving an edit (`existingEntryId`) stores the changed responses and their side effects (steps 1 to 7) and keeps the entry's `xp_earned`, the profile XP and the streak as they were. The success screen then says "Changes saved" and shows no XP. Before this, an edit recorded the entry XP a second time and set `last_journal_date` to today, so editing an older entry kept a streak alive without a new entry.

Steps 5 to 7 write only what the edit changed, because habits, tasks and plans can have moved on since the entry was written:

- **Habits** are logged for the entry's date, not for the day of the edit, and only when the selection changed. Unchecking a habit, also the last one, sets the log this entry made to not completed. All habit fields of a template are logged together in one call of `logHabits` (`src/lib/habits.ts`), which unchecks what the entry logged and no longer lists.
- **Tasks** are created once. A draft whose `tempId` was already stored with the entry is skipped, and so is one that an earlier, failed attempt to save the form created. Removing a task from the entry does not delete it from Tasks.
- **Day plan** is stored only when the field differs from the saved answer, so an edit does not replace a plan that was changed in the planner in the meantime.

Before this, every edit created the entry's tasks again, logged its habits for today and put its old day plan back.

Morning and evening completion can award an additional daily bonus. Streak milestones award larger bonuses at configured thresholds, once on the day the milestone is reached; a further entry that day earns no second bonus (see [Gamification](./gamification.md#streaks)). A save that grows the streak also raises the streak celebration (see [Gamification](./gamification.md#streak-celebration)).

Every date key the pipeline writes — `entry_date`, the same-day bonus lookup, `last_journal_date` — is resolved once from the profile timezone at the start of the submission, so a submission that straddles midnight cannot file its side effects under two different days. The streak decision itself is not in the pipeline: `resolveStreak` in `src/lib/streak.ts` is a pure function over date keys, unit-tested, and the pipeline only applies its result. It previously compared a wall-clock "yesterday" against a UTC-formatted date, which drifted apart at daylight-saving transitions and reset live streaks.

This pipeline is sequential rather than a single database transaction. A partial network/database failure can therefore leave some side effects completed; see [Known constraints](../reference/known-limitations.md).

## XP rules

Template fields can define conditional XP rules using operators such as:

- Equals / not equals.
- Greater than / less than.
- Contains.
- Is checked / is not checked.

Rules should be deterministic from the saved field value. They must not trust hidden client-only state.

## Insights and learnings

Responses can be marked as:

- Learning.
- Problem.
- Idea.
- Decision.
- Win.

The insight type vocabulary is defined once, in `INSIGHT_TYPES` (`src/lib/insights.ts`), and consumed by both the marker dialog and the insights list. The one exception is `src/components/journal/journal-wizard.tsx`, which validates a restored sessionStorage draft against its own hardcoded copy of the valid values — not type-checked against `InsightType`, so a new type added there without updating that Set fails validation silently and the whole draft is discarded on restore.

Marked responses appear in `/journal/insights`. Users can add up to five normalized tags and favorite important items.

A `text`, `textarea` or `markdown` field can carry a default type in `config.defaultInsightType` (helpers `fieldDefaultInsightType` and `withDefaultInsightType` in `src/lib/insights.ts`). A new entry starts each such answer with that type, so the marker chip shows it as soon as there is text; the person can change it, add topics or remove it before saving. An edited entry keeps its stored marks. Clearing an answer resets its mark to the field's default, so typing again shows the default (`updateTextValue` in `src/components/journal/field-renderer.tsx`). At save, a text-like answer that is empty after trimming is stored without an insight, whatever its type was (the response mapping in `src/components/journal/entry-form.tsx`). The dashboard quick reflection (`src/lib/reflection-entry.ts`) has no marker and applies no default.

For admins who connected Notion, answers marked as a win, idea or learning are also sent to a Notion database after each save; see [Notion export](./notion-export.md).

For admins who connected Google Calendar, saving an entry with a filled Day planner field also updates the calendar; see [Google Calendar sync](./google-calendar-sync.md).

The structured learning library provides a longer-lived view of captured lessons. Legacy `learning` fields synchronize into this library so older templates remain useful.

## Metrics

A metric is a number the user tracks over time: a name, an optional unit (at most 12 characters), an optional target (`at least` or `at most` a number) and an optional link to one journal template. It is a record of its own (`metrics`), not a template field, so it can be created and logged without any template. Values live in `metric_values`: one value per metric and per day, and the latest write for a day replaces the earlier one. Tables, constraints and RLS are in `docs/backend/data-model.md` and `docs/backend/auth-security.md`; the data layer is `src/lib/metrics.ts`; the UI building blocks are in `src/components/metrics/`. Design: `docs/superpowers/specs/2026-11-01-standalone-metrics-design.md`.

### Creating a metric

- The + menu's `Metric` entry goes to `/journal/metrics?new=1`, which opens `MetricCreateDialog` on mount. The page keys `MetricCreateLauncher` (`src/components/metrics/MetricCreateLauncher.tsx`) on that param, like `src/app/(app)/habits/page.tsx`, so the + menu reopens the dialog from this page too, and `?new=1` is removed from the address (`history.replaceState`) when the dialog closes.
- The launcher is also the `+ New` button in the header of `/journal/metrics` once there is a metric, and `MetricEmptyState` (`variant="empty"`, `Create your first metric`) in place of the list while there is none. On the dashboard, "Track a number" opens the same dialog while the user has no metrics (see [When you're ready](./core-app.md#when-youre-ready)).
- `MetricCreateDialog` asks for a name (1-60 characters) and an optional unit (at most 12), then goes to `/journal/metrics/{id}?created=1`, where `MetricCreatedHint` (`Almost there.` with `Set a target`, `Ask in journal` and `Later`) is shown. The first two open the settings on the target or the journal link; `Later` hides the hint and replaces the URL without `created` (keeping `from=home`).

### Logging a value

- Dashboard: the round `+` on a scorecard row (`src/components/dashboard/ScorecardSection.tsx`) opens `MetricLogDialog`. It opens on the latest value, steps it with `MetricStepper` (the step size comes from `stepFor` in `src/lib/metrics.ts`, derived from the latest value; a comma decimal such as `81,2` is accepted) and saves with `logMetricValue` for the `today` the server computed from the profile time zone. A failed write shows an error and keeps the dialog open, and an `Open {name} ›` link goes to `/journal/metrics/{id}?from=home`.
- Metric page: `MetricLogBox` (`src/components/metrics/MetricLogBox.tsx`) logs today's value in place with the same stepper. The heading is `Log today`, or `Update today` when the latest value is from today. Both use the `useLogMetricValue` hook (`src/components/metrics/use-log-metric-value.ts`), which holds the single-write guard, the error message and the router refresh.
- Journal entry: see "Journal link" below.
- One value per day, latest wins: a second value for the same day replaces the first (upsert on `(metric_id, value_date)`). Both log places (the dialog and the log box on the metric page, which share `alreadyLoggedText` in `src/lib/metrics.ts`) say so before saving: `You already logged 81.6 kg today. Saving replaces it.` when today already has a value, and `Last: 81.6 kg · Oct 30` otherwise. There is no date picker: a value is logged for today, or, from a journal entry, for the entry's day.

### Editing and deleting past values

A history row opens `MetricValueDialog` (`src/components/metrics/MetricValueDialog.tsx`) for that day. The dialog is titled with the day (`Oct 29`) and has no date field, so a value cannot be moved to another day and a missing day cannot be added. Saving writes only the number (`updateMetricValue`; a comma decimal such as `82,0` is accepted), so a value that came from a journal entry keeps its source (the template name) and its link to the entry. `Delete value` first asks `Delete this value?` inside the dialog, with `Cancel` and `Delete`, and only then calls `deleteMetricValue`. Deleting never touches the journal entry the value came from, but saving that entry again writes its value back. Both writes disable the buttons while pending, refresh the page on success, and show an error with the dialog kept open on failure.

### The metric page

`/journal/metrics/[metricId]` (`src/app/(app)/journal/metrics/[metricId]/page.tsx`, with a `loading.tsx`) is a server component. It redirects to `/login` without a user, returns 404 for an id that is not a UUID or not the user's metric, computes `today` from the profile time zone and reads the values of the last 180 days (`fetchMetricValues` with a `sinceDate`, so the 1000-row response cap is not reached) plus the newest value overall (`fetchLatestValues`), which may be older than that window and is what the log box starts from. It composes:

- `MetricPageHeader` (`src/components/metrics/MetricPageHeader.tsx`): the back link (`‹ Home` to `/dashboard` when the page is opened with `?from=home`, otherwise `‹ Metrics` to `/journal/metrics`), the name, and the target as `at least 8000` / `at most 80 kg` or `No target`. Below them it shows the newest value overall (the page's `latest`, which can be older than the 180-day window) large with its unit and its day (`81.6 kg`, `Oct 29`), or `No value yet`, and a pill `On target` / `Off target` judged with `metTarget` (equality is on target); there is no pill without a target or without a value. When the linked template is archived the header shows `Asked in {template} (archived)` with a `Change template` button that opens the settings with the focus on the journal section. A gear button (`Metric settings`) opens `MetricSettingsDialog`; with `?created=1` the header also shows `MetricCreatedHint`.
- `MetricLogBox` (above).
- `MetricChart` (`src/components/journal/MetricChart.tsx`): a line chart with a `30d` / `90d` / `180d` range selector (30 by default; it keeps points with `date >= addDays(today, -range)`) and a dashed line at the target when there is one. The page gives it the 180-day window only, so the value in the card header is the newest one inside that window, and the chart reads `Nothing logged in the last {range} days.` when the range holds no point. The range buttons are 44 px high (`min-h-11`), the mobile touch target.
- `MetricHistoryList` (`src/components/metrics/MetricHistoryList.tsx`): the same 180-day values, newest first, each row a button showing the date, the value with its unit and its source (`Entered` for a value typed in, otherwise the template name), or `Nothing logged yet.` The `Oct 29` day label comes from `formatMetricDay` in `src/lib/metrics.ts`, shared by the history, the chart and `MetricLogDialog`.

The list at `/journal/metrics` (`src/app/(app)/journal/metrics/page.tsx`) is a server component too. It reads the metrics (`fetchMetrics`), each one's newest value (`fetchLatestValues`) and second-newest value (`fetchPreviousValues`, one `range(1, 1)` query per metric so the 1000-row cap never applies) and renders `MetricList` (`src/components/metrics/MetricList.tsx`). Each row links to the metric page and shows the name, `📓 {template name}` when linked to a template, and the latest value with its unit and day (`81.6 kg`, `Oct 29`) or `No value yet`. A trend arrow follows the value when there is a previous one (`↗` higher, `↘` lower, `→` equal); the arrow is hidden from assistive technology and a screen-reader-only `up` / `down` / `unchanged` stands in for it. It does not judge direction, since a target is per metric.

### Settings and the archived-template hint

`MetricSettingsDialog` (`src/components/metrics/MetricSettingsDialog.tsx`) edits the name, the unit (blank saves `null`), the target and the journal link with one `Save` (`updateMetric`, which always receives the name, unit, target fields and `templateId`; a refresh and close follow on success, an error keeps the dialog open). The `Name` field is prefilled and checked with `validateMetricInput` (trimmed, 1 to 60 characters); `Save` stays disabled while it is invalid and the message shows under the field.

- The `Target` switch reveals an `At least` / `At most` choice and a value (a comma decimal such as `79,5` is accepted); switching it off saves both target fields as `null`.
- `Also ask in my journal` reveals a `Journal template` select; switching it off saves `templateId: null` and `sourceFieldId: null`. Changing to another template saves the new `templateId` together with a re-pointed `sourceFieldId`: the first `number` field of the new template (in field order) whose trimmed label equals the metric's trimmed name, ignoring case, or `null` when there is none. A save that keeps the same template does not send `sourceFieldId`. Save stays disabled until a target number and a template are chosen where those switches are on. With no template to offer the switch is disabled and says `Create a journal template first to ask for this number there.`
- The template list is built by the metric page: the user's active templates plus active system templates (ordered by name), plus the metric's linked template when that one is archived or otherwise missing. Each entry carries its `number` fields `{ id, label }`, read for all those templates in one `template_fields` query on the server (ordered by `sort_order`) for the re-pointing above. If the template read or the field read fails, the page throws and the error boundary shows, instead of the settings offering `Create a journal template first…` to a user who has templates. For an archived link the dialog shows `Asked in {template} (archived)` with a `Change template` button that focuses the select. Duplicating or archiving a template does not move the link to the copy; the user picks the new template here.
- `Delete metric` asks `Delete {name} and all its values?` inside the dialog with `Cancel` and `Delete`; only `Delete` calls `deleteMetric`, then goes to `/journal/metrics`.
- `focus` (`target` or `journal`) puts the focus on that section's switch when the dialog opens (used by the hint's buttons).

### Journal link: a block in the entry form

A metric with a `template_id` is asked for in that template's entries (`src/components/journal/entry-form.tsx`, `src/components/journal/JournalMetricsBlock.tsx`). The link lives on the metric, so no field is added to the template and templates with history or system templates work unchanged. Both entry pages (`src/app/(app)/journal/new/[templateId]/page.tsx` and `src/app/(app)/journal/[entryId]/edit/page.tsx`) load the metrics the template feeds with `fetchJournalMetrics` (`src/lib/metrics.ts`: `fetchLinkedMetrics` plus one `fetchValuesForDate` query for the entry's day) and pass them to `EntryForm` as `linkedMetrics`. A failed read is logged and the form opens without them, so journaling never depends on metrics.

- Block: `JournalMetricsBlock` shows one text input per linked metric (a comma decimal such as `81,6` is accepted) below the template's own fields. It is part of the final step of the wizard (`JournalStepPanel` active on the last step, on phone and desktop alike), not a step of its own. Each input starts with the entry day's value, and when that day already has one the block says `Already logged for this day (81.6 kg). Changing it replaces it.` Typing in the block counts as an unsaved change for the discard prompt, and the inputs are kept in the sessionStorage draft next to the answers (`metricInputs`; drafts saved without them still restore).
- Entry date: values go to the entry's day, not to today. `/journal/{entryId}` passes `entryDate={entry.entry_date}`, so an entry edited later keeps filing its numbers on its own day; a new entry uses `today`, `dateInTimezone(new Date(), timezone)` resolved at submit with the profile time zone (a value typed at 23:30 in Berlin goes to that Berlin day). An entry opened for a day other than today shows `Saved for Oct 20` in the block. After a failed save, a retry keeps filing metrics under the day the entry was first saved on, even past midnight.
- Submit: after the responses and learnings are saved, `entryMetricWrites` (`src/lib/metrics.ts`) turns the inputs and field numbers into writes, and `logMetricValue` upserts each on `(metric_id, value_date)` with `source_entry_id` set to the entry, so the metric's history names the template. The values are not stored in `journal_responses`.
- Only changed inputs are written: an input that still holds its prefilled number (`81.6` and `81,6` are the same number) is not written back, so a value logged elsewhere keeps its source and is not overwritten with a stale prefill. An empty or unparsable input writes nothing and leaves the day's value as it was.
- Failure: if a metric write fails the entry and its responses stay saved, XP is not yet awarded, and the form shows `Your reflection is saved, but a metric value could not be saved. Please try again.` with the typed values kept. Saving again updates that same entry (`EntryForm` remembers its id) instead of creating a second one, repeats the metric writes and then awards the XP.

### Legacy source-field link and the template builder

Metrics created from the old `config.track_as_metric` flag on `number` fields (see `docs/backend/data-model.md` for the migration) may carry `metrics.source_field_id`, the template field that used to be the metric. New metrics never get one. The template builder no longer offers the flag and new `number` fields start with an empty config (`src/lib/field-registry.ts`); the old keys stay in `template_fields.config` but no code reads them.

- In the entry form, a metric whose `source_field_id` is one of the template's own fields gets no input in the block (it would ask for the same number twice). On submit that field's `value_number` is written as the metric's value instead. For a new entry that happens every time; when an existing entry is edited, only when the number differs from the response loaded with the entry (`existingResponses`), so a value corrected on the metric page is not overwritten by saving the entry again. A metric whose `source_field_id` points at a field that is not in this template is treated as a normal block metric.
- The template builder (`src/components/template-builder/template-builder.tsx`) keeps these links intact when a template is saved. Saving an existing template without responses deletes its `template_fields` and inserts them again with new ids, which would null `metrics.source_field_id` (`on delete set null`). So before the delete the builder reads the template's metric links (`fetchTemplateMetricLinks`: metrics with `template_id` of the template or a `source_field_id` among its fields) together with the old fields' `{id, label}` (read ordered by `sort_order`, as are the inserted fields, so duplicate labels pair in field order). After inserting the fields again it pairs old and new fields with `matchFieldsByLabel` and calls `updateMetric(..., { sourceFieldId })` for each fed metric: the new id of the field with the same label, or `null` when no field with that label is left (the metric then asks for its value in the entry's Metrics block, because `template_id` stays). Metrics linked only through `template_id` are not touched.
- Failures: if the pre-delete read of the fields, the count of responses that reference them, or the links fails, nothing is written and the usual `Failed to save template` error shows (an unreadable count is never taken as zero). If a re-point fails, the other metrics are still re-pointed, the lost link stays lost (a later save only restores links that exist at that moment), the builder drops it from its `Feeds metric` notes and stays on the page with `The template was saved, but these metrics lost their field link: {names}. They still appear in the entry's Metrics block.` Templates that have responses are refused before anything is written, as before.

### "Also asks for" and "Feeds metric"

When editing an existing template the builder shows `Also asks for: Weight, Sleep` below the field list: the metrics with `template_id` of the template, each name a link to `/journal/metrics/{id}`, hidden when there are none. New links are made from a metric's settings, not here. The field editor (`src/components/template-builder/field-config-editor.tsx`, prop `feedsMetricByFieldId`) shows `Feeds metric: {name}` for a field that is some metric's `source_field_id`, with the hint `Renaming this field unlinks it from the metric.` (a renamed field no longer matches by label on the next save).

### Chat context

The assistant chat lists the user's metrics with their recent values from `metric_values`, so numbers entered directly are visible alongside those written by journal entries. The exact context is described in `docs/backend/api.md`. `fetchAssistantMetrics` (`src/lib/metrics.ts`) loads it; a failed read gives the assistant no metrics instead of failing the chat request.

### When the metric reads fail

The dashboard loads the scorecard and the single-metric chart through `loadDashboardMetrics` (`src/lib/metrics.ts`). A failed read is logged and leaves both sections empty, like the goals section, so the rest of the dashboard still renders. This also covers a deployment whose database does not have the metrics tables yet (PostgREST answers `PGRST205`). `/journal/metrics` and `/journal/metrics/[metricId]` have no such fallback and show the error page in that case, since the metrics are all they show.

### Scope

Slider and rating fields are intentionally not metrics: their bounded scales don't need the free-range charting that `number` values get. Daily sums and logging for past dates are not supported (`docs/reference/known-limitations.md`). The dashboard scorecard and the single-metric chart section are described in `docs/features/core-app.md`.

## Diary

One diary entry a day, with a title and Markdown, read back on its own page.

**Template.** The system template "Diary" (`DIARY_TEMPLATE_ID` and its field ids in `src/lib/diary.ts`, seeded by `supabase/migrations/20261119150000_diary.sql`): "Title" (short text, optional, "Give the day a name") and "What happened today?" (`markdown`, required, up to 20,000 characters). Entry type `diary`, 15 XP, sort order 103. It is an ordinary journal entry, so it earns XP, counts for the streak and appears in the archive.

**One a day.** `journal_entries.is_diary` marks diary entries; the trigger `journal_entries_mark_diary` sets it for the Diary template, and the unique index `journal_entries_one_diary_per_day` allows one per user and day. Opening the Diary (`/journal/new/<diary>`) when today already has an entry redirects to that entry's edit page, so writing again continues it. If two tabs save at once, the second gets "There is already a diary entry for today. Open it from your diary to keep writing." The column is not tied to the template, so a later step can mark another entry (a Free Write) as the day's diary.

**Markdown field.** `MarkdownField` (`src/components/journal/markdown-field.tsx`): a toolbar (Bold, Italic, Heading, List, Link, Image from a link) that inserts Markdown around the selection (`applyMarkdownAction` in `src/lib/markdown-text.ts`, selecting the `https://` to type over for links and images), Write / Preview tabs, and a line on what works. The template builder offers it under Text, with placeholder and max length.

**Rendering.** `MarkdownView` (`src/components/ui/markdown-view.tsx`, `react-markdown` with GFM): headings, lists, quotes, code, tables, links and images. Raw HTML is never rendered (`skipHtml`). Images show only from `https` links, lazily and with `referrerPolicy="no-referrer"`; any other image shows "Image not shown: … (only https links)". Links open in a new tab and only for http, https and mailto. Images are plain `img` elements, so any host works; the host sees the reader's IP address when an image loads.

**Pages.**

- `/journal/diary` (`src/app/(app)/journal/diary/page.tsx`): "Diary", "One page for every day.", and "Write today" or "Continue today" (to the Diary template). `DiaryMonthCard` shows a month Monday first: written days filled and linking to their entry, today ringed, later days faded, "N of M days written" (days up to today), and previous/next month (`?month=YYYY-MM`, not past the current month). Under it the entries, newest first, grouped by month (`DiaryEntryCard`: weekday and day, the title or "Untitled", two lines of the text without Markdown (`markdownExcerpt`), and the first https image as a thumbnail (`firstMarkdownImage`)). Without entries: "No diary entries yet".
- `/journal/diary/[entryId]`: the entry's date, title and `MarkdownView`, the previous and next diary day, and "Edit entry" (the journal's edit page, `/journal/[entryId]/edit`, which leads back with "Open your diary").
- The journal home has a "Diary" link next to Insights, Templates and Metrics.

Diary entries are read with `fetchDiaryEntries` (title and body from `journal_responses`). Entries are always for today: past days cannot be written, only edited.

## Archive, reading and editing

- `/journal/entries` provides the full chronological archive. Each row shows the title, one line of the first written answer and the date. `entryExcerpt` (`src/lib/entry-excerpt.ts`) takes the first filled text, markdown (without its markup) or learning answer in the order of the questions. It passes over a mood or a choice, because "good" does not tell one entry from another; an entry with no written answer has no such line.
- `/journal/[entryId]` shows a saved entry as text (see [Reading an entry](#reading-an-entry)). Every link to an entry leads here.
- `/journal/[entryId]/edit` loads the entry and its responses into the form. "Cancel" on the first step and "Read entry" after saving lead back to the entry; a diary entry leads back to the diary. Saving there earns no XP and does not count towards the streak (see [Entry submission](#entry-submission)).
- Entries are always filtered to the authenticated owner through both application queries and RLS.

### Reading an entry

`EntryReadingPage` (`src/components/journal/EntryReadingPage.tsx`) shows the date, the template's icon and name, and below them each question in small type with its answer as text. It has no inputs; "Edit" opens the form. The bottom navigation stays, unlike on the form (`isImmersiveRoute` in `src/components/layout/app-shell.tsx`).

`fetchSavedEntry` (`src/lib/journal-entry.ts`) loads the entry for both pages. When the questions or answers cannot be read, the error page shows: an empty form could be saved over the entry. `readingItems` turns the entry into what is shown:

- Unanswered questions are left out, and so are headings with nothing answered below them and the heading that only repeats the template's name.
- A library prompt (`prompt_text`) or the Daily Reflection's question of that day stands over the first written answer instead of the field's label.
- `answerContent` covers every field type: a slider reads "7 of 10", a rating shows stars, a checklist shows which items were done, tasks show their due date, a day plan its times, and a habit field the names of the habits checked (a habit deleted since is left out).
- A marked answer shows its insight type and topics.
- "Metrics" lists the values of the template's linked metrics for the entry's day, except those fed by one of its own fields.

At the end are the entries written before and after this one (`fetchNeighbourEntries`, by day, then by time), labelled with their date, or with their name when they are from the same day. Diary days are not among them; they have a previous and next day of their own.

## Important integration points

When modifying journal behavior, re-test:

- Dashboard template and completion state.
- Today Plan journal anchors.
- Task, habit, learning, and day-plan side effects.
- XP/streak updates.
- Draft keys and final single submission.
- The step layout at phone width and at desktop width.

