# Repository map

## Top level

```text
lifequest/
├── content/blog/            Blog articles, one Markdown file each
├── docs/                    Product and engineering documentation
├── public/                  Static images, logo, and web manifest (`public/images/jarvis/backgrounds/`: the eight JARVIS photos; `public/blog/`: article images)
├── src/
│   ├── app/                 Next.js routes, layouts, and route handlers
│   ├── components/          Feature and shared React components
│   ├── lib/                 Domain logic, data helpers, Supabase clients/types
│   └── proxy.ts             Session/onboarding middleware entry
├── supabase/
│   ├── migrations/          Additive Postgres/RLS/RPC migrations
│   └── templates/           Auth emails, pasted into the Supabase dashboard
├── eslint.config.mjs        ESLint configuration
├── next.config.ts           Next.js configuration
├── package.json             Runtime/dev dependencies and scripts
├── tsconfig.json            Strict TypeScript configuration
└── vitest.config.ts         Unit/component test configuration
```

## `src/app`

```text
src/app/
├── (app)/                   Authenticated user and admin routes
│   ├── admin/               Private Labs routes and admin layout
│   ├── dashboard/           Canonical dashboard
│   ├── dashboard2/          Alternate dashboard experiment
│   ├── plan/                Today Plan
│   ├── tasks/               Full task manager
│   ├── habits/              Habit manager and analytics
│   ├── journal/             Journal, archive, insights, templates
│   ├── quests/              Quests and challenge programs
│   ├── learn/               Lessons
│   ├── city/                City builder
│   ├── settings/            Profile, theme, consent, account
│   └── routines/            Routine runner
├── api/                     HTTP route handlers
├── jarvis/                  JARVIS kiosk dashboard: own layout, error boundary and five screens
├── auth/callback/           Supabase auth callback (Google, PKCE links)
├── auth/confirm/            Email-link landing (token hash, any device)
├── login/                   Authentication UI
├── onboarding/              First-run flow
├── terms/                   Terms
├── privacy/                 Privacy
├── blog/                    Public blog: list and article
├── page.tsx                 Interactive Trail marketing page
├── sitemap.ts, robots.ts    Files for search engines
├── layout.tsx               Root HTML/providers/metadata
└── globals.css              Theme tokens and global styles
```

## `src/components`

| Directory | Responsibility |
| --- | --- |
| `admin/` | Admin shells/hubs, challenges, workouts, nutrition, notes, projects |
| `ai/` | Contextual admin chatbot |
| `analytics/` | Journal analytics visualizations plus per-skill level bars (`SkillLevels`) |
| `auth/` | Login/sign-up and new-password forms, their trail-scene frame (`auth-scene.tsx`) and the loading overlay after sign-in |
| `blog/` | Article text, cards and styles of the public blog |
| `city/` | Grid, building picker/sprites, rewards, level progress |
| `dashboard/` | Daily briefing and dashboard cards |
| `diary/` | Diary list card and month card |
| `dev/` | Private testing/development controls |
| `habits/` | Habit manager, editor, analytics |
| `integrations/` | Client-side switches for the after-save syncs (`NotionSyncFlag.tsx`, `CalendarSyncFlag.tsx`); the connection cards and dialogs are in `settings/`, with the helpers they share (`integration-client.ts`: JSON `call`, status loading, disconnect) |
| `jarvis/` | JARVIS kiosk UI: shell, navigation rail, clock, "Jetzt im Plan", Tag tabs, plan timeline, agenda, task check-off, focus timer, auto-refresh (`jarvis.css` theme tokens live in `src/app/jarvis/`) |
| `journal/` | Field rendering, entry form (one question per step), archive, insights |
| `metrics/` | Standalone metrics: create, log, history, settings dialogs and the list (`lib/metrics.ts` is the data layer) |
| `layout/` | Standard app shell, navigation, quick actions |
| `learn/` | Lesson list/cards/reader |
| `learnings/` | User learning library |
| `marketing/` | Marketing sections |
| `onboarding/` | Onboarding flow |
| `personalization/` | Picker for what users want help with (onboarding and Settings) |
| `planning/` | Today Plan |
| `providers/` | Theme provider |
| `quests/` | Quest and challenge-program UI |
| `routines/` | Focused routine runner |
| `settings/` | Settings and routine management |
| `streak/` | Streak trail: day one, the goal and its flag, and the dashboard's goal row |
| `tasks/` | Task manager, list, row, priority label, editor, delete dialog, bet dialog (`TaskBetDialog.tsx`, rules in `lib/task-bets.ts`) |
| `template-builder/` | Journal template builder, including the insight-default select and the admin dialog for system template insight defaults |
| `ui/` | Reusable LifeQuest controls |
| `waitlist/` | Waitlist modal/form |

