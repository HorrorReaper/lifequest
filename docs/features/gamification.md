# Gamification, quests, learning, and city

## Progression model

LifeQuest turns meaningful actions into visible progression through:

- XP and levels.
- Current and best streaks.
- Coins, earned from habits, challenges, lessons and quests, spent on avatar gear, and staked on tasks ([Task bets](./planning-tasks-habits.md#task-bets): up to 20 coins that a task gets done by its due date, twice back if it does). Bets are the one place coins can be lost, and only on the user's own choice.
- Quests and challenge programs.
- Lessons.
- A buildable virtual city.

Progression is a feedback layer over useful behavior, not a replacement for the underlying journal, task, habit, or plan data.

## Levels

The cumulative XP threshold for a level is:

```text
round(25 × level² + 25 × level)
```

`src/lib/gamification.ts` contains the level helpers. UI code should use the shared helpers rather than reimplementing thresholds. Level 1 runs from 0 to 149 XP: `getXpProgress` counts it from 0, not from the formula's 50, so the bar moves with the first XP.

The level-up overlay (`src/components/ui/level-up-overlay.tsx`) says "You reached level N". City tiers belong to the hidden City and are not shown in the app. They are:

| Level | Tier |
| --- | --- |
| 1–5 | Village |
| 6–10 | Town |
| 11–20 | City |
| 21–35 | Metropolis |
| 36+ | Capital |

## Skill categories

XP can optionally be tagged into one of six categories: Physical Health, Mental Health, Focus, Learning, Relationships, Career (`SkillCategory`/`SKILL_CATEGORIES` in `src/lib/skill-categories.ts`). This is a fresh taxonomy, not a reuse of `goals.category`.

- A habit or custom quest can carry an optional `skill_category`, set via a toggleable chip picker in the habit editor and the quest creation form. Tapping a selected chip again clears it back to untagged.
- Quest ideas added from the built-in picker (`src/lib/quest-ideas.ts`) arrive pre-tagged: each of the six quest-idea categories maps onto exactly one skill category (e.g. "Health & Fitness" → `physical_health`, "Money & Career" → `career`).
- When an XP event is inserted for a tagged habit or quest, its `skill_category` is copied onto the `xp_events` row. Journal entries, tasks, system quests, and challenge programs are not tagged and never populate this column.
- Per-category totals are summed from `xp_events` on read (`fetchSkillXpTotals`) and run through the same `getLevel`/`getXpProgress` helpers as the global level, just scoped to that category's XP. A category with zero XP still renders at level 1/0% rather than being hidden.

## Habit check-in XP

Checking a habit for the day awards XP and coins — the only reward path habits have. Unchecking claws the same amounts back.

- Base 10 XP, scaled by a streak multiplier: `min(2.0, 1 + currentStreak * 0.02)`, rounded to the nearest integer (10 XP at streak 0, 12 at streak 10, 15 at streak 25, capped at 20 from streak 50 on). `currentStreak` includes the day just checked.
- Flat +3 coins, not streak-scaled.
- One grant per `(habit, date)`: a database-level unique index prevents a double grant, and toggling on/off repeatedly nets to zero rather than farming XP.
- If the habit carries a `skill_category`, the XP event is tagged with it.

See [Data model](../backend/data-model.md) for the `check_in_habit_reward`/`undo_habit_check_in_reward` RPC contract, and [Today planning, tasks, habits, and routines](./planning-tasks-habits.md) for how this fits into the habit manager's check-in flow.

## Streaks

Journal completion is the primary streak driver; a saved daily plan counts too ([Today Plan · Streak](./planning-tasks-habits.md#xp-and-streak)). The profile stores current and best streak values, while `streak_history` supports historical display. `last_journal_date` is the last day that counted, whether through an entry or a plan.

Outside the general entry form (`entry-form.tsx`, which keeps its own copy of these steps), a day is counted through `recordStreakDay` in `src/lib/streak-day.ts`, used by the dashboard's reflection (`saveReflectionEntry`) and the daily planner.

The journal pipeline handles:

- Same-day completion without incrementing twice.
- Consecutive-day increment.
- Streak reset or freeze behavior after a missed day.
- Configured milestone rewards: 10, 25, 50, 100, 200 and 500 XP on reaching a 2-, 5-, 7-, 14-, 30- and 100-day streak (`STREAK_MILESTONES`), paid whether or not the day is the user's [streak goal](#streak-goal), recorded as a `streak_bonus` XP event. `streakMilestoneBonus` in `src/lib/streak.ts` takes the whole transition and pays nothing for a `same_day` entry, so further entries on the day a milestone was reached do not grant it again.

Because the journal side effects are sequential, streak and XP changes should be tested together whenever the submission pipeline changes.

### Displayed streak

`profiles.current_streak` only changes when an entry or a daily plan is saved, so after a missed day it still holds the old length until the next entry resets it. Every screen that shows the current journaling streak therefore reads it through `displayedStreak` in `src/lib/streak.ts` (`streakFromProfile` for a profile row, with "today" in the profile timezone). It applies the same rules as `resolveStreak`: a streak the next entry would continue (an entry today or yesterday, or one missed day while a freeze is left) is shown as stored, and one the next entry would reset is shown as 0. The stored value is not written back; the next entry still resets and archives it as before.

The profile is the only source of the streak. The top bar (`fetchShellStats` in `src/lib/shell-stats.ts`) and `/profile` read it from the profile row they already load; `/analytics` and the city's journal rewards use `fetchProfileStreak` in `src/lib/profile-streak.ts`, which also returns `best_streak`. `/analytics` used to recount both values from `journal_entries` (`calculateStreaks`, removed), using `created_at` in the browser timezone and no freezes, so it could disagree with the top bar.

### Streak celebration

Day one and the day a [streak goal](#streak-goal) is reached are celebrated on the streak trail. Every other day that grows the streak raises a full-screen celebration (`StreakOverlay` in `src/components/ui/streak-overlay.tsx`, built on the shared `CelebrationOverlay` with its orange `streak` tone, the colour of the top bar's flame). The ring holds a flame that grows and the streak flipping from its old value to its new one; the title is the new length ("3 days"). The subtitle names the way to the goal while one is ahead ("2 days to your flag"), otherwise to the next milestone ("2 days to your 5-day bonus"), the bonus on a milestone day ("+50 XP streak bonus"), or "Keep the flame alive." past the last milestone, prefixed with "Streak freeze used" when a freeze bridged the day. It closes on a tap or after 4 seconds; under reduced motion it leaves out the burst and the pulse and shows the new value straight away.

A further entry the same day is not celebrated. A first entry and a reset both count from 0 to 1, so starting over looks like starting and nothing mentions the streak that broke. `streakCelebration` in `src/lib/streak.ts` makes that decision from the transition, and `streakMoment` in `src/lib/streak-goal.ts` picks the celebration; the entry form (`src/components/journal/entry-form.tsx`), the dashboard's reflection (`saveReflectionEntry` in `src/lib/reflection-entry.ts`, used by `ReflectionSection`) and the daily planner's final save (`recordStreakDay`, in `TodayPlanner`) pass its result to `notifyStreakExtended` in the user store. After a plan the overlay opens on the page the planner returns to, usually the dashboard. The overlay waits while a challenge-day celebration is open, and a level-up raised by the same save waits until the streak celebration is closed. After a journal entry, the journal's completion page waits until these celebrations are closed and only then plays its own animation (see [Journal and insights](./journal.md#completion-page)).

### Streak goal

A user can head for a stop a few days ahead. It is a direction, not a contract: missing it costs nothing and is never mentioned.

`StreakTrailOverlay` (`src/components/streak/StreakTrailOverlay.tsx`, mounted once in the `(app)` layout) is a full-screen dialog on phones and a card on wider screens. It opens

- on **day one** (a first entry or plan, or the first after a broken streak): the hiker in front of the sunrise, "Day 1", and the coming week as stones on the path, today first;
- on the day the **goal is reached**: the hiker next to the flag, "5 days", "You reached your flag. +25 XP";
- **by hand**, from the flame in the top bar (a button while a streak is running) or from the dashboard's goal row.

"Pick my first goal" or "Pick the next stop" leads to the mountain. Its stops are the next four milestones above the current streak (`streakStops`); with fewer left, the lower bends stay empty and the furthest stop is the summit. A tap puts the flag there and lights the way up to it; "Plant my flag" saves. After that the trail shows "Day 3 of 5", "Move the flag" and, from there, "Remove my flag". A failed save keeps the trail open with a message.

"Not now" and Escape close it. On day one they also clear a goal left over from the streak that broke; if the user does go on, that old goal is preselected. A click next to the card does nothing, so day one is not skipped by accident.

The goal is a bare streak length, `user_personalization.streak_goal` (`supabase/migrations/20261231120000_streak_goal.sql`), read and written in `src/lib/personalization.ts`. Whether it is still ahead follows from the streak (`activeStreakGoal`), so nothing has to be updated when it is reached or the streak breaks. `fetchShellStats` loads it into the user store. `notifyStreakExtended` keeps the goal of that moment in `pendingStreakGoal`, because picking the next goal inside the celebration must not change what is being celebrated. A failed read, or a missing column, counts as "no goal".

While a goal is ahead, the dashboard shows `StreakGoalRow` under the hero: "Day 3 of 5", a bar that ends at the flag, and the XP waiting there. Without one it shows nothing.

The scenes are drawn in `StreakScenes.tsx` (in the shared `src/components/scene/SceneBox.tsx`) with their own colours for light and dark (`streak-trail.module.css`); the path, the places of the stops and the footsteps are in `trail-path.ts`. On small screens the stops drop their second line. Under reduced motion everything stands still.

## Quests

`/quests` combines several quest types:

### Default system quests

Nine built-in quest definitions derive completion from existing application data such as:

- Journal entries.
- Streak.
- Level.
- Buildings.

The two City quests (`first_building`, `buildings_5`) are marked `retired` in `src/lib/quests.ts` because the City is hidden: they are only listed for users who already claimed them.

### Custom quests

Users create one-time goals and mark them complete. Reward completion is routed through database functions designed to prevent repeated claims. Something done every day for a while is a challenge, not a quest: the former "daily challenge" quest type was folded into personal challenges (below) by `20260930140000_personal_challenges.sql`.

### Challenge programs

Programs live at `/challenges` (overview) and `/challenges/[id]` (detail), and an active one shows as a card on the dashboard (section `challenge`, only while one runs). There are two kinds, sharing every table, RPC and page:

- **Shared challenges**, authored by admins in the Challenge Lab. Every published one is available to every user.
- **Personal challenges** ("X days of Y"), created by a user for themselves on `/challenges` via `create_personal_challenge` (the form, `CreateChallengeForm`, is currently hidden on that page; existing personal challenges still show and run): one manual day repeated N times, started today, `is_personal = true`. They are never published, and RLS hides them from everyone but the owner, admins included; a trigger stops the admin editor (a definer RPC) from changing them. Rewards are fixed server-side at 10 XP and 5 coins per day. Owners can restart or delete them (`delete_personal_challenge`); at most 10 can run at once.

- **One day per calendar day.** Sequential programs wait when a day is missed; strict programs require an unbroken run and offer a restart.
- **Completion rules.** Each day is either manual (ticked off, optional reflection note), a reflection day, or automatic. Automatic rules are evaluated in SQL (`challenge_rule_count`), never trusted from the client: `complete_challenge_program_day` refuses an automatic day whose rule is not met, and `sync_challenge_progress` completes the ones that are. The sync runs whenever a challenge surface loads and on "Check progress". "State" rules (`habits_active`, `goals_active`) look at what exists now; "activity" rules count from the day the step unlocked. "Created" rules (`habits_created`, `goals_created`) need something new since the day unlocked. The vocabulary (labels, units, default deep links) is `src/lib/challenge-rules.ts` and must stay in step with the check constraint in `20261001130000_reconcile_challenge_engine.sql`.
- **Reflection days** (from the challenge engine). The day's `reflection_prompt` is answered in the Challenge Reflection journal template (`CHALLENGE_REFLECTION_TEMPLATE_ID`). The day's button opens `/journal/new/<template>?challenge=<id>`, which shows the question above the form and offers "Back to the challenge" once saved; the next sync completes the day and links the entry (`challenge_day_progress.journal_entry_id`, one entry per day), and the day list links to it. Only an entry with a written answer counts.
- **Cover images.** A challenge (`cover_image_url`) and each day (`image_url`) can have an image, shown like the article covers on `/learn`: on the `/challenges` cards (`ChallengeCard`), as a banner on the detail page, above today's step in `ChallengeTodayPanel`, as the background of the dashboard card (the day's image, else the cover), as thumbnails in the day list, and on the public landing page, where the cover is also the link preview (Open Graph). `ChallengeCover` renders the image with `next/image`, or a drawn placeholder with a symbol for the day's rule when none is set, so challenges without pictures still look finished. Any direct https image link is accepted (`src/lib/challenge-images.ts`; the check constraints in `20261004120000_challenge_images.sql` pin the same shape: https, a host, a path, no whitespace or credentials, at most 500 characters). Hosts in `next.config.ts` (`OPTIMIZED_IMAGE_HOSTS`, today `images.unsplash.com`) go through the Next.js image optimizer; any other host is rendered `unoptimized` with `referrerPolicy="no-referrer"`, so the browser loads the file directly and the server never fetches it. Listing every host in `next.config.ts` instead would turn `/_next/image` into an open image proxy for anyone. Personal challenges have no images.
- **Stopping.** Any running challenge can be stopped (`abandon_challenge_program`); progress stays and it can be started again. Several challenges, shared and personal, can run at once; each challenge has at most one active run per user.
- **Two designs, one system.** `20260922120000_challenge_engine.sql` (on production) and the v2 migrations were written in parallel. `20261001130000_reconcile_challenge_engine.sql` folds the engine's `completion_rule` jsonb into the v2 columns and drops it, keeps one `complete_challenge_program_day(p_enrollment_id, p_note, p_journal_entry_id)`, and replaces "one active challenge per user" with one active run per challenge.
- **Toolbox days.** The `tool_entries` rule ("Uses a tool N times") turns a toolbox tool into a challenge step, e.g. "Write down your vision" (Vision). Saving a new entry or reworking an existing one both count (`20261001120000_tool_rule_counts_edits.sql`). The day's button carries `?challenge=<template id>` (`withChallengeReturn`); the tool page then shows which step it belongs to, runs the sync as soon as the tool saves (`ToolChallengeRunner`, via the tools' `onUsed`) and leads back to the challenge. The parameter is ignored unless the user has an active enrollment in that challenge.
- **Rewards.** XP and coins for finishing the whole program, granted atomically by the completion RPC.
- **Dashboard card.** `ChallengeDashboardCard` is one 144px link: the day's image (else the challenge cover, else the drawn placeholder) under a dark gradient, with the challenge title, today's step and a "Day N / total" pill on top. Tapping it opens today's step directly, the same target as the detail page's main button (`resolveDayAction`, with `withChallengeReturn` for tool and journal days); a day without a target opens `/challenges/[id]`. Instructions, automatic progress and the manual "Mark day as done" button are only on the detail page; the dashboard re-runs the sync on every load, so it needs no "Check progress" button. When today's day is done, the strict run was broken, or the challenge is finished, the card says so and opens the challenge.
- **Goal days.** The goals rules (`goals_active`, `goals_created`) default to `GOAL_FORM_HREF` (`/dashboard?goal=new#goals`, `src/lib/goals.ts`): goals have no page of their own, so the link opens the goal form in the dashboard's goals section and scrolls to it (without an active goal: to "Set a goal" in [When you're ready](./core-app.md#when-youre-ready)), even when the user has hidden that section.
- **Day celebration.** Finishing a day raises a full-screen celebration in the style of the level-up (`ChallengeDayOverlay`, built on the shared `CelebrationOverlay` in `src/components/ui/celebration-overlay.tsx`): the day number in the ring, the challenge title and "N of M days"; on the last day a trophy, "Challenge complete!" and the XP and coin rewards when known. It closes on a tap or after 4 seconds, and leaves out the particles and the looping pulse under reduced motion. It is raised through `notifyChallengeDay` in the user store from every place a day can be completed: "Mark day as done" and "Check progress" in `ChallengeTodayPanel`, a tool saved from a challenge day (`ToolChallengeRunner`, which has no rewards to name), and the sync that runs when the dashboard, `/challenges` or `/challenges/[id]` loads (`ChallengeCompletionNotifier` with `challengeCelebrationsFrom`, which picks the rows with `completed_now`). A server-detected day is celebrated once per tab (remembered in `sessionStorage`), since back/forward navigation can replay the render that completed it. A level-up raised at the same time waits until the challenge celebration is closed.
- **Public landing page and funnel.** A published program with a slug has `/challenge/<slug>`. Its "Start" goes through `/challenge/<slug>/join`; a signed-out visitor gets a `lifequest-challenge-intent` cookie and sign-up, and after onboarding the middleware redirects the first `/dashboard` visit through the join route, which starts the challenge and clears the cookie. The start button ignores `NEXT_PUBLIC_IS_MVP`: a challenge link always leads to sign-up.

Challenge surfaces derive "today" from the profile timezone on the server (falling back to `Europe/Berlin`, as the RPCs do) and pass it down as a date key; `getProgramDayState` and `getChallengeView` in `src/lib/challenges.ts` take the day as an argument for exactly this reason — never read it from the browser.

## Reward integrity

Reward claims use Supabase RPCs where double claiming would be costly:

- System quest reward claim.
- Custom quest completion.
- Challenge program day and program completion.
- Lesson completion.

The RPC should remain the final authority even when the client disables a button after the first click.

## Learning library

`/learn` is a static lesson catalog backed by `src/lib/lessons.ts`. Each lesson has content and completion criteria. `/learn/[lessonId]` presents the reader and quiz.

Successful completion calls an atomic reward RPC (`complete_lesson_reward`) that records the completion and awards XP/coins once. The function lists every lesson id with its reward and refuses any other, so **a new lesson in `LESSONS` needs a migration that adds it there**; `src/lib/lessons.test.ts` compares the two. When a passed quiz cannot be saved, the reader says so and offers "Save again", which repeats only the saving, not the questions.

Journal-derived learnings are a separate concept. They live in journal insights/the learning library and represent the user's own knowledge rather than authored lessons.

## City

`/city` renders a 10×10 grid where the user places unlocked buildings.

### Building catalog

Buildings are organized into:

- Residential.
- Commercial.
- Nature.
- Civic.
- Landmark.

Each building has unlock requirements and a coin cost. Building unlocks are based on XP thresholds. The profile's total XP is the progression source; `city_states` stores city-specific state such as coins and claimed journal-entry reward IDs.

### Journal rewards

Eligible unclaimed journal entries can yield city rewards. A base reward is multiplied by the active streak, capped at a 2.5× multiplier for a 30-day streak. The streak is the displayed journaling streak from the profile (see [Displayed streak](#displayed-streak)), so a broken streak gives no multiplier.

The reward claimer prevents the same entry from being claimed again by storing claimed entry IDs.

### Placement

The building picker shows unlocked and affordable options. The grid stores user placements. Building placement and the related coin deduction are currently separate browser writes, so a future hardening pass should move them into one database function.

## Analytics

`/analytics` shows journal-derived stats (mood trend, template usage, activity heatmap), the current and best streak from the profile (see [Displayed streak](#displayed-streak)), across Overview/Mood/Activity tabs, plus a Skills tab (`SkillLevels`) rendering the six per-category level bars described above.

## Implementation locations

- `src/lib/gamification.ts`
- `src/lib/skill-categories.ts`
- `src/lib/habit-xp.ts`
- `src/lib/quests.ts`
- `src/lib/challenges.ts`, `src/lib/challenge-programs.ts`, `src/lib/challenge-rules.ts`
- `src/lib/lessons.ts`
- `src/lib/city.ts`
- `src/lib/city/`
- `src/components/quests/`
- `src/components/challenges/`
- `src/components/learn/`
- `src/components/city/`
- `src/components/analytics/SkillLevels.tsx`

There are currently two city helper locations (`src/lib/city.ts` and `src/lib/city/city.ts`). Confirm which import a screen uses before changing catalog or tier behavior.

