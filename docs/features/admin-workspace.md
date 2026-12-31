# Admin workspace

## Purpose

LifeQuest Labs under `/admin` is Patrick's private feature laboratory. It allows deeper experiments without making them part of the journaling MVP for normal users.

The admin workspace:

- Uses a separate responsive shell.
- Does not show the standard bottom navigation.
- Awards XP only for completed focus sessions (see [Focus sessions](#focus-sessions)); no other admin work awards XP, and nothing here awards coins.
- Keeps workouts and nutrition private.
- Hosts the knowledge and project experiments.

## Access model

The Next.js admin layout calls `isAdminUser`. It accepts either:

- A trusted Supabase Auth claim: `app_metadata.role = admin`.
- A server-only email or user-ID allowlist.

The database and nutrition APIs are intentionally stricter. Their RLS/RPC checks require the trusted app-metadata role. A route-allowlisted user may therefore enter the shell but still see permission errors for protected data.

The shell warns when the session lacks the trusted claim. See [Authentication and security](../backend/auth-security.md).

## Navigation

The admin shell groups work into:

| Section | Route | Purpose |
| --- | --- | --- |
| Work | `/admin/work` | Today, existing Tasks and Daily Planner, project boards and links to focus/Knowledge |
| Productivity | `/admin/productivity` | Tasks, priorities, focus, habits, goals, routines, plan |
| Training | `/admin/workouts` | Exercise, routine, workout, history, analytics |
| Nutrition | `/admin/nutrition` | Food diary and food system |
| Challenges | `/admin/challenges` | Challenge authoring |
| Knowledge | `/admin/notes` | Markdown notes and linked knowledge |
| Projects | `/admin/projects` | Outcomes, project tasks, milestones |
| Tools | `/admin/tools` | Signups over time, and development/test controls |

On desktop this is a sidebar. On mobile it becomes a compact horizontal navigation pattern.

## Work

Work is the shared entry point for the existing work tools. Its first release adds:

- `/admin/work`: today's existing `day_plans` blocks and a compact view of existing tasks.
- `/admin/work/tasks`: the same `TaskList`/`TaskManager` as `/tasks`, optionally filtered by `?project=<id>`. New tasks inherit the selected project. Completing tasks in this admin surface does not award task XP.
- `/admin/work/plan`: the same server-loaded `TodayPlanScreen` and `TodayPlanner` as `/plan`, embedded in the admin shell. Saving or closing returns to Work. The same draft key and `upsertDayPlan` persist the same plan.
- `/admin/work/projects`: the existing `ProjectsHub`, with links to manage the selected project's tasks and open the Daily Planner.
- `/admin/work/calendar`: a reusable month/week calendar over existing `day_plans.blocks` and task due dates. It shows selected-day details and opens the existing Daily Planner for today. The view does not create another plan record or edit future days.

There are no new tables, separate task records or separate Work planning blocks.
Tasks retain their existing ownership and visibility, including visibility in the
same user's public Tasks page. Work is an admin entry point, not a new private-data
classification. New private-only data remains a later phase requiring explicit policies.

Existing Productivity, Projects, Knowledge and public Tasks/Plan routes remain
available. Focus and Knowledge open their existing admin screens. Extension capture,
workspaces, whiteboards, external calendar sync and import are not part of this release.

Work checks server-side admin access, including preview-as-user mode, before loading
data. Profile timezone controls its day and timeline clock. Failed planner reads
are shown as errors rather than offered as an empty plan that could replace saved work.

## Productivity Hub

`ProductivityHub` combines admin-oriented operations:

- Task management.
- Up to three daily priorities.
- Focus sessions/timer.
- Habits and routines.
- Goals and AI-assisted quest suggestions.
- Day-plan summary.
- Weekly focus statistics.

The public `/tasks`, `/habits`, and `/plan` pages remain the user-facing focused managers.

## Challenge Lab

`ChallengeLab` lets an admin:

- Create or edit challenges (title, tagline, description, schedule, rewards).
- Define ordered days, each with a completion rule: manual, a reflection day (the user answers the day's question in the journal), or detected automatically from app activity (habits active or newly created, habit check-ins, journal entries of any or one template, day plans, tasks created/completed, goals active or newly created, learnings, tool use), with a target N.
- Give each day a button (app path + label); rules have sensible defaults.
- Give a challenge a slug, which makes a public landing page at `/challenge/<slug>` once published.
- Add a cover image to the challenge and an image to each day (`ChallengeImageField`): any direct https link to an image, previewed as you type and flagged at once if it cannot be shown. Links from `images.unsplash.com` are resized by the image optimizer; others are loaded as they are, which the field says. Without an image, the app draws a placeholder. The draft of "14 Days to Unfuck Your Life" ships without images.
- Publish or unpublish. Published challenges are available to every user at `/challenges`.
- See how many people are in a challenge. Once someone joined, texts, rules and links can still be edited (changes apply immediately) but the number of days is frozen.
- Load the first draft of "14 Days to Unfuck Your Life" (button in the sidebar): all 14 days written, with rules and buttons, unpublished. The text is in `docs/notes/challenge-14-days-to-unfuck-your-life.md`. Days carrying the placeholder "To be written." can be saved as a draft but never published.
- Use any toolbox tool as a day: rule "Uses a tool N times" plus the tool. Its button opens the tool, which leads back to the challenge once saved.
- Delete challenges nobody joined.

Saving uses `admin_save_challenge_template`. User execution happens on `/challenges` and the dashboard.

## Focus sessions

Focus sessions are started from the Productivity Hub and run either inline or
on the chromeless `/admin/productivity/focus` screen. The same timer is also available to all signed-in users from Library → Toolbox → Focus Timer. Both entries share the user's active `focus_sessions` row, through `start_focus_session` and `finish_focus_session`. The admin timer returns to Productivity; the Library timer returns to its Toolbox setup.

### XP

A **completed** session awards **one XP per whole minute up to the planned duration**,
via the server-timed `finish_focus_session` RPC. This is the single exception to the rule that admin
work earns nothing.

The rule defends itself against farming without needing a separate guard:
"completed" only means the Complete button was pressed, not that the planned
time was served, so a session ended immediately is worth zero minutes and
writes nothing at all. Cancelled sessions never pay.

The award is idempotent on `(source_type, source_id) = ('focus_session', session.id)`
in `xp_events`, with a session lock, so a retry or a double-tapped Complete cannot pay twice. Closure, ledger insertion and profile increment are atomic: a failed write leaves the session active for retry.

### Ending a session

Both end paths check the RPC error before navigating. This matters more
than it looks: `focus_sessions_one_active_per_user` is a partial unique index
on `status = 'active'`, so a silently failed end strands an active row that
then blocks every future session.

### Today's analytics

`FocusAnalytics` renders focused minutes, XP earned, adherence
(served against planned) and a per-task breakdown, all derived by the pure
`summarizeFocusDay`. Only completed sessions count towards focused time;
cancelled ones are reported separately rather than hidden, and a session still
running is left out of the totals.

## Contextual AI assistant

The chatbot is visible only to admins on non-immersive authenticated pages. It requires:

- `OPENROUTER_API_KEY`.
- Admin route authorization.
- `ai_assistant_enabled=true`.
- A non-null `ai_consent_at` on the user's profile.

It can answer using task, habit, and journal context and can request supported actions such as creating/completing a task or habit. The server validates and executes recognized actions; model output is never granted direct database access.

## Registered-user count

`AdminShell` shows the registered-user count and the waitlist size side by side, both returned by `admin_app_stats`. The function requires the trusted admin claim; allowlisting a route alone is insufficient, and an allowlist-only admin sees `-`.

`/admin/tools` opens with a Signups card: new waitlist entries and new accounts per UTC day over 30 days, 90 days or a year (`?range=`), shown per day or cumulative, with a table view. The counts come from `admin_signup_series(p_since)`; gap-filling and the cumulative baseline are in `src/lib/signup-analytics.ts`. Both functions are `security definer` and return counts only, so admins never need a select policy on the waitlist's email addresses.

Below it, the Landing page traffic card (`src/components/admin/LandingTraffic.tsx`) shows anonymous visits to `/` for the same range: visitors and page views per day, CTA clicks, the visit → waitlist funnel, and top referrers, UTM sources, campaigns, devices and CTAs. Both cards switch range with `src/components/admin/AdminRangeNav.tsx`. See [Landing-page traffic](landing-traffic.md).

The "Animation and store tests" card (`src/components/dev/AdminTestingTools.tsx`) raises the celebration overlays from the client store without saving anything: the level-up overlay, and the streak trail for day one and for a reached goal, the streak overlay for a 2 → 3 day extension and for reaching the 7-day milestone. "Clear overlay state" closes both. The streak trail is the real one: planting or skipping the flag there saves the goal of the admin's own account.

## Feature isolation rules

The Contacts workspace under `/admin/contacts` manages owned profiles, explicit relationships, important dates and existing Task/Knowledge links. See [Contacts](contacts.md) for implemented behavior and the [original concept](../notes/contacts-management-concept.md) for design rationale.

When extending the admin workspace:

- Keep private routes under `/admin`.
- Add server-side route guards and database policies.
- Use the publishable browser client; never send a service-role key to the browser.
- Do not reuse an admin-only component in the public app unless its query and mutation paths are also safe for a normal user.
- Treat XP/coins as out of scope unless the feature is explicitly promoted to the user application. Completed focus sessions are the one deliberate exception; adding a second one should be a decision, not a precedent.
- Preserve the LifeQuest visual system even when using another product as a UX reference.