## `src/lib`

| Path | Responsibility |
| --- | --- |
| `supabase/` | Browser/server/middleware clients and database types |
| `integrations/` | Admin-only third-party integrations: shared `connection-store.ts`, `secret.ts`, `http.ts`, `enabled.ts`, `crypto.ts` (encrypts stored secrets with `INTEGRATIONS_ENCRYPTION_KEY`); `google-calendar/` (OAuth, Calendar client, blocks to events, reconcile plan and run, store, after-save trigger, the day's events for `/plan`; see [Google Calendar sync](../features/google-calendar-sync.md)); and `notion/` (pinned API client, answers to pages, reconcile plan and run, store, after-save trigger; see [Notion export](../features/notion-export.md)) |
| `jarvis/` | JARVIS data: snapshot loader, Tag loader and request caches (`data.ts`, `day-data.ts`, `server.ts`), plan and agenda models (`plan.ts`, `agenda.ts`), timezone day bounds (`day.ts`), progress, focus-time helpers (`time.ts`), background list |
| `nutrition/` | Provider normalization, search, calculations, types |
| `workouts/` | Workout dataset checks and shared logic |
| `knowledge/` | Wiki-link parsing and knowledge helpers |
| `projects/` | Project metrics |
| `city/` and `city.ts` | City catalog/unlock logic |
| `stores/` | Zustand presentation state |
| `today-plan.ts` | Today Plan schema/calculations |
| `day-plans.ts` | Day-plan storage helpers |
| `task-manager.ts`, `tasks.ts` | Task grouping/mutations/helpers |
| `habit-manager.ts`, `habits.ts` | Habit manager/mutations/helpers |
| `habit-analytics.ts` | Streak and analytics calculations |
| `push-subscription.ts`, `push-client.ts`, `push-server.ts` | Web push: shared shapes, browser subscribe/unsubscribe, server sending |
| `landing-events.ts`, `landing-events-server.ts`, `landing-tracker.ts`, `landing-analytics.ts` | Landing-page traffic: event validation, server hashing and recording, browser tracker, admin aggregation |
| `blog.ts`, `site.ts` | Reading and checking the blog's Markdown files; the site's public address |
| `habit-xp.ts` | Habit check-in streak-multiplier formula and reward-RPC wrappers |
| `routines.ts` | Routine queries/mutations |
| `gamification.ts` | XP/level helpers |
| `streak-goal.ts` | Streak goal: stops, whether it is still ahead, and which celebration a day gets |
| `streak.ts`, `profile-streak.ts` | Journaling streak: transition on a new entry, milestones, displayed streak, and the profile read for screens outside the shell |
| `skill-categories.ts` | Skill taxonomy, labels, and per-category XP total fetch |
| `quests.ts` | Quest data helpers |
| `lessons.ts` | Static lesson catalog |
| `field-registry.ts` | Supported journal field types |
| `insights.ts`, `learnings.ts` | Journal insight/learning data |
| `admin.ts` | Server-only admin authorization |
| `types.ts` | Shared application types |

## Naming and placement guidance

- Route-specific loading/error/not-found components live beside the route.
- Reusable business calculations belong in `src/lib`, not inside a visual component.
- Feature components belong in their feature directory; only broadly reusable controls go in `components/ui`.
- Tests are colocated with the code they exercise.
- Database changes require timestamped additive files under `supabase/migrations`.
- Secrets and privileged clients belong only in server-only modules or route handlers.

## Where to start for common changes

| Change | Start here |
| --- | --- |
| Dashboard integration | `src/app/(app)/dashboard/page.tsx`, `components/dashboard/` |
| Journal step layout | `components/ui/step-flow-shell.tsx`, `components/journal/entry-form.tsx` |
| Journal completion page | `components/journal/journal-complete.tsx`, `components/ui/celebration-overlay.tsx` (shared glow, burst, ring), `components/ui/count-up.tsx` |
| Evening recap | `lib/evening-recap.ts` (rules and reads), `components/journal/EveningRecapPage.tsx`, `components/scene/CampfireScene.tsx`, `components/journal/completion-entrance.ts` (start after celebrations, shared with the completion page) |
| Finished-day scene | `components/scene/SummitCard.tsx`, `components/scene/SummitScene.tsx`, once a day through `components/scene/use-day-celebration.ts` and `lib/day-celebration.ts`; used by Tasks and Habits |
| Check-off sounds | `lib/check-sound.ts`, switch in `components/settings/SoundsCard.tsx` |
| Full-screen landscapes | `components/scene/SceneBox.tsx` (a drawing that keeps its proportions in any space, shared by the streak trail and the campfire) |
| New journal field | `lib/field-registry.ts`, field renderer, template builder |
| Tasks/habits | `components/tasks/`, `components/habits/`, corresponding `lib` modules |
| Today Plan | `components/planning/TodayPlanner.tsx`, `lib/today-plan.ts`, step order in `components/planning/planner-steps.ts`; gratitude step in `components/planning/PlanGratitude.tsx`; priorities step in `components/planning/TodayPriorities.tsx` and `PriorityPickerDialog.tsx`; the saved plan's streak day through `lib/streak-day.ts`; timeline step (the last step, where the plan is saved) in `PlanTimeline.tsx`, `AddToDayDialog.tsx`, `BlockEditorDialog.tsx` and `PlanTimeField.tsx` |
| Ritual dialogs' greeting (briefing, evening review) | `components/dashboard/DailyPlanPrompt.tsx`, `components/dashboard/EveningReviewPrompt.tsx`, `components/dashboard/RitualGreetingScene.tsx` (avatar `components/profile/AvatarFigure.tsx`, bubble `components/ui/speech-bubble.tsx`) |
| Dashboard greeting and hero scene | `components/dashboard/DashboardGreeting.tsx`, `components/dashboard/DashboardHeroScene.tsx`, `components/dashboard/DashboardOfficeScene.tsx`, `components/dashboard/HeroTrailExtras.tsx`, `components/ui/speech-bubble.tsx`, `lib/day-progress.ts`, `lib/hero-scene.ts` |
| Dashboard next step and plan status | `components/dashboard/NextUpCard.tsx`, `lib/dashboard-plan.ts`, `components/ui/progress-ring.tsx` |
| Onboarding | `components/onboarding/onboarding-flow.tsx`, `components/onboarding/OnboardingScene.tsx` (reuses `components/dashboard/DashboardHeroScene.tsx` and the avatar `components/profile/AvatarFigure.tsx`), `lib/onboarding.ts` |
| Avatar look (skin, hair) | `lib/avatar-look.ts`, `components/profile/avatar-hair.tsx` (art), `components/profile/AvatarLookPicker.tsx`, `components/profile/AvatarLookDialog.tsx` |
| Diary | `app/(app)/journal/diary/`, `components/diary/`, `lib/diary.ts`; Markdown field `components/journal/markdown-field.tsx`, `components/ui/markdown-view.tsx`, `lib/markdown-text.ts` |
| Push notifications | `public/sw.js`, `lib/push-*.ts`, `app/api/push/test/route.ts`, `app/api/push/reminders/route.ts` (also served at `app/api/push/evening-review/route.ts`), `components/settings/PushReminderCard.tsx`, `scripts/verify-push-reminders.mjs` |
| Notion export | `lib/integrations/`, `app/api/integrations/notion/`, `components/settings/NotionConnectionCard.tsx`, `components/settings/NotionConnectDialog.tsx`, `components/integrations/NotionSyncFlag.tsx`, `supabase/migrations/20261210120000_integration_connections.sql` |
| Journal insight defaults | `lib/insights.ts`, `components/journal/entry-form.tsx`, `components/journal/field-renderer.tsx`, `components/template-builder/insight-default-select.tsx`, `components/template-builder/system-insight-defaults-dialog.tsx`, `app/api/admin/templates/[id]/insight-defaults/route.ts` |
| Google Calendar sync | `lib/integrations/google-calendar/`, `app/api/integrations/google-calendar/`, `components/settings/GoogleCalendarCard.tsx`, `components/settings/GoogleCalendarDialog.tsx`, `components/settings/integration-client.ts`, `components/integrations/CalendarSyncFlag.tsx`, `components/planning/useCalendarEvents.ts`, `supabase/migrations/20261211120000_google_calendar_sync.sql` |
| Landing-page traffic | `app/api/landing-events/route.ts`, `lib/landing-*.ts`, `components/admin/LandingTraffic.tsx` |
| Prompt library | `lib/prompts/`, `components/prompts/`, `app/(app)/journal/prompts/`, `app/prompts/`; see `docs/features/prompt-library.md` |
| Blog | `content/blog/`, `public/blog/`, `app/blog/`, `app/sitemap.ts`, `app/robots.ts`, `lib/blog.ts`, `components/blog/`; see `docs/features/blog.md` |
| Feedback and beta activation | `components/feedback/FeedbackDialog.tsx`, `lib/feedback.ts`, `components/admin/BetaActivation.tsx`, `lib/activation.ts` |
| JARVIS kiosk | `app/jarvis/`, `components/jarvis/`, `lib/jarvis/`, `public/images/jarvis/backgrounds/`, `lib/auth-redirect.ts` (login return path); see `docs/features/jarvis.md` |
| Shared page header, completion control | `components/ui/page-header.tsx`, `components/ui/completion-toggle.tsx` (its leaves in `check-burst.tsx`) |
| Shared list views | `components/ui/view-tabs.tsx`, `search-input.tsx`, `more-menu.tsx` (the "..." menu), `load-state.tsx`, `calm-note.tsx` (empty view), `use-settling.ts` with `check-row.module.css` (a ticked row that closes) |
| Direction of tabs and separators | The `data-horizontal` and `data-vertical` variants in `app/globals.css`; `components/ui/tabs.tsx` and `separator.tsx` have no layout without them |

| Workout | `components/admin/workouts/`, `WorkoutHub.tsx` |
| Nutrition | `components/admin/nutrition/`, `lib/nutrition/`, food API routes |
| Knowledge/projects | admin hubs plus `lib/knowledge`/`lib/projects` |
| Auth/session | `lib/supabase/`, `proxy.ts`, authenticated layouts |
| RLS/schema | `supabase/migrations/`, then database types |


Projects feature components are organized under `src/components/projects/`; `src/components/admin/ProjectsHub.tsx` delegates to the overview. Project data, ordering and validation helpers live under `src/lib/projects/`. A reusable Task editor remains in `src/components/tasks/`, with optional project fields. `scripts/test-projects-database.cjs` is the isolated database verification harness.

src/components/contacts/ and src/lib/contacts/ own personal contacts. src/components/ui/workspace-form-dialog.tsx is the shared save/retry/dirty-close form; the Projects import is a compatibility re-export. scripts/test-contacts-database.cjs validates the contacts migration in disposable Postgres.
