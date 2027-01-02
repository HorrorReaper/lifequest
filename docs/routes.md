# Routes and navigation

## Access legend

- **Public** — no session required.
- **User** — authenticated user with completed onboarding.
- **Admin route** — `isAdminUser` must pass.
- **Trusted admin** — JWT must also contain `app_metadata.role = admin` for protected data/RPC operations.

## Public pages

| Route | Access | Purpose |
| --- | --- | --- |
| `/` | Public | Interactive Trail marketing page with a local sample day, waitlist or signup, and [anonymous page views and CTA clicks](features/landing-traffic.md) |
| `/landing2` | Public | Temporary redirect to `/` in `next.config.ts` (307). Preserves query parameters. |
| `/blog` | Public | [Blog](features/blog.md): all published articles, newest first |
| `/blog/[slug]` | Public | One article from `content/blog/<slug>.md`; an unknown address answers 404 |
| `/prompts` | Public | [Prompt library](features/prompt-library.md#for-visitors): its topics |
| `/prompts/[category]` | Public | The first ten prompts of a topic; an unknown topic answers 404 |
| `/sitemap.xml` | Public | Public pages, prompt topics and published articles for search engines (`src/app/sitemap.ts`) |
| `/robots.txt` | Public | Allows crawling except `/api/` and names the sitemap (`src/app/robots.ts`) |
| `/login` | Public | Email/password login, sign-up, Google OAuth, and password reset request |
| `/auth/callback` | Public callback | Exchanges the Supabase PKCE code (Google sign-in, links from Supabase's default email templates), creates profile, redirects to onboarding/dashboard/reset-password. An expired email link (`error_code=otp_expired`) goes to `/login?error=link_expired` |
| `/auth/confirm` | Public callback | Target of LifeQuest's email templates: verifies `token_hash` + `type` with `verifyOtp`, so links work on any device; creates profile, redirects to onboarding/dashboard, or to `/reset-password` for a recovery link. Failures go to `/login?error=link_expired` or `reset_link_invalid` |
| `/reset-password` | Public callback target | Reached only via a valid Supabase recovery session forwarded by `/auth/confirm` or `/auth/callback`; sets a new password. No session redirects to `/login?error=reset_link_invalid` |
| `/terms` | Public | Terms of Service |
| `/privacy` | Public | Privacy Policy |
| `/challenge/[slug]` | Public | Landing page of a published challenge that has a slug (title, copy, cover and day images, day titles, rewards; the cover is the Open Graph image); data via `get_public_challenge` |
| `/challenge/[slug]/join` | Public route handler | "Start" button: signed out → remembers the challenge in a cookie and opens sign-up; not onboarded → onboarding first; otherwise starts the challenge and opens it. The middleware sends a user carrying the cookie from `/dashboard` back here |

## Core authenticated pages

| Route | Purpose |
| --- | --- |
| `/onboarding` | First run under the trail scene: name and timezone, the avatar's look, age, what the user wants help with, first habits, then the first step of the day (daily plan or a journal template) |
| `/dashboard` | Main LifeQuest briefing, in this order: greeting and date, Next up, this week (theme and outcomes), today's plan, habits, tasks, then the journal nudge, challenges, goals, scorecard, the daily reflection prompt, quests, admin-only widgets, the sections that are still empty as a short "When you're ready" list and a "Send feedback" link (XP, coins and streak are in the top bar). Ritual prompts open as dialogs. `?goal=new#goals` opens the goal form and scrolls to it; `?welcome=1` shows the first-run card |
| `/dashboard2` | Alternate dashboard implementation retained for experimentation |
| `/plan` | Plan editor (timeline with Save plan) when today has blocks, otherwise the five-step daily ritual. A plan saved the evening before and not yet confirmed opens the morning check-in instead. Only `?step=ritual` skips the check-in and forces the ritual; `?step=timeline` opens the editor, except while a plan saved the evening before is unconfirmed (then it is the check-in). `?day=tomorrow` plans tomorrow (intention, priorities, timeline), or opens tomorrow's plan on the timeline once it has one; any other `day` value means today |
| `/tasks` | Full task manager. `?new=1` opens the create dialog |
| `/habits` | Today/history/archived habit manager. `?new=1` opens the create dialog |
| `/habits/[habitId]` | Habit detail and analytics |
| `/quests` | Achievements and custom one-time quests; links to `/challenges` |
| `/challenges` | Every published challenge plus the user's personal ones, running first. The form to create a personal "X days of Y" challenge is currently hidden (commented out in `src/app/(app)/challenges/page.tsx`) |
| `/challenges/[id]` | One challenge: today's step (manual or auto-detected), deep link, all days |
| `/learn` | Normal users and user-preview retain the existing Library, Toolbox and journal-insight rails. Admins get the redesigned course overview, initially showing the personal Business, Tech & AI path; other courses and articles remain available |

| `/learn/[lessonId]` | Article reader and completion quiz, or — for admins — the course lesson player |
| `/learn/courses/[pathId]` | Admin-only course overview with units, progress and next lesson; direct normal-user links redirect to `/learn` |
| `/learn/tools` | Toolbox: library of self-improvement tools |
| `/learn/tools/[toolId]` | A single tool, resolved from `TOOL_REGISTRY` |
| `/learn/tools/focus-timer` | Full-screen setup with one to three open tasks, or direct resume of the active countdown. Closing the block opens the setup again |
| `/learn/tools/focus-timer/run` | Redirects old links to `/learn/tools/focus-timer` |
| `/city` | Virtual city view/build mode |
| `/settings` | Appearance, profile, timezone, dashboard sections, evening review reminder for this device ([Push notifications](features/push-notifications.md)), AI consent, sign-out, account deletion |
| `/analytics` | Journal stats, mood/activity charts, and a Skills tab with per-category XP levels |
| `/learnings` | Redirects to `/journal/insights` |

## JARVIS kiosk pages

Own layout (`src/app/jarvis/layout.tsx`) without `AppShell`, top bar or bottom navigation, sized for a 1024×600 panel. All require a signed-in user with completed onboarding; a signed-out request goes to `/login?next=<path>`. Details in [JARVIS command center](features/jarvis.md).

| Route | Access | Purpose |
| --- | --- | --- |
| `/jarvis` | User | Home: clock, "Jetzt im Plan", daily progress, next three tasks, focus tile |
| `/jarvis/tag` | User | Day plan timeline (`?ansicht=plan`, default) or seven-day agenda (`?ansicht=kalender`); display only |
| `/jarvis/focus` | User | Focus timer: 1–240 minutes, up to three linked tasks, no pause; `?dauer=N&aufgabe=<taskId>` pre-fills duration and task (from a Tag plan block) |
| `/jarvis/tasks` | User | Tasks due today or overdue, and all open tasks (at most 50), with check-off and undo |
| `/jarvis/systeme` | User | Automationen ("Demnächst") and a link to the Assistent |
| `/jarvis/systeme/assistent` | User | Assistant with two preset questions, answered by `POST /api/chat` (admin + assistant consent) |
| `/jarvis/automations` | User | Redirects to `/jarvis/systeme` |
| `/jarvis/assistant` | User | Redirects to `/jarvis/systeme/assistent` |

## Journal pages

| Route | Purpose |
| --- | --- |
| `/journal` | Recommended reflection, links to the journal's sub-pages, template picker, and five recent entries |
| `/journal/new/[templateId]` | Create a journal entry, one question per step at every width (`StepFlowShell`) |
| `/journal/[entryId]` | A saved entry to read, with the previous and next entry; a diary entry redirects to its diary page. `?from=entries` leads back to the archive |
| `/journal/[entryId]/edit` | The entry in the form it was written in |
| `/journal/entries` | Complete journal archive |
| `/journal/diary` | Diary entries with a month overview (`?month=YYYY-MM`) |
| `/journal/prompts` | [Prompt library](features/prompt-library.md): ten topics |
| `/journal/prompts/[category]` | Every prompt of a topic; a tap opens it for writing |
| `/journal/diary/[entryId]` | One diary entry, rendered from Markdown, with previous/next day |
| `/journal/insights` | Marked insights and durable learning library |
| `/journal/templates` | System and custom template list |
| `/journal/templates/new` | Create a custom template |
| `/journal/templates/[id]/edit` | Edit an owned template; system templates remain protected; trusted admins can set insight defaults on a system template |
| `/journal/metrics` | The user's standalone metrics as a compact list (latest value, date, trend arrow, linked journal template), each row opening `/journal/metrics/[metricId]`. `+ New` creates a metric; `?new=1` (the + menu's "Metric") opens the create dialog straight away |
| `/journal/metrics/[metricId]` | One standalone metric: header with target, log box for today, chart with 30/90/180 day range, and history list. `?from=home` makes the back link `‹ Home` (to `/dashboard`) instead of `‹ Metrics`. Unknown or foreign ids (and ids that are not UUIDs) give a 404 |

## Routine pages

| Route | Access | Purpose |
| --- | --- | --- |
| `/routines/[routineId]/run` | Admin route | Focused execution of the habits in a routine |

Routine management appears in Settings/dashboard components but current RLS migrations restrict routines to trusted admins.

## Admin pages

All admin pages live under the immersive `AdminShell`.

| Route | Purpose |
| --- | --- |
| `/admin` | Redirects to `/admin/productivity` |
| `/admin/productivity` | Tasks, top-three priorities, focus timer, habits, goals, routines, and plan summary |
| `/admin/rituals` | Global settings for the four dashboard ritual prompts: enabled, window, target template, copy (saving needs the trusted admin role) |
| `/admin/workouts` | Exercise library, routines, active workout, history, statistics |
| `/admin/nutrition` | Diary, foods, portions, saved meals, recipes, targets |
| `/admin/challenges` | Challenge Lab: authoring, completion rules per day, public link, publishing to all users |
| `/admin/notes` | Markdown knowledge base |
| `/admin/projects` | Project outcomes, task board/list, milestones |
| `/admin/tools` | Signup analytics and landing-page traffic (`?range=30\|90\|365`), beta activation, and private test and development controls |

## HTTP endpoints

| Method and route | Access | Purpose |
| --- | --- | --- |
| `POST /api/waitlist` | Public | Validates and saves a waitlist signup, records a `waitlist_signup` landing event |
| `POST /api/landing-events` | Public | Records an anonymous landing-page `pageview` or `cta_click` |
| `POST /api/push/test` | User | Sends a test push to every device the user has opted in |
| `GET`/`POST /api/push/reminders` | Cron secret | Sends the morning (Daily Plan) and evening review reminders to everyone due now; called every 15 minutes by the scheduler |
| `GET`/`POST /api/push/evening-review` | Cron secret | The same handler as `/api/push/reminders`, kept for a scheduler set up before it |
| `DELETE /api/account` | User | Permanently deletes the authenticated account after email confirmation |
| `POST /api/chat` | Admin + consent | Contextual AI assistant and supported app actions; context includes today's day plan (also used by the JARVIS Assistent) |
| `POST /api/goals/[goalId]/quest-suggestions` | Admin | Generates three structured quest suggestions (goals themselves are open to all users; only this AI step is admin-only) |
| `GET /api/admin/nutrition/foods/search?q=` | Trusted admin | Parallel USDA/Open Food Facts search |
| `GET /api/admin/nutrition/foods/barcode/[code]` | Trusted admin | Barcode lookup with provider fallback |
| `POST /api/admin/nutrition/foods/import` | Trusted admin | Refetches and caches an external food locally |
| `PATCH /api/admin/templates/[id]/insight-defaults` | Trusted admin | Sets the default insight type of text fields on a system template ([API](backend/api.md#patch-apiadmintemplatesidinsight-defaults)) |
| `GET`/`DELETE /api/integrations/notion` | Trusted admin | Reads the Notion connection (never its secret) / disconnects it ([API](backend/api.md#notion-integration-apiintegrationsnotion)) |
| `POST /api/integrations/notion/connect` | Trusted admin | Checks a pasted Notion secret, stores it encrypted, lists the shared databases |
| `GET /api/integrations/notion/data-sources/[id]` | Trusted admin | Columns of one shared database; `list` returns the shared databases |
| `PUT /api/integrations/notion/mapping` | Trusted admin | Saves the chosen database and column mapping after a type check |
| `POST /api/integrations/notion/sync` | Trusted admin | Runs one Notion reconcile |
| `GET`/`DELETE /api/integrations/google-calendar` | Trusted admin | Reads the Google Calendar connection (never its token) / disconnects it ([API](backend/api.md#google-calendar-integration-apiintegrationsgoogle-calendar)) |
| `GET /api/integrations/google-calendar/connect` | Trusted admin | Starts the Google sign-in (redirect) |
| `GET /api/integrations/google-calendar/callback` | Trusted admin | Google's redirect target; stores the token and returns to Settings |
| `GET /api/integrations/google-calendar/calendars` | Trusted admin | The calendars the admin can write to |
| `PUT /api/integrations/google-calendar/calendar` | Trusted admin | Saves the calendar the plan goes to |
| `GET /api/integrations/google-calendar/events` | Trusted admin | The plan day's Google events, shown as fixed blocks on `/plan` |
| `POST /api/integrations/google-calendar/sync` | Trusted admin | Runs one Google Calendar reconcile |

Detailed contracts are in [HTTP API and external providers](./backend/api.md).

## Navigation behavior

Every page with the standard shell also shows a sticky top bar with level, XP progress, coins and streak (`src/components/layout/app-top-bar.tsx`). It is hidden on the same immersive routes as the bottom navigation.

The standard bottom navigation contains:

- Home → `/dashboard`
- Journal → `/journal`
- Center quick action button
- Library → `/learn` (also reachable as "Learn" from the quick action sheet; stays highlighted on `/learn/tools` and its sub-pages)
- Avatar → `/profile` (icon is the player's own head with the equipped hat)

Settings (`/settings`) has no tab of its own; it opens from the Settings button on `/profile`, and the Avatar tab stays highlighted there (`src/components/layout/bottom-nav.tsx`).

The quick action opens direct paths into tasks, habits, journaling, Today Plan, and admin-only tools. Trusted/route-allowlisted admins additionally see a "LifeQuest Labs" entry in the quick action sheet linking to `/admin`, since the standard bottom navigation has no persistent admin entry point. Bottom navigation and the admin chatbot are hidden on immersive routes.


## Projects detail navigation

| Route | Access | Purpose |
| --- | --- | --- |
| `/admin/work/projects` | Trusted admin data | Personal project cards/list, areas, search, archive |
| `/admin/work/projects/[projectId]` | Trusted admin data | Owned project; `tab=overview/tasks/notes/links`, `view=board/list` |
| `/admin/projects` | Admin route | Redirect to the canonical Work project overview |

Invalid, unavailable and foreign project IDs produce 404; database read errors go to the existing Work error boundary. The server resolves asynchronous route params before querying. `/admin/notes` accepts `note` plus a validated local project `returnTo` path, allowing a save-and-return flow.

Contacts adds /admin/contacts (view/search/group/sort/favorites/page) and /admin/contacts/[contactId] (tab). Admin Calendar preserves a sources query parameter and includes contact occasions. Knowledge accepts a validated local contact detail returnTo alongside project return paths.
