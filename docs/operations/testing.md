# Testing and quality checks

## Test stack

- Vitest 4.
- jsdom.
- React Testing Library.
- `@testing-library/user-event`.
- TypeScript strict mode.
- Next.js Core Web Vitals ESLint configuration.

Vitest configuration lives in `vitest.config.ts` and maps `@` to `src`.

## Standard verification

Run from the repository root:

```bash
npm run test
npx tsc --noEmit
npm run lint
git diff --check
npm run build
```

Recommended order:

1. Targeted tests while developing.
2. Full unit/component suite.
3. TypeScript.
4. ESLint.
5. Whitespace/diff validation.
6. Production build.

The build is the final framework-level integration check, not a substitute for tests.

## Targeted Vitest usage

For the Trail landing page run `npx vitest run src/components/marketing/StepTrail.test.tsx src/lib/landing-tracker.test.ts src/app/api/waitlist/route.test.ts src/components/dashboard/DashboardGreeting.test.tsx src/app/page.test.tsx`. This covers both launch states, equipping with and without reduced motion, a fresh sample day after reload, independent scene controls, the six-step Evening Review, its three required fields, the separate daily answer, the feature previews, the mocked waitlist request and source attribution for navigation, hero and closing actions.

For a manual check, verify that `/landing2?utm_source=preview` redirects to `/?utm_source=preview`. Open `/` on mobile and desktop with a dark app preference. Check that the trail connects all three previews on scroll and stays clear of the text on small screens. Start the Evening Review in the hero, mark an answer and close it. Under Write, choose Try a reflection and resume the same draft. Reopen the saved review from the hero and the journal feature. Check that the summary awards 25 XP once and the marked answer appears in Metrics & learnings. Check that the trail stays light, the walk changes the scene, and the pack travels from the reward row to the hiker when equipped. With reduced motion, the pack should appear immediately and the sections should stay still. The final hiker and landscape should move together and stop when paused or when reduced motion is enabled. Use a test environment for real signups.

Run one file:

```bash
npx vitest run src/lib/today-plan.test.ts
```

Run matching files:

```bash
npx vitest run src/components/admin/workouts
```

Run one test name:

```bash
npx vitest run -t "flushes dirty sets"
```

## Current automated coverage

Focus Timer checks cover the required selection of one to three existing tasks, duplicate submission, full-screen setup, saved task titles on resume, the closing controls at zero, return to setup, and retry behavior. `scripts/verify-focus-timer.mjs` runs isolated PostgreSQL checks for ownership, commitment order, server time, closing expired blocks, the XP cap, duplicate rewards, cancellation, transactional rollback, and anonymous denial. Its XP event source ID uses the same text type as the hosted database. Run with a separately installed PGlite module URL in `LIFEQUEST_PGLITE_MODULE`. The script reads no environment files and never connects to Supabase.

The repository currently contains 32 test files.

### Auth

- Timezone option list always includes the active/stored zone, including one absent from the runtime-supported set (`src/lib/timezones.test.ts`).
- Auth callback redirect-target validation rejects protocol-relative and backslash-normalized open-redirect payloads (`src/lib/auth-redirect.test.ts`).
- `/auth/confirm` verifies the token hash without a browser cookie, lands on onboarding or the dashboard, always ends a recovery link on `/reset-password`, follows only a safe `next`, creates a missing profile, explains an expired link, rejects a missing token or unknown type without calling Supabase, and uses the forwarded host in production (`src/app/auth/confirm/route.test.ts`). `/auth/callback` sends `error_code=otp_expired` to the expired-link message (`src/app/auth/callback/route.test.ts`).
- The auth email templates in `supabase/templates/` link only to `/auth/confirm` with their own type, repeat the link as text, use only known variables and load nothing external (`src/lib/auth-email-templates.test.ts`). By hand: paste them into Supabase and open each email in a mail app on phone and desktop.
- Supabase auth errors in our own words, never the raw message: wrong password, unconfirmed email, neutral wording for an existing address, rate limits, weak and breached passwords, same password, expired reset session, network failure (`src/lib/auth-errors.test.ts`). The login form shows them, offers "Resend confirmation email" for an unconfirmed address, opens the reset form for an expired reset link and explains an expired confirmation link (`src/components/auth/login-form.test.tsx`).

### Planning, tasks, and habits

