# Core application and dashboard

## Purpose

The authenticated application is the daily entry point into LifeQuest. It combines the user's plan, tasks, habits, journal prompts, quests, learning progress, streak, XP, coins, and city progression without requiring the user to visit every feature separately.

The primary implementation is in:

- `src/app/(app)/dashboard/page.tsx`
- `src/components/dashboard/`
- `src/components/layout/app-shell.tsx`
- `src/components/layout/app-top-bar.tsx`
- `src/components/layout/bottom-nav.tsx`
- `src/components/layout/quick-action-button.tsx`

## Sign-in and sign-up

`/login` (`src/app/login/page.tsx`, form in `src/components/auth/login-form.tsx`) and `/reset-password` (`src/components/auth/reset-password-form.tsx`) share one frame, `AuthScene` (`src/components/auth/auth-scene.tsx`), built like onboarding: one column, full width on a phone and a 448px card with rounded corners, a border and a shadow from `sm`, with `OnboardingScene` on top. The scene is the bare morning (stage 0, the same as onboarding's welcome screen that follows a sign-up), 260px tall, and the hiker (104px, starter outfit) walks in on the path and says "Hey, nice to see you!" in its bubble; the reset page has it say "Let's get you back on the trail." (`greeting`). Under the scene: "LifeQuest", the page's heading as the `h1` ("Build your life like an adventure", "Your challenge starts right after sign-up." when arriving from a challenge, "Set a new password." on the reset page), then the form on the page itself, without a card of its own. The form's titles are "Sign in" ("Pick up your trail where you left it."), "Create your account" ("Journal, plan your day and build habits. Every step earns XP.") and "Reset your password". The scene follows the light and dark colours of the trail scene.

While the app loads after a successful sign-in, sign-up or new password, `AuthLoadingOverlay` (`src/components/auth/auth-loading-overlay.tsx`) covers the screen on the page background: the hiker walking on the spot over a short stretch of path (standing still under reduced motion), the label ("Signing you in…", "Setting up your account…") and a tip that changes every 2.8 s.

## Onboarding

`/onboarding` (`src/components/onboarding/onboarding-flow.tsx`, helpers in `src/lib/onboarding.ts`) asks one question per screen under the trail scene from the dashboard and ends on the first step of the day, which starts the streak.

**Screens**

1. **Welcome.** "Build your life like an adventure." with "Let's start with a few simple questions to make your adventure more exciting!" under it and "Start the adventure"; the avatar greets with "Hey, nice to meet you!".
2. **Name.** "What is your name?", filled in from sign-up when known; the detected timezone is one line ("Times use …") with "Change timezone" revealing the picker. Required: "Add the name we should greet you with."
3. **Look.** "Choose your look": skin, hairstyle and hair colour of the avatar (`AvatarLookPicker`, see [Look](#look)), shown at once on the avatar, which faces the viewer and asks "How do I look?". A default is chosen, so "Continue" is enough. An account that goes through onboarding again starts from its stored look.
4. **Age.** "How old are you?" ("Nobody else sees it."), one centred number field, 16 to 120 ("Enter an age between 16 and 120."). The floor (`MIN_AGE` in `src/lib/onboarding.ts`) is the minimum age `/terms` and `/privacy` state; change them together. Stored as `profiles.birth_year` (`birthYearFromAge`), approximate by design.
5. **Focus.** "What do you want help with?": any number of eight areas as tiles. Then one more question per chosen area ("What weighs on you the most?"), where any number of the five answers can be picked. All of it is optional; without an answer the button says "Skip". The extra questions count as part of this step: the counter stays and only the bar moves on, so the way does not get longer with each area chosen. Saved for the parts of the app that adapt to it, see [Personalization](./personalization.md).
6. **Habits.** "Start small": small daily habits that fit the answers (a general start without any): one per chosen area, and at least three where the answers have as many. The first three are switched on, so choosing many areas does not mean starting with many habits; the rest can be added. The ones left on become real habits; with none the button says "Continue without habits".
7. **First step.** "How do you want to start today?" with four choices at most: "Plan today" (the daily plan ritual), then the system journal templates "Morning Reflection", "Evening Review" and "Free Write", each with its description and XP (`startOptions`, `START_TEMPLATE_NAMES`). The other templates are left out so a new user is not overwhelmed; they are in the journal. The three are matched by name, so one that is inactive or renamed is not offered. One tap saves everything and moves on; there is no button.
8. **Day one.** A flame with "Day 1", "{Name}, your streak starts today." and "Saving today's plan counts as day one." or "Finishing your {template} counts as day one.". The button opens `/plan?step=ritual` ("Open the planner") or `/journal/new/<template>?firstEntry=1` ("Start writing").

**Scene** (`src/components/onboarding/OnboardingScene.tsx`). The dashboard's `DashboardHeroScene`, without the sky veil it keeps for the greeting text (`veil={false}`), with the avatar walking on the path: the smiling hiker (`AvatarFigure` with `walking`, see [Avatar](#avatar)) in its starter outfit (`STARTER_OUTFIT`: the Trail Cap and the Day Pack, though a new account owns neither; the cap comes off for good on the look screen, so the hair shows) and the look chosen, its shirt in the theme's accent; arms and legs swing in `.trail-walker` in `globals.css`, and it walks in once like on the dashboard, `.hero-walker`. It grows with the answers (`sceneStageFor`: bare on the welcome, name and look screens, green on age, focus and habits, in bloom from the last question on), changes height between screens, and the avatar talks in a speech bubble (a polite live region): "Hey, nice to meet you!" on the welcome screen, then "Hey {first name}!" once a name is typed, until the last screen. On the look screen it stands still, faces the viewer and asks "How do I look?". On "What do you want help with?" it cheers on the age just given instead (`ageGreeting` in `src/lib/onboarding.ts`): "You're in your prime!" under 40 (`PRIME_AGE_LIMIT`), "Never too late to start!" from 40. On the questions about the chosen areas it says "Tell me more!", on the habits screen "Small steps count!", and on the last question "Everything set up, what do we want to start with?". A line too long for the space right of the avatar wraps (the bubble's width is capped at the rest of the scene) instead of being cut off; the last question's scene is 260px tall so the two-line bubble stays clear of the progress pill. Back and a "2 / 6" progress pill sit over the sky on the question screens. Each screen's content slides in; with reduced motion only fades remain and the scene stands still.

**Saving.** Nothing is written before the last question. The tap on a first step creates the habits kept, saves the focus areas with their answers and a changed look (a failure there is only logged; both can be set later), then upserts the profile (`username`, `timezone`, `birth_year`, `onboarding_complete: true`) and seeds the city (a failure there is only logged). The habits come first so a failed profile write can be retried without marking onboarding complete; a habit already saved by an earlier attempt, or already there by name, is not saved again. A ref set before the first `await` turns a double tap into one save. A failure keeps the answers and shows "Your answers were not saved. Check your connection and try again." on the first-step screen.

The streak starts with the first saved plan or journal entry, not with onboarding itself. That save opens the [streak trail](./gamification.md#streak-goal), which celebrates day one and offers a first goal. After a first entry the journal's success screen offers "See your dashboard" (`/dashboard?welcome=1`), where `FirstRunWelcome` says "Day one of your streak is done." and offers "Plan your day" and "Add a daily habit" (dismissal in `localStorage`). The card latches `show` on mount: it removes `?welcome=1` from the address, and reading the prop afterwards made it vanish about a second after it appeared.

Existing accounts (`onboarding_complete`) are redirected away from `/onboarding` and never see the flow.

The timezone picker (shared with Settings via `src/lib/timezones.ts`) is generated from `Intl.supportedValuesOf('timeZone')` at render time and grouped by IANA region, rather than a curated list. The active value is always guaranteed a matching option, so the control cannot display a zone different from what is actually stored.

Choosing the first step upserts the profile instead of updating it, since a session that reaches onboarding without an existing profile row (for example sign-up with email confirmation disabled) would otherwise update zero rows without erroring and loop back to onboarding indefinitely.

The authenticated layout and Supabase session middleware redirect incomplete profiles to onboarding. Pages should not independently invent a second onboarding state.

## Dashboard composition

The dashboard server page loads the initial authenticated snapshot. Client widgets then support focused mutations and refresh the server snapshot when needed.

### Greeting and progression

The dashboard is ordered by the day's work (`src/app/(app)/dashboard/page.tsx`): greeting and date, Next up (and below it, once, the [reminder offer](./push-notifications.md#the-offer-on-the-dashboard)), This week, Today's Plan, Habits, Tasks, and only then the journal nudge, challenge cards, goals, scorecard, reflection and quests, and at the very end the list of sections that are still empty (see [When you're ready](#when-youre-ready)). Challenge cards used to sit above the plan and push the first work action off a phone screen.

The top is `DashboardGreeting` (`src/components/dashboard/DashboardGreeting.tsx`): a hero 160px tall (176px from `sm`) with a small landscape (`DashboardHeroScene`), the avatar (`AvatarFigure`, see [Avatar](#avatar)) walking on its path in the gear the user wears, and over the sky today's date with, below it, the greeting for the time of day in a speech bubble the hiker says (`SpeechBubble` in `src/components/ui/speech-bubble.tsx`: a card-coloured box whose tail points right at the hiker), both in the profile timezone. The heading inside the bubble stays the page's h1. The bubble's column reaches up to the hiker's left edge (58% of the hero), so "Good afternoon, {name}" fits on two lines on a 375px phone. `greetingFor` picks "Good morning" from 05:00, "Good afternoon" from 12:00 and "Good evening" from 18:00 and through the night, from the minutes the dashboard reads on the server (`currentMinutesInTimezone`); without them it says "Welcome back". The greeting deliberately carries no status chips: the day's state is the next-up card's job.

While a Deep Work block of today's plan is running, the hiker is in an office instead of on the trail (`heroSceneFor` in `src/lib/hero-scene.ts`, from the plan blocks the dashboard already builds: the first block with `isCurrent` whose category has a scene: `deep_work` the office, `exercise` a jog and `break` a bench, see below; meetings, personal and other blocks and no running block keep the plain walk). The room is `DashboardOfficeScene` (`src/components/dashboard/DashboardOfficeScene.tsx`): wall, floor, a wall clock above the hiker, a window onto the trail's green hills and a plant, cropped like the trail scene and with its own dark colours. The hiker sits behind a desk with a laptop seen from the side and a mug (`OfficeDesk`, drawn in the figure's own coordinates and laid over it, so it hides the legs at any size), cap and pack off indoors and the rest of its gear on, in `AvatarFigure`'s `working` pose: both arms forward to the keyboard, eyes lowered. It does not walk in; its arms tap a few degrees out of step (`.hero-typing` in `globals.css`, 0.42 s), which the pause button and reduced motion stop like the walk. The bubble adds a line under the greeting, "Deep work until {end}: {title}" (`sceneLine`), time first and cut to two lines, so a long title is what gets shortened; on screens under 360px the date above the bubble is only read out (`sr-only`) to make room. The scene is decided when the page loads, like the stage: a block starting or ending while the dashboard is open shows on the next load.

During an Exercise block the hiker jogs the trail instead of walking it: `AvatarFigure` walking in the `jog` pose leans 9° forward and swings its limbs 32° each way in 0.72 s with a 0.36 s bob (`.trail-jogger` in `globals.css`), and the landscape drifts past twice as fast (`DashboardHeroScene` with `pace={2}`: 18 s per near tile). The pack comes off, the cap stays on, and a few speed lines and a puff of dust sit right behind its back (`JogTrail` in `src/components/dashboard/HeroTrailExtras.tsx`). It still jogs in on load like the walk. During a Break block it sits on a park bench by the path instead (`TrailBench`, behind the figure), pack off, in the `rest` pose: the figure drops so its hips meet the seat, legs angled forward to the ground, and the near hand holds a cup whose steam rises and fades every 2.4 s (`.avatar-steam`). There is no walk-in, and the landscape stands still (`pace={0}` leaves the scroll classes off). Both use the same bubble line, "Exercise until {end}: {title}" and "Break until {end}: {title}". The pause button and reduced motion stop the jog and the steam like the walk.

The landscape grows with the day in three stages (`dayProgress` in `src/lib/day-progress.ts`). It counts every step the day was given -- each of today's habits, each linked task planned into a block, each reflection chosen in the planner, and the evening review when it is switched on and has a template -- and how many are done. Stage 0 (under a third done, or nothing on the day) is a quiet beige morning with a bare tree; stage 1 (from a third) adds the sun, green grass, a tree in leaf and a few flowers; stage 2 (from two thirds) a larger sun, birds, a full tree in blossom and more flowers. The scene only ever gains things, so a slow day reads as an early morning, never a wilting one. On load the hiker walks in onto its place on the path in 1.6 s (`WALK_SECONDS`): it fades in one body width to the left and covers that distance at an even pace, and the scene grows one stage every 600 ms (`STAGE_STEP_MS`) up to today's while it walks, never past it; new elements fade in over 700 ms. After that the hiker keeps walking on the spot while the landscape drifts past for as long as the page is open: the far hills in 72 s per tile (`.hero-scroll-far`, `FAR_SCROLL_SECONDS`), the near ground, path, trees and flowers in 36 s (`.hero-scroll-near`, `NEAR_SCROLL_SECONDS`, both in `DashboardHeroScene.tsx`). It walks as in onboarding (`walking`): a gentle bob and arms and legs swinging 20° each way in 1.1 s (`.trail-walker` in `src/app/globals.css`), shoes and sleeves moving with the limbs. Its steps are not timed to the drifting path, so the feet slide a little over it. The dashboard reads the gear with `fetchAvatarState`. The walk-in is CSS (`.hero-walker`), switched on once the page is live, so it starts on the same frame as the hero's fade-in; before that the hiker stands at its place. Pausing stops the hiker's steps and the drifting path but lets a walk-in already under way finish, so the hiker is never left half faded in. Each scrolling layer draws its 480-unit tile twice and moves by exactly one tile, and the tile's edges meet at the same height and slope, so the loop has no seam; the sky, sun and birds stay put. A veil of sky over the top-left of the scene, fading out to the right and down, lets a tree drifting under the greeting soften instead of crossing the words; `veil={false}` leaves it out where no text sits on the scene, as in onboarding. The movement pauses while the hero is out of view (`IntersectionObserver`), and a 44px button in the hero's top-right corner, "Pause the scene" / "Play the scene" (`aria-pressed`), stops it for good; the choice is remembered per browser in `localStorage` (`lifequest:hero-scene-paused`) and read through `useSyncExternalStore`, so the server render and the remembered choice never disagree. With reduced motion (`useReducedMotion` and a `prefers-reduced-motion` rule) the hiker stands in place, nothing scrolls, the finished stage shows at once and the button is hidden. The walk-in plays on every load of the dashboard. Dark mode has its own night colours. The scene is `aria-hidden`; screen readers get "Your day so far: N of M steps done." instead, left out on a day with nothing on it. The SVG is cropped to fit (`xMidYMax slice`): a phone shows only about x 85-395 of its 480 units, so the sun, tree and birds stay inside that range. The stage is decided when the page loads. Under the Trail theme the heading uses the scoped Fraunces font and ends in a full stop; the other themes keep the wave emoji. There is no hero card any more.

`NextUpCard` (`src/components/dashboard/NextUpCard.tsx`) follows with one concrete next step, chosen by `nextUpFor` in `src/lib/dashboard-plan.ts`. It has two layouts:

- **Time first** (a block running now or coming up): the eyebrow ("Now · until 11:00", "Next at 20:30"), the time as a large figure ("45 min left", "40 min to go", split by `durationFigure`), a small ring of how much of a running block has passed or an icon for one that is ahead, the block's title, a line with its priority ("Main focus", "Second task", "Recharge"), the linked task's due date, "Reflection" or "Habit", and its times, then one action that spans the card on a phone. A block that is ahead offers its action as an outline button.
- **Ring first** (anything counted, or no plan): a ring with "done/total" (`src/components/ui/progress-ring.tsx`), or an icon, beside the eyebrow and title, chips under it, then the actions. The count is also given as text for screen readers.

Reflections use blue (eyebrow, ring, icon and filled button) so they are not mistaken for a task; everything else uses the theme's primary colour. Due-date and overdue chips are amber.

| State | Layout | Shows | Action |
| --- | --- | --- | --- |
| Evening review due, no block running or ahead (with or without a plan) | Ring first, blue, moon icon | "No more time blocks today" (without a plan: "This evening"), "Complete your evening review", "Look back on today before you close it.", chips "N planned tasks open" and "N habits still open" | "Start evening review" (`/journal/new/<evening review template>`) |
| Evening (from the evening review's start time, also when that ritual is off), evening review not due, Daily Plan on, tomorrow not planned (`isPlanDateStarted`), no block running or ahead | Ring first, calendar icon | "Next up", "Plan tomorrow", "Shape tomorrow while today is fresh." | "Plan tomorrow" (`/plan?day=tomorrow`) |
| No plan, no open tasks, morning briefing still on offer (Daily Plan window open, plan not committed; `briefingOpen`) | Ring first, calendar icon | "Plan your day" | "Plan my day" (`/plan`); tasks can be created from the planner's priority picker |
| No plan, no open tasks, briefing not on offer | Ring first, plus icon | "Add your first task" | "Add task" (`/tasks?new=1`) |
| No plan, tasks due today or overdue | Ring first, list icon | "Next up · nothing planned yet", "N tasks due today", chips "N overdue" and the first due task | "Plan my day" (`/plan`) |
| No plan, nothing due | Ring first, calendar icon | "Plan your day" | "Plan my day" |
| A block is running | Time first | minutes left | an open linked task: "Mark task done"; a reflection: "Write now" (`/journal/new/<template>`); a habit: "Check in" (`#habits`); each with "Edit plan" beside it. Any other block: "Edit plan" |
| A block is ahead | Time first, outline action | minutes to go | an open linked task: "Mark task done"; a reflection: "Start early"; with "Edit plan". Otherwise "Edit plan" |
| Every block is over, a linked task still open | Ring first: planned tasks done/total | "Planned today, still open", that task, its due date, "+N more open" | "Mark task done", "Replan" |
| Every block is over, habits open | Ring first: habits done/total | "No more time blocks today", "N habits still open", the first two open habits, "+N more" | "Check in" (`#habits`) |
| Habits done, a reflection chosen for today is unwritten | Ring first, blue: reflections written/chosen | "Reflection still open", its title, "+N more to write" | "Write now" (`/journal/new/<template>`) |
| Every chosen reflection is written | Ring first, check icon | "Journal done for today", "Your reflection is written" or "N of N reflections written" | "Open journal" (`/journal`, outline) |
| Every block is over, nothing open | Ring first, check icon | "Your planned blocks are behind you" | "Edit plan" |

The evening review row comes first: once its window is open (`isRitualWindow` for `evening_review` in `src/lib/rituals.ts`), it has a template and no complete entry for it exists today, it is the next step as soon as no block is running or still to come, ahead of an open planned task, open habits and reflections, which it lists instead of leading with them. A block still running or ahead in the evening keeps its own card until it is over. Once the review is written, the order below it applies again. Planning tomorrow comes right after a due evening review and before every other state the day left open; a running or upcoming block still comes first. The state is decided when the page loads; a window that opens while the dashboard stays open shows after a reload.

The dashboard page feeds the card: each block's kind (`source`), the reflection template it was reserved for, the linked task's due date and the priority name (`PRIORITY_LABELS` in `src/lib/today-plan.ts`); today's habits with their done state; the reflections chosen for today in the planner (journal anchors in the plan metadata, flexible or with a block) with whether today has a completed entry for each template; and the number of open tasks due by today and overdue, counted with their own queries because the dashboard's task list stops at 16.

Clock time and completion are separate: a block whose time has passed is never called done. "Mark task done" uses `completeTaskWithReward` (`src/lib/tasks.ts`), the same XP path as the task list.

The dashboard has no journal suggestion of its own. The "Next best move" row (`JournalNudge`) that sat below Tasks and linked to the first journal template not yet written today was removed as no longer needed, together with the `journal_templates` query that only fed it. Journaling starts from the Journal tab in the nav, and the evening review prompt still offers its template.

At the bottom, "Something unclear or not working? Send feedback" opens `FeedbackDialog`; see [Feedback](#feedback).

Level, XP progress, coins and streak are in the top bar that every page with the standard shell shows, so they are not repeated on the dashboard (`/profile` repeats level and streak in its [profile hero](#profile-hero)). The exception is a [streak goal](./gamification.md#streak-goal): while one is ahead, a row under the hero shows "Day 3 of 5" and opens the streak trail.

#### Top bar

`src/components/layout/app-top-bar.tsx` is one row: `Lv N`, a thin XP progress bar (`LevelBar` in `src/components/ui/level-bar.tsx`, shared with the profile; its track is a tint of the accent, because the muted colour is hard to tell from the background in the light themes) with "XP / next level threshold", coins, and the current streak (best streak stays on `/profile`). While a streak is running it is a button that opens the [streak trail](./gamification.md#streak-goal). It is sticky at the top of `AppShell` and hidden on the same immersive routes as the bottom navigation. The bar clamps its progress to 0 to 100.

Earning XP or coins anywhere in the app shows in the bar: a small "+N XP" / "+N" rises from the value and fades in about a second, and the number gives a short springy pulse. `useGains` (`src/components/layout/use-gains.ts`) collects only increases after the bar first rendered, so loading a page or the shell's first sync with the server animates nothing, and a decrease (an unticked habit) shows no "-N". Gains that land in the same render are shown as one; under reduced motion nothing animates and the number simply updates.

While an admin previews as a user, the bar sticks directly beneath `PreviewAsUserBanner` instead of behind it: the layout sets `--preview-banner-height` (`src/components/layout/preview-banner-height.ts`) and the banner has a fixed height to match. Keep the two in step.

#### Where the numbers come from

`src/app/(app)/layout.tsx` calls `fetchShellStats` (`src/lib/shell-stats.ts`) on every request: `total_xp` and the streak from `profiles` (`current_streak` read through `streakFromProfile`, so a streak a missed day has broken shows as 0; see [Gamification](./gamification.md#displayed-streak)), `coins` from `city_states`, the equipped avatar items via `fetchAvatarState`, and the [streak goal](./gamification.md#streak-goal). A part that fails falls back to its default so chrome can never take a page down. `AppShell` hands the result to `useShellStats` (`src/components/layout/use-shell-stats.ts`), which renders the server values first, then copies them into the Zustand user store and reads from it. Anything that already calls `addXp`, `setCoins`, `updateStreak` or `setEquippedItems` therefore moves the bar and the nav's avatar immediately, and a `router.refresh()` re-syncs the store with fresh server values.

XP and coins are persisted in Supabase. The Zustand user store exists for responsive presentation and level-up feedback; it is not the durable source of truth.

### Sections open their page

The sections with a page of their own have no "Manage …" / "Open …" / "All …" link any more. Clicking anywhere on the section opens the page instead (`ClickableSection` in `src/components/dashboard/ClickableSection.tsx`), and its heading is that link for the keyboard and screen readers (`SectionHeadingLink`, with a small chevron):

| Section | Opens |
| --- | --- |
| This week | `/journal/[entryId]` (the week's Weekly Plan entry) |
| Today's Plan | `/plan` (or the Work planner when embedded there) |
| Habits | `/habits` |
| Tasks | `/tasks` |
| Metric chart | `/journal/metrics/[metricId]?from=home` (the metric it charts) |
| Scorecard | Not a clickable section: its heading links to `/journal/metrics`, and each row links to its own metric page (see below) |
| Quests | `/quests` |

Adding happens from a small round "+" at the right of the section's header (`SectionAddButton` in `src/components/dashboard/SectionAddButton.tsx`), the same in every section: Habits and Tasks open their create dialog, Today's Plan goes straight to the plan editor (`/plan?step=timeline`; `/plan` itself opens the editor too once a plan exists). Both open the morning check-in instead while a plan saved the evening before is unconfirmed; only `/plan?step=ritual` skips it, and Goals opens `GoalEditorDialog` (title, why, category, target date), which replaced the form that used to unfold inside the section. `?goal=new` (`GOAL_FORM_HREF`) opens that dialog directly. While Habits, Tasks or Today's Plan is empty the "+" is hidden: its own empty-state button ("Add habit", "Add task", "Plan my day") is the one way in. The footers that held "Add …" buttons, and the Tasks "N open" count, are gone.

A click on one of the section's own controls does not navigate: check-offs, the "+" buttons, "Show more", claim buttons, any link, and anything inside a dialog the section opened (React bubbles portal events through the component tree, so the section checks the click landed in its own DOM). `data-section-ignore` opts any other element out. Ctrl/Cmd-click opens the page in a new tab, and selecting text does not navigate. Goals, Daily Reflection and Routines have no page to open and are unchanged.

The Scorecard (`src/components/dashboard/ScorecardSection.tsx`) lists every metric, with or without a target ("Your metrics: log a number, see where you stand."). A row's name and value are one link to `/journal/metrics/[metricId]?from=home`; the round "+" (`aria-label="Log {name}"`) opens `MetricLogDialog` for that metric, which writes today's value (`today` from the profile time zone, passed down by `src/app/(app)/dashboard/page.tsx`) and refreshes the page. A row with a target shows `value of target unit` (`1 of at most 2 cups` for limits), a progress bar and a green/red colour; a row without one shows only the value and its date, and a metric with no value yet reads "No value yet" in neutral colours, never as a miss. The header count "N of M met" counts only rows with a target and is hidden when none has one. With no metrics at all there is no section; the way to a first one is "Track a number" in [When you're ready](#when-youre-ready). The dashboard no longer reads `metric_targets` or the old field-based metrics.

The single "Metric" chart section (`MetricDashboardWidget`) charts the last 180 days of the first metric that has a value in that window (otherwise the first metric) and links to that metric's page. The log dialog's "Open {name} ›" link also closes the dialog, because the dashboard keeps it mounted during client navigation.

### When you're ready

A section with nothing in it gets no card. `WhenReadySection` (`src/components/dashboard/WhenReadySection.tsx`) lists those sections at the end of the page, one line each, so a new user's dashboard shows the day's work rather than a row of empty cards:

| Line | Shows while | Opens |
| --- | --- | --- |
| Plan the week | This week has no Weekly Plan and one is offered (see [This week](#this-week)) | The Weekly Plan entry |
| Set a goal | There is no active goal | `GoalCreateDialog` |
| Track a number | There is no metric | `MetricCreateDialog` |

- A line goes as soon as its section has content, and the section appears at its usual place. After a first goal the page scrolls to it, because it appears further up. With no lines left the list is gone too.
- A section switched off in the settings is not offered here either.
- Quests has no line: the card shows only with a quest to claim or an own quest still running, and `/quests` is always in the "+" menu.
- Habits, Tasks, Today's Plan and Daily Reflection always keep their card.

`GoalCreateDialog` (`src/components/dashboard/GoalCreateDialog.tsx`) is `GoalEditorDialog` with the saving, shared with the "+" of the goals section. `?goal=new#goals` opens it from whichever of the two is on the page; closing it removes the parameter, so a refresh does not open it again.

### This week

`ThisWeekSection` (`src/components/dashboard/ThisWeekSection.tsx`) keeps the Weekly Plan in sight from Monday to Sunday: the theme of the week and, numbered below it, up to three outcomes. The dashboard reads them with `fetchWeeklyPlan` (`src/lib/weekly-plan.ts`) from the user's latest complete Weekly Plan entry for the week, in the profile timezone. A plan written on Sunday is for the week that starts the next day (`plannedWeekStart` in `src/lib/weekly-rituals.ts`), so a week's plan is dated from the Sunday before it to its Saturday. Which answers count is marked on the template's fields (`config.weeklyRole`, see [Data model](../backend/data-model.md)). Each answer shows as one line of at most 160 characters. Outcomes cannot be checked off here; clicking the section opens the entry.

- **No plan yet:** no card; "Plan the week" is a line in [When you're ready](#when-youre-ready) from Monday to Saturday, because the Weekly Plan prompt only opens on its configured weekday. On Sunday it is not offered (`weeklyPlanHref`): a plan written then is for the coming week and would not fill the section about the week that ends that night. With the Weekly Plan ritual switched off at `/admin/rituals` it is not offered either; an existing plan still shows.
- **Hidden:** when the template has no marked fields (for example before the migration ran), the entry has no marked answers, or a read failed. A failed read logs "Weekly plan could not be loaded".
- **Setting:** `this_week` in `DASHBOARD_SECTIONS`. While it is off, the plan is not read.

### Section headers with a figure

Habits and Tasks lead with their number (`SectionStatHeader` in `src/components/dashboard/SectionStatHeader.tsx`): the section's icon and title shrink to a small label, which is still the `SectionHeadingLink`, and below it the day's figure is the largest thing in the header, with its unit in smaller muted type. The "+" sits on the right, level with the number. While a section is empty it shows the label only, with no number and no "+".

- **Habits** shows each name on up to two lines. Its header reads "3 of 11 today", with one continuous orange bar under the header filling as habits are checked. It replaced the row of one dot per habit, which grew wider than the card as habits were added.
- **Tasks** reads "N due today", counting only tasks due today itself. Overdue tasks show as a red "N overdue" chip under the header. When nothing is due and the section falls back to undated tasks, the number is 0 and a "N without a date" chip says what is listed instead.

The other dashboard sections keep the older header: an icon in a round chip, the title, and a small count on the right.

### Ritual prompts

`DailyPlanPrompt`, `EveningReviewPrompt`, `WeeklyPlanPrompt` and `WeeklyReviewPrompt` (`src/components/dashboard/`) open as dialogs over the dashboard in their windows (configured at `/admin/rituals`). The daily plan (morning briefing) has a start time but no end, so it ends where the evening review's window begins (`isDailyPlanWindow` in `src/lib/rituals.ts`): a visit after that start, whether the first of the day or with the plan left open since the morning, gets only the evening review. With the evening review switched off, the briefing stays on offer all day. The weekly prompts show an icon tile, the title and description, "Not now" and the call to action. The looping icon bob and the text fade-in they used to have were removed because the motion distracted inside a dialog.

The morning briefing and the evening review are greeted by the avatar instead of an icon (`RitualGreetingScene` in `src/components/dashboard/RitualGreetingScene.tsx`). A small scene fills the top of the dialog out to its edges, and the hiker stands in it and says the dialog's title (the admin's ritual copy, e.g. "Welcome back, {name} 👋") in the same `SpeechBubble` as the dashboard hero. The title stays the dialog's accessible title; the scene and the hiker are decorative. In both dialogs the hiker faces you with its whole body in view, in everything it wears (cap, jacket, pack, shoes), both arms raised to greet you (`AvatarFigure`'s `greet` pose, 128px tall). In the morning it stands under a pale blue sky with the sun rising in a peach glow behind the hills; in the evening under a night sky with stars and a crescent moon, a little further left (at 58% of the width instead of 62%) so its hands stay clear of the campfire on its right. Both hands wave outward together three times from the shoulder after 0.3 s and then stay up (`.avatar-waving` in `globals.css`), with no movement under reduced motion. The hiker wears the user's gear (the dashboard passes `avatarState.equippedItems`); the admin preview at `/admin/rituals`, which passes none, shows the starter outfit. The band grows with the bubble, so a long title wraps. These two dialogs have no corner X, because the scene fills the corner; "Not now" or Escape closes them. The day summary under the evening review's text is unchanged.

### Habits

`HabitsSection` (`src/components/dashboard/HabitsSection.tsx`) lists today's habits, each checkable in place with the same XP and coin rewards as `/habits`. Habits still open come first and done ones after (`openHabitsFirst` in `src/lib/dashboard-habits.ts`); within each group the order is the user's own from `/habits`. The order follows the optimistic check-in state, so a habit slides below the open ones on the tap itself (a framer-motion layout animation, skipped when the system asks for reduced motion) and back up when unticked. The five-row preview therefore always starts with what is left to do. Ticking off the last open habit plays the "all habits done" wave over the visible rows and swaps the count for "All done today"; see [All habits done](./planning-tasks-habits.md#all-habits-done).

### Daily briefing

`DailyBriefingWidget` brings together:

- Today's habits and completion state.
- Relevant tasks.
- Journal templates and today's journal entries.
- Today's committed plan.
- Contextual quick actions.

The widget is shared dashboard wiring. When changing tasks, habits, planning, or journal data contracts, verify this component as an integration point.

### Today Plan summary

`TodayPlanSection` (`src/components/dashboard/TodayPlanSection.tsx`) lists today's blocks around the one running now. Its header counts "N blocks left"; once every block is over it says "No blocks left", or "N open" when linked tasks of past blocks are still open, and the body says "No more time blocks today" plus the open count. It never says "all done": past blocks are dimmed but only struck through, with "Done", when their linked task is completed, and a past block with an open task shows "Open". The linked tasks' completion is read on the dashboard server page (`plannedTaskIds` in `src/lib/day-plans.ts`, then one `tasks` query). "Edit plan" opens the plan editor. The complete editing ritual lives at `/plan?step=ritual`; see [Planning, tasks, habits, and routines](./planning-tasks-habits.md).

`TasksSection` marks a task that has a block in today's plan with "In plan", next to its due date ("Due Oct 30", "Overdue"). Its check-off is one `role="checkbox"` control named "Complete <title>".

### Daily Reflection

One question a day, and one step from reading it to answering it.

The prompts are authored in `src/lib/daily-reflection.ts` and walked one per calendar day, so the list's length is the rotation and the same date always yields the same question — on the dashboard, in the entry form it opens, and when the entry is read back later. That derivation is why the list is append-only: reordering it rewrites what older reflections appear to have asked.

The answer is written through the normal journal entry form against the `Daily Reflection` system template, seeded by `supabase/migrations/20260911120000_create_daily_reflection_template.sql` and referenced by a fixed id rather than by name. Reflections therefore earn XP, count towards the streak, and can be marked as insights like every other entry. Once today's reflection exists the section links to it instead of starting a second one.

The section is in the visibility registry as `reflection`, so it can be turned off in settings like the others.

### Admin-only dashboard additions

Trusted or route-allowlisted admins may also see:

- Active goals.
- Habit routines.
- Learning/knowledge summaries.
- Admin-specific quick actions.

These additions must not make admin data queryable by normal users.

## Avatar

The avatar is the smiling hiker from onboarding, dressed in the gear bought with coins (`src/components/profile/AvatarFigure.tsx`, catalog in `src/lib/avatar.ts`). One drawing in a 40 x 64 space serves every place it appears:

- `AvatarFigure`: the whole hiker. Standing still (the profile's picker, `AvatarPicker`) it stands mid-stride with its arms and legs a little apart; `pose="wave"` (not used by a screen at the moment) raises the near arm beside the head, with a layer that `.avatar-waving` waves; `pose="greet"` (the morning briefing and the evening review) is the view from the front (`FrontHiker`): both arms raised, each with a layer that `.avatar-waving` waves outward, two legs side by side and every item worn; `pose="hello"` (the evening recap) is the same view with only one arm raised. It is built from the side view's own arms, sleeves, legs, shoes (narrowed, toe to the viewer), jacket and head; items that look different from the front carry `facing` art in `ITEM_ART` (the trail cap's brim as a band over the forehead, each pack showing its sides behind the body and its straps on the chest, with a chest strap on the bigger two and a hip belt on the expedition pack); `pose="working"` (the dashboard's office scene) sits it at work instead, arms reaching forward with a layer each that `.hero-typing` taps, legs straight and eyes lowered; `pose="rest"` (a Break) drops it 8 units onto a seat with its legs angled forward and a steaming cup in the near hand; `pose="jog"` (Exercise) leans it forward in a long stride; with `walking` (dashboard hero, onboarding) the limbs swing instead and every pose but `jog` is ignored (a walking jog swings wider and faster, `.trail-jogger`), and with `decorative` it is hidden from assistive technology like the scene around it. Otherwise it is an image named "Your avatar".
- `AvatarHead`: the head with its hair, or with the worn hat, without a body, for the bottom bar's Profile tab.
- `AvatarItemArt`: one item on a faint hiker, zoomed to its slot, for the picker's buttons; an item without art shows its emoji.

Each of the 12 items keeps a literal colour so it stays recognisable in every theme; trousers are literal too, skin and hair come from the [look](#look), and the shirt takes the text colour (`text-primary` dresses it in the theme's accent). Hats sit on the head and replace the hair above the brim; jackets go over the shirt, the Rain Jacket and the Down Jacket with long sleeves inside each arm; packs hang behind the back with a strap over the chest; shoes sit inside each leg, so sleeves and shoes move with the limbs. Nothing worn: hair, the shirt and plain dark feet. An equipped id without art is drawn as nothing worn.

### Look

Users choose what the avatar looks like: one of six skin tones, eight hairstyles (Short, Curly, Afro, Bob, Long, Ponytail, Bun, No hair) and six hair colours (`src/lib/avatar-look.ts`). It is free, and there is no question about gender. It is chosen in [onboarding](#onboarding) and changed with "Change look" under the avatar on `/profile` (`AvatarLookDialog`), which previews the avatar without its hat so the hair can be seen. Both use `AvatarLookPicker`, which draws each hairstyle on a head in the chosen colours.

The look is stored as `look` (`{ skin, hair, hairColor }`, ids) in `avatar_states.equipped_items`, next to the gear. `EquippedItems` in `src/lib/avatar.ts` is the type of both, so every place that draws the avatar gets the look with the gear, and no migration is needed. Gear and look are written as one object: `equipAvatarItem` and `saveAvatarLook` each pass on what they do not change. `parseAvatarLook` replaces a missing or unknown part with the default, the hiker as it was drawn before (light skin, short brown hair).

The hairstyles are drawn in `src/components/profile/avatar-hair.tsx`, once for the side and the front, because the head looks the same from both. A style can bring its own art for under a hat (Curly, Afro, Bob, Long and Ponytail show below the brim) and under the Winter Hood (only Long). A new style needs an entry in `HAIR_STYLES` and one in `HAIR_ART`. Ids are stored, so never reuse one. The shop's thumbnails keep the default look, and the marketing pages show the default hiker.

### Profile hero

`/profile` opens with `ProfileHero` (`src/components/profile/ProfileHero.tsx`), one card:

- The dashboard's landscape (`DashboardHeroScene`), fully grown and standing still, with the username and the avatar in the `greet` pose. Gear equipped and a look saved in the picker below show here at once, because the avatar reads the equipped items from `user-store`.
- The level, the XP left to the next one and a `LevelBar`.
- Streak, best streak (never below the current streak) and member since.

It shows no coins (they are in the top bar and in the picker) and no City tier, because the City is hidden from users.

## Quick actions

The center navigation action opens shortcuts to common creation flows. The dashboard also recognizes query-string shortcuts:

```text
/dashboard?quick=task
/dashboard?quick=habit
/dashboard?quick=plan
/dashboard?quick=goal
/dashboard?quick=routine
```

`plan` redirects to the immersive planner. `task` and `habit` redirect to `/tasks?new=1` and `/habits?new=1`, which open the create form straight away, as the sheet's "Task" and "Habit" entries do. The form's `?new=1` is removed from the address once it closes (`history.replaceState`), so a reload does not reopen it. Goals are open to every user; routine actions are admin-only in the current product.

The sheet's "Metric" entry (after "Habit", `LineChart` icon, "Track a number over time — weight, steps, sleep…") goes to `/journal/metrics?new=1`, which opens the create-metric dialog straight away (`MetricCreateLauncher`); like `?new=1` on tasks and habits, it is removed from the address once the dialog closes.

Trusted/route-allowlisted admins additionally see a "LifeQuest Labs" entry at the top of the quick action sheet linking to `/admin`. The standard bottom navigation has no persistent admin entry point, so this is currently the only in-app way to reach the admin workspace on mobile without typing the URL.

## Feedback

`FeedbackDialog` (`src/components/feedback/FeedbackDialog.tsx`) is reachable from the dashboard footer and the `/profile` header. It asks for a kind ("Something is not working", "An idea", "Something else") and a message of up to 2000 characters, and inserts one row into `beta_feedback` with the page path it was sent from (no query string; `src/lib/feedback.ts`). The send button is locked while sending, the text stays in the form when sending fails, and the error is shown under the field. Admins read the latest entries on `/admin/tools`. The table comes from `supabase/migrations/20261025120000_beta_feedback_and_activation.sql`; until that migration is applied, sending shows the failure message.

## Navigation


The standard mobile navigation contains:

1. Home.
2. Journal.
3. Quick action.
4. Library (`/learn`). The tab, the quick action sheet entry and the page title all say "Library" (they used to say Library, Learn and "Lifequest Academy"). It stays highlighted on the pages below it, such as `/learn/tools`.
5. Profile (`/profile`), drawn as the player's own head with the equipped hat, or hair without one (`AvatarHead`) rather than a generic icon; a ring around the head marks the active tab. It was labelled "Avatar" while the page said "Profile"; both say Profile now, and the page description names the avatar, progress and account. Settings has no tab of its own: it opens from the Settings button on `/profile`, and the Profile tab stays highlighted on `/settings`.

The top bar (level, XP, coins, streak) sits above the page on the same routes. The standard shell is hidden on immersive workflows, including Today Plan, journal entry forms (not the page that shows a saved entry), routine execution, and admin pages. This prevents competing navigation while the user is completing a focused flow.

## Settings

`/settings` supports:

- Profile name.
- Profile timezone (same grouped, runtime-derived picker as onboarding).
- What you want help with ([Personalization](./personalization.md)).
- Trail, white, system, or dark appearance. A device without a choice shows Trail, whatever its own light or dark setting.
- Check-off sounds, on or off for this device (`src/components/settings/SoundsCard.tsx`, [Ticking off](./planning-tasks-habits.md#ticking-off)).
- AI assistant consent.
- Routine management where authorized.
- Sign-out.
- Permanent account deletion.

Account deletion requires the user to enter the authenticated email and is completed by a server-only endpoint. See [Authentication, authorization, and privacy](../backend/auth-security.md).

## Refresh contract

Client mutations use one or both of:

- `router.refresh()` to re-run Server Components.
- The `lifequest-data-updated` browser event to notify listening widgets.

New dashboard-connected mutations should follow this contract. Do not rely only on changing the Zustand store, because a refresh or new session must reconstruct the same state from Supabase.

## Experimental routes

`/dashboard2` is an alternate dashboard retained for product exploration. It is not the canonical dashboard and may diverge from `/dashboard`.