- Prompt library: thirty unique prompts per topic within the stored length and lookup by id (`src/lib/prompts/library.test.ts`), the cards one after the other and the full list (`PromptTopicView.test.tsx`), the dialog from topic to prompt (`PromptPicker.test.tsx`), a question saved with its entry, a draft per question and a prompt added to a free-write entry (`entry-form.test.tsx`), and the public pages showing ten prompts of a topic and none of the others (`src/app/prompts/prompt-pages.test.tsx`).
- Day-plan normalization.
- Today Plan calculations and UI, including the plan editor (save state, save failure keeps edits, block problems in words) and which mode `/plan` opens in (`TodayPlanner.test.tsx`, `TodayPlanScreen.test.tsx`). The priorities step is covered there too: choosing, changing and removing through the picker dialog, a required main focus, one task per role, creating a task without a due date and linking it into the saved blocks, a failed create keeping the dialog open, focus back on the row, and restored drafts. The picker's inline list is in `TaskCombobox.test.tsx`, due labels in `today-plan.test.ts` (`describeTaskDue`). The timeline step is covered in `TodayPlanner.test.tsx`: five steps without the anchors step and the way back without losing or duplicating anything, a changed priority following its block, habits always given a time block (one anchor and one block however often confirmed, no “Keep flexible” left), done habits hidden until "Show completed", a general block saved as a plain block linked to nothing, reflection templates told apart, the timeline covering the whole day with no day hours, day-end reminder or time summary, five steps with Save on the timeline, the gratitude step (one line required, spaces not counted, filled lines saved trimmed), a saved plan counted for the streak after it is stored and kept when that fails, the streak celebration and top-bar streak after a plan that grew the streak (none on a day that already counted), folded free time, the block editor (nothing before Apply, the later blocks it would move, keeping them in place), one save per double tap, a failed final save keeping the plan and draft, and drafts restored on their step, including old six-step drafts and drafts left on the removed review step. Step resolution is in `planner-steps.test.ts`; segments, `firstFreeStart`, `describeRipple`, anchor helpers and priority-block sync in `today-plan.test.ts`.
- Dashboard plan status: a block that is over is never reported as done while its linked task is open (`src/lib/dashboard-plan.test.ts`, `TodayPlanSection.test.tsx`). The next-up card's states are covered in `src/lib/dashboard-plan.test.ts` (tasks due without a plan, planned-task progress, habits before reflections, an unwritten reflection, a finished journal, the evening review once no block is running or ahead, with or without a plan, `durationFigure`) and `src/components/dashboard/NextUpCard.test.tsx` (time-first layout for a running task and an upcoming reflection, the habit ring and chips, tasks due, a planned task left open, reflection open and done, the evening review with what is still open).
- Ritual greetings: the morning briefing's and the evening review's hiker facing the viewer in the greet pose with both hands waving, in every item worn, each in its scene (`data-time` morning or evening) and saying the title inside the speech bubble, and no corner X (`src/components/dashboard/DailyPlanPrompt.test.tsx`, `src/components/dashboard/EveningReviewPrompt.test.tsx`).
- Dashboard greeting: the time-of-day opening and its boundaries (05:00, 12:00, 18:00), the Trail heading style, the fallback without a name or time, the hero scene growing one stage per `STAGE_STEP_MS` during the walk-in and never past today's, the finished scene at once under reduced motion, the pause button stopping the walk and being remembered on the next visit, the walking avatar in the gear worn and the walk-in time, its spoken progress line, the greeting inside the speech bubble with the date outside it, the office during a Deep Work block (no walk-in, the working pose with tapping arms at a desk, cap and pack off, the "Deep work until" line), the jog during Exercise (jog pose, speed lines, pack off, twice the pace) and the bench during a Break (rest pose with a steaming cup, no walk-in, the landscape still) (`src/components/dashboard/DashboardGreeting.test.tsx`), which plan block picks the office, the jog or the bench, that every other category, a past block or no plan keeps the trail, and the bubble's "... until" line (`src/lib/hero-scene.test.ts`), the avatar: every catalog item drawn when worn and a hat in place of the hair, a shoe in each leg and a sleeve in each arm, walking and decorative only when asked, the working pose with two tapping arms and lowered eyes and no pose while walking, the wave pose with its one raised waving arm, the greet pose facing the viewer with two waving arms and two legs, every item drawn in it and the front-view cap and pack straps, no greet while walking, the jog's lean kept while walking, the rest pose's drop and cup only at rest, the starter outfit, an unknown id drawn as nothing, every item's thumbnail on a faint hiker, and the head with only the hat or the hair (`src/components/profile/AvatarFigure.test.tsx`), and the progress rule with its stage thresholds, the evening review counted only when switched on, and no more done than there is (`src/lib/day-progress.test.ts`).
- Task grouping, sorting, helpers, compact list, and editor: Today/Tomorrow/Choose date/No date, one submit per double tap, and the calendar layer sitting on the popover's positioned wrapper (`TaskEditorDialog.test.tsx`).
- Tasks page: groups per view, search across views, what was done today and when a tick finishes the day (`src/lib/task-manager.test.ts`); the row menu, priorities, a ticked row that stays until its tick has played, Undo, the closing scene only on the last tick and once a day, and its claim given back after a failed save (`src/components/tasks/TaskManager.test.tsx`, `src/lib/day-celebration.test.ts`); the sounds and their switch (`src/lib/check-sound.test.ts`). jsdom loads no CSS: check the layout of the tabs and the animation in a browser.
- Task bets: stake limits, payout, which tasks can be bet on and refusal reasons (`src/lib/task-bets.test.ts`); the Bet action only on eligible tasks and not in Work, the dialog's stake and balance, a refusal shown in words, results reported on load and right after completing, the due date locked while a bet runs (`src/components/tasks/TaskBets.test.tsx`); the SQL (placing and its refusals, win on completion, loss after the due day, on late completion and on delete, the daily limit, the due date lock, results reported once, privacy) in `scripts/verify-task-bets.mjs` (in-memory PGlite, set `LIFEQUEST_PGLITE_MODULE`).
- Habit mutations, analytics, and the page (`src/components/habits/HabitManager.test.tsx`): a row's days and streak and nothing after a longer pause (also `src/lib/habit-manager.test.ts`), a checked row that moves once its tick has played, the closing scene once a day, a past day that moves nothing, "Change order", archived habits, and the editor (details folded away on create). Dragging by mouse and by long press needs a browser.
- Onboarding: the welcome and name screens, the greeting by first name, required name and age range, the look shown on the avatar at once and saved with the gear kept, focus areas, one question per chosen area with the step count unchanged and answers kept when going back, and suggested habits, all skippable, the first-step list (daily plan and three journals) and its one-tap save (habits, focus areas, profile with `birth_year`, routes to the planner or a template), a failed save kept on screen without a second goal, and one save per double tap (`onboarding-flow.test.tsx`); age, question count, scene stage and start options (`src/lib/onboarding.test.ts`).
- Avatar look: reading a stored look with fallbacks (`src/lib/avatar-look.test.ts`), look and gear each kept when the other changes (`src/lib/avatar.test.ts`), every hairstyle in both views and which show under hats (`src/components/profile/AvatarFigure.test.tsx`), the dialog with a failed save (`src/components/profile/AvatarPicker.test.tsx`).
- Feedback and activation helpers (`src/lib/activation.test.ts`).
- Push notifications: subscription parsing and safe notification paths (`src/lib/push-subscription.test.ts`), sending and gone/failed classification (`src/lib/push-server.test.ts`), `/api/push/test` (`src/app/api/push/test/route.test.ts`), and the Settings card's states (`src/components/settings/PushReminderCard.test.tsx`). The scheduled reminders route (morning and evening) is covered by `src/app/api/push/reminders/route.test.ts`, and its SQL by `scripts/verify-push-reminders.mjs` (in-memory PGlite, set `LIFEQUEST_PGLITE_MODULE`). Delivery to a real device is checked by hand: turn reminders on, then Send test notification.
- Landing-page traffic: event validation, referrer reduction, bot pattern and device buckets (`src/lib/landing-events.test.ts`); `/api/landing-events` status codes, the hashed payload without IP or user agent, bot/prefetch drops and the rate limit (`src/app/api/landing-events/route.test.ts`); the `waitlist_signup` event in `/api/waitlist` (`src/app/api/waitlist/route.test.ts`); series, funnel and breakdown aggregation (`src/lib/landing-analytics.test.ts`); tracker opt-out (`src/lib/landing-tracker.test.ts`); the admin card (`src/components/admin/LandingTraffic.test.tsx`).
- Blog: reading and checking an article, each mistake naming its file, drafts per environment, order and further reading (`src/lib/blog.test.ts`); headings, links, images with caption and dropped HTML (`src/components/blog/ArticleBody.test.tsx`); the list, an article with its metadata, sitemap and robots (`src/app/blog/blog-pages.test.tsx`); the canonical address of the homepage, privacy and terms (`src/app/canonical.test.ts`). By hand: run a production build with a draft, check that its address answers 404 and look at an article on mobile and desktop. When testing images against `next start` (seen with 16.2.4), a browser that aborts the first request for an image size leaves that size hanging until the server restarts; Vercel resizes images with its own service.
- Plan tomorrow: `planned_ahead_at` and `isPlanStarted` (`src/lib/today-plan.test.ts`), `tomorrowInTimezone` (`src/lib/dates.test.ts`), `isPlanDateStarted` (`src/lib/day-plans.test.ts`), and the flow model in `src/components/planning/planner-steps.test.ts`: `parsePlanDay`, the steps of each flow, the required answers per flow, steps compared within a flow, and every case of `plannerEntryFor`. The planner's flows are in `src/components/planning/TodayPlanner.test.tsx`: tomorrow's three steps and copy, saving tomorrow's plan as planned ahead without confirming it or counting a streak day, editing a planned tomorrow without confirming it, due labels read against the real today (`calendarToday`) with the "tomorrow" main-focus hint; the check-in's three steps and overview, "Start my day" confirming the plan with the new mood and gratitude and counting the streak, "Adjust plan" continuing at the priorities (step 4 of 5) and saving from the timeline, and an evening draft restored into the check-in at the mood with its priorities kept. `PlanOverview` is in `src/components/planning/PlanOverview.test.tsx`. Which day and flow `/plan` opens is in `src/components/planning/TodayPlanScreen.test.tsx`: tomorrow in the profile timezone with that day's plan, habit logs and entries, a planned tomorrow on the timeline, the check-in for a plan made the evening before, the real today passed as `calendarToday`, tasks overdue for tomorrow before those due tomorrow, and today unchanged without a day. The wording of the priority picker and "Add to your day" for tomorrow is in `TodayPriorities.test.tsx` and `AddToDayDialog.test.tsx`. The completion page's next action is in `src/components/journal/journal-complete.test.tsx` (shown first after a new entry with the other ways kept, not after an edit or a first entry). Next up's "Plan tomorrow" is in `src/lib/dashboard-plan.test.ts` (after a due evening review, before what the day left open, after a running or upcoming block, not when not due) and `src/components/dashboard/NextUpCard.test.tsx` (copy and link).
- Carry-over: `src/lib/carry-over.test.ts` covers the source day for every planner entry, finding the `tomorrowFocus` field, the open task ids of the main focus and second task, pre-filling an empty main focus, the task mapping, and `fetchCarryOver`: the focus from the complete Evening Review, the still-open priority tasks, no focus without a template, field, entry or text, a long multi-line answer normalised to one trimmed line of at most 160 characters that round-trips through the saved plan, no task read without task priorities, and an empty result with a fixed log line when a read fails. `src/components/planning/TodayPriorities.test.tsx` covers the suggestion row: the open tasks under their label, a tap filling the main focus first and the second task after it, chosen tasks left out, the row hidden when both slots are filled or nothing is left, the "From your Evening Review" hint (also in the main focus button's label), and focus moving to the filled row after a chip tap. `src/components/planning/TodayPlanner.test.tsx` ("TodayPlanner carry-over") covers the review's focus pre-filling an empty main focus with its hint and being saved as a text priority, the hint dropping once the focus is changed, a stored main focus and a restored draft winning over the review, tapping left-open tasks into the main focus and then the second task, a pre-filled planner left untouched closing without asking, and the "yesterday" label in the morning ritual. `src/components/planning/TodayPlanScreen.test.tsx` covers today carried into the evening plan for tomorrow (source day, plan date, template id, merged task list), yesterday carried into the morning ritual, nothing for the editor or the check-in, a carried task not listed twice, the Evening Review template id taken from the `ritual_settings` rows, and a failed `ritual_settings` read still carrying open tasks with one fixed log line.
- Weekly Plan written on Sunday: `src/lib/weekly-rituals.test.ts` covers which week a plan is for (`plannedWeekStart`) and when it counts as done (`weeklyPlanExists`): a Sunday plan for the coming week, the ending week's plan not on Sunday. The Weekly Review keeps its Monday-to-Sunday week.
- Weekly outcomes: `src/lib/weekly-plan.test.ts` covers which fields count (`config.weeklyRole`), the week's bounds from a Monday and a Sunday (the Sunday before through Saturday), the theme and outcomes in field order, empty, repeated, multi-line and over-long answers, and the three results: planned, open (no complete entry), and unavailable (no template, no marked fields or answers, or a failed read with one fixed log line). `src/components/dashboard/ThisWeekSection.test.tsx` covers the dashboard section: theme and outcomes with the link to the entry, a missing theme or empty list, and nothing without a plan or when unavailable. When a plan is offered at all (not on Sunday, not with the ritual off) is in `weekly-plan.test.ts`. In the planner, `TodayPriorities.test.tsx` covers the "This week" row (slot filled, chosen outcomes left out, hidden when full or empty, focus and announcement), `TodayPlanner.test.tsx` the saved text priorities and the untouched planner staying unchanged, and `TodayPlanScreen.test.tsx` the planned day and template passed on, the check-in and the ritual, no read for the editor, and no outcomes without a plan.


### Journal

- Journaling streak: the transition on a new entry, milestone bonuses and the celebration (`src/lib/streak.test.ts`); counting a day outside the entry form, once per day, with a bonus pointing at its source (`src/lib/streak-day.test.ts`); the displayed streak, shown as stored while the next entry would continue it and as 0 once a missed day has broken it, with "today" in the profile timezone (`displayedStreak`, `streakFromProfile` in the same file); the top bar's streak (`src/lib/shell-stats.test.ts`) and `fetchProfileStreak` (`src/lib/profile-streak.test.ts`). That an edited entry earns no XP and leaves the streak alone is in the submit handler of `entry-form.tsx` and is not covered by an automated test.
- Streak goal: the stops on offer, when a goal counts as ahead and which celebration a day gets (`src/lib/streak-goal.test.ts`); the path's geometry (`src/components/streak/trail-path.test.ts`); day one to a planted flag, "Not now" clearing an old goal, a reached goal leading to the next one, a failed save, and moving and removing the flag from the dashboard row (`src/components/streak/StreakTrailOverlay.test.tsx`). The save in these tests is mocked.
- Step construction/navigation, step validation and state preservation, and `journalAnswerHint` (the description, `Required.`, the full stop added before `Required.` except after closing punctuation such as `:`, `)` or a quote, and no hint for an optional field without a description) (`src/components/journal/journal-wizard.test.tsx`, and the step layout tests in `src/components/journal/entry-form.test.tsx` below).
- Journal home: `src/components/journal/recommended-reflection.test.tsx` (start link and XP, "Reflect again", fallback description, the saved-today line); `src/components/journal/journal-section-nav.test.tsx` (the four sub-page links); `src/components/journal/template-picker.test.tsx` (the recommended template left out, the create link last, no templates); `src/components/journal/entry-timeline.test.tsx` (row links, the entry's date west of UTC, at most two insight labels, the empty list).
- Theme default: `src/lib/theme.test.ts` (the script that runs before the first paint: Trail without a choice or with blocked storage, a chosen theme in step with the provider, the browser's theme colour); `src/components/providers/theme-default.test.tsx` (Trail without a choice on a dark device, "system" still following the device).
- Planner current-time line: `src/components/planning/PlanTimeline.now.test.tsx` (the time in the user's time zone and its place on the timeline, the minute tick, no line on another day, after midnight or without a clock).
- Side effects of an edit (`src/components/journal/entry-form.test.tsx`): tasks are created once, also when a failed save is retried; habits are logged for the day of the entry, only after a change, and two habit fields together; an unchanged day plan is left alone.
- Entry lists: `src/lib/entry-excerpt.test.ts` (first written answer, moods and choices passed over, markdown, learnings) and `src/components/journal/entry-archive.test.tsx` (the line in the archive, none without text, the date west of UTC, search).
- Dirty close/discard behavior (`src/components/journal/journal-discard-dialog.test.tsx` and the close and discard tests in `entry-form.test.tsx`).
- `src/components/ui/step-flow-shell.test.tsx`: the shared step frame (`StepFlowShell`): title, subtitle, icon, status, body and footer, the close button and its label, the progress segments, `hideProgress`, omitted parts and the `main` or `div` root.
- `src/components/ui/celebration-overlay.test.tsx`: the shared celebration (`CelebrationOverlay`): eyebrow, badge, title, subtitle and continue hint; the glow, the 16-particle burst and the ring pulse, all left out under reduced motion, and only the pulse in white mode; the exported `CelebrationRing` (badge, `pulse={false}`), `CelebrationGlow` and `CelebrationParticles` on their own.
- `src/components/ui/count-up.test.tsx`: `CountUp` starts at 0, counts up to its value, gives screen readers the final value from the first render, and shows the final value at once under reduced motion.
- `src/components/journal/journal-complete.test.tsx`: the journal's completion page: copy, buttons and destinations for a new entry, a first entry and an edit, `returnTo`; the XP, burst and glow left out of an edit and the XP left out when none was earned; the announcement, which is empty on the first render and filled a moment later; focus moving to the title once the page plays and not while a celebration is open; invisible and silent while a streak, challenge-day or level-up celebration is pending, with the ring, burst and XP count not mounted until it plays; a chained streak and level-up keeping it hidden until both are cleared, and a challenge day alone keeping it hidden; and staying shown afterwards.
- Evening recap: `src/lib/evening-recap.test.ts` (a good, a weak and an empty day, an open main focus that will not be suggested, long names, long runs, the reads by local day and user, a failed and a slow read); `src/components/journal/EveningRecapPage.test.tsx` (content, buttons, parts left out, waiting for a celebration, focus and announcement); `src/components/journal/entry-form.test.tsx` (the recap after a new evening review, the plain page when it could not be read, none after an edit, a first entry or another journal).
- `src/components/journal/field-renderer.test.tsx`: `labelPlacement`, with label, required star and description inline by default and left to the caller when `external`, the input keeping its accessible name.
- `src/lib/journal-entry.test.ts` (what each field type reads as, which questions are shown, the entries before and after, where the form leads back) and `src/components/journal/EntryReadingPage.test.tsx` (the reading page: no inputs, its links, metrics, an empty entry).
- `src/components/journal/entry-form.test.tsx` (step layout): header with ritual, XP, date and step count, the question as the step heading, `Required.` under a required answer, Journal on the first step and Back and Save Reflection on the last, Next and Save being two different buttons (the Next/Save guard), Back returning to the first step and clearing the field error, scroll to the top on Next and Back, the status role of the step count, the edit page header without XP, closing with and without unsaved changes, and leaving with `router.push` to `/journal` or `returnTo`, also after discarding a draft.
- Insight defaults: `src/lib/insights.test.ts` (which field types take a default, reading and writing `config.defaultInsightType`); `src/components/journal/field-renderer.test.tsx` (clearing an answer resets the mark to the field default); `src/components/journal/entry-form-insights.test.tsx` (the default in the marker chip once there is text and in the saved row, no chip change without a default, a removed mark saved as none, no insight for an empty answer, the default back after clearing and retyping, edited entries keeping their stored marks). The builder select is covered in `src/components/template-builder/field-config-editor.test.tsx` (offered for text, textarea and markdown only, the option list, a chosen type stored with the other config keys, "Nothing" removing the key). The admin route is covered in `src/app/api/admin/templates/[id]/insight-defaults/route.test.ts` (401/403 passed through, each invalid body, 503 without a service client, 404, 403 for a user template, foreign and non-text fields, a merge that keeps other config keys and removes the key for null, 500 without database detail). The admin dialog is covered in `src/components/template-builder/system-insight-defaults-dialog.test.tsx` (rows with current values, the empty state, only changed fields sent, close and refresh, no request without changes, the error kept in the open dialog). Who sees the button on the system template page is not covered by an automated test.
- `src/components/journal/entry-form.test.tsx` (step layout): header with ritual, XP, date and step count, the question as the step heading, `Required.` under a required answer, Journal on the first step and Back and Save Reflection on the last, Next and Save being two different buttons (the Next/Save guard), Back returning to the first step and clearing the field error, scroll to the top on Next and Back, the status role of the step count, the edit page header without XP, closing with and without unsaved changes, and leaving with `router.push` to `/journal` or `returnTo`, also after discarding a draft; the completion page after saving (template title, XP, Back to Journal); the description plus `Required.` under a required answer; a leading heading above the question; and the area below the steps taking space only when it shows something (without the Metrics block, with it on the final step, and not on a non-final step even when metrics exist).

### Workout

- Exercise dataset migration invariants.
- Workout utility calculations.
- Analytics and personal-record calculations.
- Exercise filtering/library behavior.
- Active workout save/finish behavior.

### Nutrition

- Nutrient and recipe calculations.
- Provider food normalization/deduplication.
- Tracker migration assumptions.
- Diary utility behavior.
- Food search and diary interactions.
- External search route behavior.

### Knowledge and projects

- Wiki-link parsing.
- Markdown rendering.
- Knowledge migration assumptions.
- Project progress metrics.

Automated coverage is meaningful but not complete. Barcode/import route handlers, the complete journal submission pipeline, RLS, and browser-to-Supabase integration still need stronger automated coverage.

### Notion export

Behaviour is in [Notion export](../features/notion-export.md). Vitest files, colocated with the code; Notion's HTTP API is mocked with a fake `fetch` and the store with an in-memory fake:

- `src/lib/integrations/crypto.test.ts`: round trip, a new IV each time, a tampered value or tag fails, a truncated tag or an IV that is not 12 bytes is refused, another key fails, no valid 32-byte key means not configured.
- `src/lib/integrations/notion/client.test.ts`: the secret and the pinned `Notion-Version` header, 350 ms spacing, one retry of a 429 after `Retry-After` (capped at 10 s), `NotionApiError` after a second failure and on a 401, a 15-second timeout signal on every request and `NotionTimeoutError` when it fires, data sources across pages, the schema as a property list, create and trash, body replacement.
- `src/lib/integrations/notion/insights.test.ts`, `properties.test.ts`: title rules (own title, first line, 100-character cut, "Untitled ..."), the labelled types kept with date, tags and link, every mapped column by id, "Don't send", a stale or wrongly typed column skipped, a missing title column, body paragraphs of at most 2000 characters, tags cut to 100 characters without splitting an emoji, `loadNotionInsights` reading page after page ordered by `id` and throwing when any page fails.
- `src/lib/integrations/notion/plan.test.ts`: create, update on a changed answer or mapping, nothing when unchanged, trash, oldest first with trashes last.
- `src/lib/integrations/notion/sync.test.ts`: the 25-write cap and `remaining`, the lock (`-1` and nothing touched), the lock token handed to `finishRun`, the 40-second budget added to the cap overflow, update and trash, recreation after a 404 or an "archived" 400, a row dropped when the page to trash is already gone, no recreation when only the body replacement fails, a 401 setting status `error`, nothing changed when the answers cannot be read, a skipped mapped column reported while the title still syncs, a run result returned even when recording it fails, a timed-out request reported as the run error with what was applied kept.
- `src/lib/integrations/notion/store.test.ts`: `listSynced` reading page after page in a stable order and throwing when a later page fails, `markBroken` setting status `error` with the message.
- `src/lib/integrations/notion/route-context.test.ts`: the admin check's 401/403 passed through, `503` without the encryption key or the service client, the user, session client and store otherwise; `readNotionSecret` returning the secret, or marking the connection broken and answering 409.
- `src/lib/integrations/notion/request-sync.test.ts`: nothing sent while switched off, a `keepalive` post otherwise, never throws.
- `src/app/api/integrations/notion/routes.test.ts`: a response from the admin and configuration check being passed through (the checks themselves are covered by `src/lib/admin-api.test.ts`, the `503` by `route-context.test.ts`), no connection, a stored and a rejected secret, the mapping type check, a changed database clearing the sync records, 204 without a connected connection, `maxDuration` of 60, a secret that cannot be decrypted answering 409 on sync, data sources and mapping (and still 409 when marking it broken fails), disconnecting.
- `src/lib/admin-api.test.ts`: 401 without a user, 403 without the trusted role, the user and client for an admin.
- `src/components/settings/NotionConnectionCard.test.tsx`: each card state, the three-step connect flow with its sync loop and the layout refresh after it, "Don't send" and a vanished column kept as "Don't send" when editing the mapping, **Save and sync** disabled while the columns failed to load, the loop stopping on a 204, the layout refresh after disconnecting, the error shown when disconnecting fails.
- `src/components/journal/entry-form.test.tsx`: a sync is requested after a new entry, after an edit, and when the entry is saved but a metric write fails.

### Google Calendar sync

Behaviour is in [Google Calendar sync](../features/google-calendar-sync.md). Vitest files, colocated with the code; Google is mocked with a fake `fetch` and the store with an in-memory fake. `crypto.test.ts` and `admin-api.test.ts` (listed under Notion export) apply here too.

- `src/lib/integrations/connection-store.test.ts`, `enabled.test.ts`: the shared connection row per provider, a secret stored as `setup`, the lock taken only while free (null or expired) and finished only by its owner (a stale run's finish matches no row), the "connected" check (trusted admin only, any failure is false).
- `src/lib/integrations/google-calendar/config.test.ts`: the redirect URI from `NEXT_PUBLIC_APP_URL`, not configured without the client id, the client secret, the app URL or the encryption key (the service key is checked by the route context).
- `oauth.test.ts`: state and S256 challenge, the cookie round trip, the consent URL, the code exchange, the scope check, refresh, `invalid_grant`, no token in an error message even when Google's answer echoes it, revoke.
- `client.test.ts`: the token and timeout signal, the paged calendar list, insert, patch and delete, one retry of a 429 (capped at 10 s), a rate-limit 403 and a 5xx of a patch, no retry of a 5xx on the insert, no retry of another 403 or of a quota 403 (`dailyLimitExceeded`, `quotaExceeded`), `GoogleApiError` after a second failure and on a 410, `GoogleTimeoutError` when the timeout fires.
- `events.test.ts`, `plan.test.ts`: the event body in the profile timezone, `24:00` and an end before the start, invalid times skipped, the title fallback (also for a title that is not text), the kind line (inherited keys such as `toString` ignored), the hash; create, update, move, delete (also of a block that became invalid), past rows ignored, the order, duplicate ids.
- `store.test.ts`, `plans.test.ts`: paged reads in a stable order and their failures, upsert on the key, pruning, disconnect deleting the rows first, the profile timezone with a UTC fallback.
- `sync.test.ts`: creates recorded, the lock (`-1`), the 50-write cap and the 40-second budget, update and recreation after a deleted event, delete of an event Google already removed, a move or a delete whose old calendar refuses it (a `403` on the current calendar stops the run), pruning, `invalid_grant` and a 401 setting status `error`, stopping at the first failing write, a failed read changing nothing, no calendar chosen, a result returned even when recording it fails.
- `request-sync.test.ts`, `google-calendar/enabled.test.ts`: nothing sent while switched off, a `keepalive` post otherwise, never throws (also when a follow-up fails); the follow-up after 3 s on `-1` and on a positive `remaining`, none on 0, `204` or an unreadable answer, at most 3, none once switched off, and a newer request replacing a waiting chain; the switch asks for `google_calendar`.
- `src/app/api/integrations/google-calendar/routes.test.ts`: `503`, the admin check passed through, the view without the token, `none` without a connection, disconnect with a failed revoke, `connect` setting the cookie and redirecting (and redirecting to Settings instead of answering JSON), the callback's `state`, `denied`, `exchange`, `scopes`, `failed` and success (token stored encrypted, calendar kept, cookie cleared), the calendar list, `409` for an unreadable token and for access Google no longer accepts, `502` for another failure, `PUT /calendar` accepting only a writable calendar, `/sync` with `maxDuration` 60, `204`, `409`, and the plans loaded from today in the profile timezone (a non-UTC zone on a day the UTC date differs).
- `busy.test.ts`, `src/app/api/integrations/google-calendar/events/route.test.ts`: the day's event window, only calendars ticked as visible, a calendar answering `404` or a `403` other than a rate limit or quota skipped, and a rate-limit or quota `403` or another failure thrown, LifeQuest's own, cancelled, free and declined events left out (a free all-day event kept as a chip, a free timed one dropped), all-day events of the plan day, whole-day timed and Out-of-office events as chips, events cut at both midnights in the profile timezone, offsets converted, the "Busy" title, the calendar's own name, sort order and a shared event kept once; the route's `200` (not cached), `204`, `400`, `409`, `502` and `503`. `client.test.ts` also covers the paged event list and its retry of a 5xx.
- `src/lib/today-plan.test.ts` (fixed spans): every helper unchanged without spans; the drag clamp from both sides, the resize clamp, the tail jumping past an event, `resolveOverlaps`, `firstFreeStart`, `fixedOverlapBlockIds`, free segments and the window.
- `src/components/planning/PlanTimeline.test.tsx`, `BlockEditorDialog.test.tsx`, `AddToDayDialog.test.tsx`, `useCalendarEvents.test.ts`: events drawn and not interactive, all-day chips, drags and arrow keys stopping at an event; the dialog messages and disabled buttons, and the event conflict in "Add to your day" announced as an error on the start field; the hook's states.
- `TodayPlanner.test.tsx` ("with calendar events"): the banner, save refused (ritual and editor saves), "Space them out", the load-failed and expired lines, no request when switched off. `TodayPlanScreen.test.tsx`: `calendarEventsEnabled` follows `calendarSyncEnabled`.
- `src/components/settings/GoogleCalendarCard.test.tsx`: each card state, the redirect messages and the cleaned address, the picker's save-and-sync loop, a sync error keeping the picker open, the layout refresh after the picker and after disconnecting, the error shown when disconnecting fails or cannot be sent, Disconnect also in the `setup` state.
- `src/components/planning/TodayPlanner.test.tsx`, `src/components/journal/entry-form.test.tsx`: the trigger after both plan saves (not after a failed one) and after a Day planner field with blocks is saved.

## Database and RLS verification

Run database checks against a non-production Supabase project populated with:

- A trusted admin.
- A route-allowlisted user without the trusted claim.
- A normal user.
- A second foreign user.
- Global system exercises/templates.

Verify:

1. Each user can access only owned rows.
2. Normal and allowlist-only users cannot access admin tracker data.
3. System exercises/templates are readable where expected and immutable.
4. Multi-table RPCs reject foreign IDs.
5. Reward RPCs remain idempotent under repeated calls.
6. Only one active workout can exist per user.
7. Saved meal/recipe logs are all-or-nothing.

After schema changes, run Supabase Security and Performance Advisors.

## Manual authenticated QA

Minimum viewport matrix:

| Viewport | Focus |
| --- | --- |
| 390×844 | Small mobile, keyboard, bottom safe area |
| 430×932 | Larger mobile |
| 768px | Tablet breakpoint (the journal and planning step layout is the same at every width) |
| 1440px | Desktop density and admin sidebar |

Test in the Trail, white, system, and dark themes.

### Critical user flows

- Register/sign in, password reset, onboarding, refresh, sign out.
- Commit and recover a Today Plan.
- Create/edit/complete/reopen/defer/delete tasks.
- Create/edit/reorder/check/history/archive/restore habits.
- Complete a mobile and desktop journal entry.
- Recover and discard a journal draft.
- Claim a quest/lesson reward exactly once.
- Claim journal city rewards and place a building.
- Change timezone and verify date-keyed features.
- Delete an account in a test environment.

### Critical admin flows

- Confirm allowlist warning versus trusted claim.
- Start/resume/finish/discard workouts.
- Exercise filters and all six tracking modes.
- Dirty-set retry, supersets, timer, history, analytics, plate calculation.
- Food search under full success, partial provider failure, and offline conditions.
- Barcode manual fallback, import, portions, quick add, edit, move/copy.
- Saved meal and recipe logging.
- Knowledge draft recovery, wiki links, conflict handling, and version restore.
- Project create/home note, task board/list, milestones, and progress.
- On a system journal template (for example Evening Review), "Insight defaults" appears for a trusted admin and not in "preview as user"; a saved default shows as the marker chip in a new entry of that journal once there is text.

### Interaction checks

- Keyboard-open layouts do not cover the active field/action.
- Sticky actions respect safe areas.
- Dialogs/sheets trap focus and restore it after closing.
- Loading, empty, error, and retry states are reachable.
- Repeated clicks do not create duplicate writes/rewards.
- Refresh restores durable state and supported browser drafts.

## Test-writing conventions

- Prefer user-observable behavior over component implementation details.
- Keep calculation functions pure and cover boundary values.
- Use timezone/date-only fixtures that cross month, year, DST, and UTC-offset boundaries.
- Mock provider boundaries, not internal normalization logic in the same test.
- Assert rollback and retained input on failed mutations.
- For regression fixes, first add a test that fails for the original bug.


## Projects verification

`src/lib/projects/project-workspace.test.ts` covers empty-column moves, same-column ordering, legacy duplicate positions, child/cancelled exclusions and URL validation. `project-data.test.ts` covers complete creation fields, paginated reads above 1000 rows, error handling and server summary pagination. Dialog tests cover failed-save draft preservation, retries and dirty-close confirmation. Existing Tasks/Planner/calendar tests also assert main-task filtering.

The standalone `scripts/test-projects-database.cjs` creates a disposable in-memory PostgreSQL database using a temporary `@electric-sql/pglite` installation; no application database is changed. Set `PGLITE_MODULE` to that installation's module path and run `node scripts/test-projects-database.cjs`. It applies the original Knowledge migration and the Projects migration against a minimal legacy Tasks/Auth bootstrap, then checks atomic creation, status synchronization, family reassignment, invalid nesting, optimistic conflicts, notes, links, archive and RLS under actual authenticated/anonymous roles.

Run the standard full test, type, lint and build checks afterward. ESLint excludes embedded `.claude/worktrees/**` checkouts, matching Vitest's existing isolation. Pre-existing lint findings elsewhere must be distinguished from changed-file findings. Authenticated browser QA should exercise card/menu actions, drag into empty columns, two tabs, save failure, browser history, Knowledge return, archive restore and 390/430/768/1440-pixel layouts.
Verification on the combined Projects/current-Staging revision: 133 test files / 1055 tests passed; typecheck, changed-file ESLint and production build passed. Full ESLint still reports 30 pre-existing errors across eight untouched files. Disposable Postgres integration and deployed-schema rollback checks passed. Authenticated browser/device acceptance remains pending because the available browser has no Admin session.

Contacts tests cover task identity/assignment preservation, failed-save retry, calendar source retention and directed relationship labels. Run scripts/test-contacts-database.cjs with PGLITE_MODULE pointing at a temporary @electric-sql/pglite installation for role/constraint/recurrence/idempotence/pagination checks. On Windows, Vitest may need permission to rename its temporary transformation cache files.

Contacts verification on the combined feature/current-Staging revision: 135 test files / 1064 tests passed with `npm run test -- --maxWorkers=2`. The initial concurrent test/build run hit two five-second test timeouts; the complete repeat with limited workers passed without changing test timeouts. Typecheck, production build and changed-file ESLint passed with zero changed-file warnings. Full ESLint still reports the same 30 pre-existing errors in eight untouched files. Disposable Postgres integration and deployed-schema rollback checks passed. Documentation links and whitespace checks passed. Authenticated browser/device acceptance remains pending: the available in-app browser twice failed to attach a webview, so no manual desktop/mobile acceptance is claimed.

## Standalone metrics tests

Vitest files for the feature:

- `src/lib/metrics.test.ts`: validation, `metTarget`, `stepFor` boundaries, scorecard rows, label matching for the template builder, `entryMetricWrites`, `buildMetricAssistantContext` and the Supabase calls (fetch, log, update and delete with mocked clients).
- `src/components/metrics/`: `MetricCreateDialog`, `MetricCreateLauncher`, `MetricCreatedHint`, `MetricEmptyState`, `MetricHistoryList`, `MetricList`, `MetricLogBox`, `MetricLogDialog`, `MetricPageHeader`, `MetricSettingsDialog`, `MetricStepper` and `MetricValueDialog`, each with a `*.test.tsx`.
- `src/components/journal/MetricChart.test.tsx`, `JournalMetricsBlock.test.tsx`, `entry-form.test.tsx` (metric writes on submit, entry date, changed inputs only, retry after a failed write) and `journal-wizard.test.tsx` (the metrics block on the last step).
- Diary: Markdown helpers (safe image and link URLs, first image, plain excerpt, toolbar actions) in `src/lib/markdown-text.test.ts`; entries, month layout, grouping and neighbours in `src/lib/diary.test.ts`; rendering (no raw HTML, https images only, safe links) and the editor's toolbar and preview in `src/components/ui/markdown-view.test.tsx`; the list card and month card in `src/components/diary/diary.test.tsx`; the template, the `is_diary` trigger and one entry per day in `scripts/verify-diary.mjs` (in-memory PGlite, set `LIFEQUEST_PGLITE_MODULE`).
- `src/components/dashboard/ScorecardSection.test.tsx`, `src/components/layout/quick-action-button.test.tsx` (the `Metric` entry), `src/components/template-builder/template-builder.test.tsx` (link re-pointing, `Also asks for`) and `field-config-editor.test.tsx` (`Feeds metric`).
- `src/components/dashboard/WhenReadySection.test.tsx` (which empty sections are offered, creating a first goal, `?goal=new`) and `src/components/quests/QuestDashboardWidget.test.tsx` (no card without quests).

The tests of the earlier field-based code (`src/lib/legacy-metrics.test.ts`, `src/lib/metric-targets.test.ts`, `MetricTargetControl.test.tsx`) were removed together with that code.

The authenticated browser walk-through (create a metric, set a target, log from the dashboard and the metric page, journal link, edit and delete a value) needs the standalone-metrics migrations on the database the app points at; see `docs/operations/deployment.md`.

## Standalone metrics database checks

`scripts/verify-standalone-metrics.mjs` applies the `metric_targets`, `create_standalone_metrics` and `migrate_tracked_metrics` migrations to minimal journal fixtures in PGlite. It checks the merge of an archived and an active "Weight" field into one metric, the link to the active template's field, the target choice, the combined value history with latest-entry-wins, that a second `backfill_metric_values()` changes nothing, that a directly entered value survives it, that a new journal value or a newer entry is picked up and an older one is not, values written again after an edited response, entries of another user on a mapped field ignored, a tracked field on a system template and a group on archived templates only, a second run of the migration file creating no duplicate metrics, owner-only RLS (including the metric ownership check on `metric_values` inserts), the one-value-per-day key, check constraints, values surviving a deleted entry, and, with Supabase-style default grants emulated, that `anon` cannot read the tables and neither `anon` nor `authenticated` can read `metric_legacy_fields` or execute the backfill. Install `@electric-sql/pglite@0.5.13` in a separate tooling directory and run `LIFEQUEST_PGLITE_MODULE=<file URL of its dist/index.js> node scripts/verify-standalone-metrics.mjs`; it prints `ok: N checks`. It reads no environment files and never connects to Supabase.

## Academy regression checks

Course behavior and access boundaries are covered by `personal-learning.test.ts`, `InteractiveLessonPlayer.test.tsx`, `LearningPathLibrary.test.tsx` and `learning-access.test.tsx`. Existing public Library tests remain unchanged. Test-local storage uses `test/local-storage-stub.ts` because recent Node versions expose an experimental global that otherwise shadows jsdom storage.

For an actual isolated PostgreSQL check, install `@electric-sql/pglite@0.5.13` in a separate tooling directory and set `LIFEQUEST_PGLITE_MODULE` to the file URL of its `dist/index.js`, then run `node scripts/verify-learning-academy.mjs` from the repository. Alternatively make that package available to the script's module resolver. The script does not read `.env` or use a network database. It checks roles/helper grants, user-metadata spoofing, a fourth-path draft, explicit publication, visual-content round trips, server grades, ordering, once-only rewards, reflection ownership and enrollment version pinning. Minimal fixture tables do not cover the whole application's schema or hosted Auth/session refresh behavior.

Visual QA must distinguish actual component rendering on an isolated local harness from a signed-in deployed session. Remove any temporary QA route before building/integrating. Verify 390px and desktop layouts, course/lesson navigation, both cases, keyboard focus and wrong/correct feedback. Report migration deployment separately.

## JARVIS tests

Behaviour is in [JARVIS command center](../features/jarvis.md). The test files, all colocated with the code:

- `src/lib/jarvis/data.test.ts`: the snapshot combines profile, tasks, progress, XP and the active focus session; UTC when the profile has no timezone; a failed query throws; today's plan from `day_plans`, and an empty plan without a row.
- `src/lib/jarvis/plan.test.ts`: block mapping (task links only for task sources), an end before the start as midnight, dropped zero-length and broken blocks, the running block with time left and progress, the next block between blocks, a finished plan, an empty plan, minutes since local midnight, the "noch …" text, and the focus length and link for a block (time left, full length, clamped to 1–240, linked task encoded).
- `src/lib/jarvis/agenda.test.ts`: seven days with "Heute", "Morgen" and weekday labels, plan → occasions → tasks with open before done and German collation, occasion kind words, empty days, entries outside the window ignored, and the singular "1 Block".
- `src/lib/jarvis/day-data.test.ts`: the Tag loader with plan, task status and the seven-day range passed to the calendar and occasions loaders; the agenda kept when occasions fail; no task lookup without linked tasks; a calendar failure throws. The calendar and contacts loaders are mocked.
- `src/lib/jarvis/day.test.ts`: local midnight in Berlin winter and summer time and in UTC, day bounds across the daylight-saving switch day, and the time to the next local midnight.
- `src/lib/jarvis/progress.test.ts`: completed ÷ (completed + still due), and 0 of 0.
- `src/lib/jarvis/time.test.ts`: focus minutes clamped to 1–240, the countdown with and without the server offset, rounding up so 0 shows only at the end, the countdown format, the time to the next minute, the greeting by hour, and the focus pre-fill from `?dauer`/`?aufgabe` (valid values, fallbacks, clamping, repeated parameters ignored).
- `src/lib/jarvis/backgrounds.test.ts`: one stable image per date, cycling through all eight, an empty list, and every photo existing under `public/images/jarvis/backgrounds/` (outside the `/jarvis` proxy matcher).
- `src/components/jarvis/NavRail.test.tsx`: the five German labels (Home, Tag, Fokus, Aufgaben, Systeme) and the current-page marking, including nested paths, Tag and Systeme.
- `src/components/jarvis/PlanNowPanel.test.tsx`: the Home panel's four states (running block with time left and the next block, next block, finished, no plan), its link to `/jarvis/tag`, and moving on with the clock.
- `src/components/jarvis/PlanTimeline.test.tsx`: past rows with "erledigt" or "offen", the current row with time left, scrolling it into view, "Fokus starten" links (time left and full length) on the current and next block only, and the empty state.
- `src/lib/jarvis/night.test.ts`: the 20:00–06:00 window across midnight, a window within one day, and the clock moving every five minutes.
- `src/components/jarvis/NightMode.test.tsx`: the dimmed clock at night, nothing during the day, a tap waking JARVIS for two minutes, and switching on at 20:00 without a reload.
- `src/components/jarvis/AgendaList.test.tsx`: day headings, a done task marked, "Nichts geplant" and the occasions-unavailable note.
- `src/components/jarvis/TagTabs.test.tsx`: both view links and the active one.
- `src/app/jarvis/redirects.test.tsx`: the old Automationen route redirects to `/jarvis/systeme` and the old Assistent route to `/jarvis/systeme/assistent`; Systeme shows Automationen as "Demnächst" and links to the assistant.
- `src/lib/jarvis/assistant.test.ts`: the two preset questions, the day-plan context for the chat (mapping, task links, order, empty and invalid input), the German error texts per status, timeout and network failure, and the action notices (completed changes only).
- `src/components/jarvis/AssistantScreen.test.tsx`: both question tiles and the start hint, the posted question body, the reply rendered as markdown (list items), the thinking state with disabled tiles, a completed action with notice, toast and refresh, the consent error with "Erneut fragen" repeating the question, a network failure, and the 30-second timeout. `fetch`, the router and the toast are mocked; nothing reaches OpenRouter.
- `src/components/jarvis/Clock.test.tsx`: local time, German date and greeting, and the update on the next minute.
- `src/components/jarvis/TaskCheckRow.test.tsx`: check-off marks the row at once and pays the reward, a failed save reverts with an error, undo reopens the task, the empty text.
- `src/components/jarvis/FocusTimer.test.tsx`: starting from a duration and task pre-filled by the plan, the 5-minute steps within 1–240, plain and committed starts (using the session the RPC returns), a linked task that is no longer open being dropped, the cancel dialog without backdrop blur and cancelling only after confirmation, the countdown after a start on an idle screen, a failed start, the automatic close at zero with its XP toast, closing an already expired session on load, no retry loop after a failed automatic close but one retry after each refresh, and adopting refreshed snapshots: a session started elsewhere, back to the start screen when the session is gone (without closing the old block at zero), and ignoring a snapshot taken before a local start.
- `src/components/jarvis/FocusTile.test.tsx`: the start text without a session, the remaining time of a running block, and closing a block that ran out while Home was showing exactly once with its XP toast.
- `src/components/jarvis/useCountdown.test.tsx`: the first frame from `serverNow`, following the server clock through the client offset, no ticking while the offset is unknown, a late-mounted countdown, the offset measured once per `serverNow`, and timers stopped on unmount.
- `src/components/jarvis/AutoRefresh.test.tsx`: refresh every five minutes and at local midnight, the reachability probe (`HEAD /logo.svg`, `no-store`, with an abort signal) before each refresh, the Offline badge on an `offline` event and on mount, no scheduled or visibility refresh while offline, no refresh and the badge when the probe rejects, returns an error status or times out after 5 seconds, recovery on `online` (probed first) and through the 30-second retry once the probe succeeds again, and cleanup of all timers. `fetch` is stubbed; nothing reaches a server.
- `src/lib/auth-redirect.test.ts` and `src/components/auth/login-form.test.tsx`: `safeNextPath` (including a JARVIS path and the hardening against control characters and backslashes), `loginNextFor`, and the sign-in form going to a safe `next` path.
- `src/app/login/page.test.tsx`: `/login` hands only a safe JARVIS `next` path to the form and drops any other or unsafe one.
- `src/components/auth/auth-scene.test.tsx`: the auth frame's heading and form under the trail scene at stage 0, the walking, decorative hiker and its greeting (the default and one a page sets), no city skyline, and the loading overlay's walking hiker and label with no city tips.
- `src/components/jarvis/NavRail.test.tsx` also checks that the links fill the rail (`w-full`) instead of a fixed width.

Not covered by automated tests: the page and layout components, `JarvisShell.tsx`, `TaskBoard.tsx`, `DailyProgress.tsx`, the Tag page itself (`src/app/jarvis/tag/page.tsx`), `useLocalMinutes.ts` on its own, `error.tsx`, the theme mapping and kiosk rules in `jarvis.css`, the real Supabase queries and RPCs, the real reachability probe against a server, and the layout on the actual 1024×600 panel in Chromium 116. Check these by hand: open `/jarvis` in a 1024×600 window, step through all five screens (both Tag views), check a task off and undo it, start and cancel a focus block, switch the network off and on, and look at the browser console.
