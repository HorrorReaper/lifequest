# Data model

## Source of truth

The runtime database is Supabase Postgres. The repository represents its contract through:

- `supabase/migrations/` — additive migrations available in this repository.
- `src/lib/supabase/database.types.ts` — browser/server TypeScript table and RPC types.
- Feature query modules and components — some foundational tables are used even though their original creation migrations are not checked in.

The checked-in migrations are not a complete bootstrap schema for a brand-new Supabase project. Preserve/export the production base schema before attempting a clean rebuild.

## Ownership convention

Most personal tables include `user_id` or use `id = auth.uid()` for profiles. RLS should enforce that users can only read/write their own rows.

Current exceptions include:

- Globally readable system journal templates/prompts.
- Global immutable system exercises that trusted admins can read alongside their own custom exercises.
- Globally readable published challenge definitions where required by the user challenge experience.
- City building catalog rows.
- Trusted-admin-only tables and functions.

Application filters such as `.eq('user_id', user.id)` improve clarity and performance but do not replace RLS.

## Core identity and journal

| Table | Purpose and important relationships |
| --- | --- |
| `profiles` | One row per Auth user; name, onboarding, timezone, XP, streak, AI consent |
| `user_personalization` | One row per user: `focus_areas`, the ids of what they want help with, and `focus_details`, the ids of their answers to each area's question (`src/lib/focus-areas.ts`), and `streak_goal`, the streak length they are heading for (null for none; see [Streak goal](../features/gamification.md#streak-goal)). Own row only, deleted with the account. See [Personalization](../features/personalization.md) |
| `journal_templates` | System or user-owned reflection templates |
| `template_fields` | Ordered field definitions belonging to a template |
| `journal_entries` | User entry, template, entry date, completion and XP; `is_diary` marks a diary entry (set by the `journal_entries_mark_diary` trigger for the Diary template), and `journal_entries_one_diary_per_day` allows one per user and day |
| `journal_responses` | Typed values for an entry and template field |
| `journal_prompts` | Prompts drawn at random by `prompt` template fields. Not the [prompt library](../features/prompt-library.md), whose texts are in the code |
| `ritual_settings` | One row per dashboard ritual prompt (Daily Plan, Evening Review, Weekly Review, Weekly Plan): enabled, window, target template, copy, and `reminder_minutes` (when the push reminder goes out; only the Daily Plan reads it, 08:00 by default, null for no push). Read by all users, updated by trusted admins |
| `journal_learnings` | Durable user learning/insight records |
| `metrics` | A number a user tracks over time (name, optional unit, optional target value and `at_least`/`at_most` direction). `template_id` and `source_field_id` optionally link it to the journal template field that feeds it; both are `on delete set null` |
| `metric_values` | One value per metric and local day, primary key `(metric_id, value_date)`, so the latest write for a day replaces the earlier one. `source_entry_id` is null for a value entered directly and is `on delete set null`, so deleting an entry keeps its value |
| `metric_targets` | Legacy. Targets keyed by `(user_id, field_id)` from before standalone metrics; `20261101120100_migrate_tracked_metrics.sql` copies them into `metrics.target_value`/`target_direction`. Dropped in a later migration |
| `metric_legacy_fields` | Migration-only mapping `(metric_id, field_id)` from `track_as_metric` template fields to the metric they were merged into. RLS is on with no policies and no grants. Dropped with `metric_targets` |

`template_fields.config` is free-form jsonb per field type. The key `defaultInsightType` (one of `learning`, `problem`, `idea`, `decision`, `win`) on `text`, `textarea` and `markdown` fields sets the insight type new answers start with; it is absent when the field has no default. See [Journal and insights](../features/journal.md#insights-and-learnings).

The key `tomorrowFocus: true` on a `text` or `textarea` field marks the answer that names the next day's main focus. The planner pre-fills it from the Evening Review template (`ritual_settings.evening_review`) through `src/lib/carry-over.ts`. Migration `20261220120000_evening_review_tomorrow_focus.sql` sets it on that template's "Tomorrow I will focus on..." field. It is idempotent and changes nothing where the field does not exist. There is no switch for it in the builder; the builder and the admin insight-defaults route keep it, because they save or merge the whole `config`.

The key `weeklyRole` (`"theme"` or `"outcome"`) on a `text` or `textarea` field marks the Weekly Plan answers shown all week on the dashboard and in the day planner. `src/lib/weekly-plan.ts` reads it from the template set as `ritual_settings.weekly_plan`. Migration `20261225120000_weekly_plan_field_roles.sql` sets it by field id on the seeded Weekly Plan's theme and three outcomes. It is idempotent and, like `tomorrowFocus`, has no switch in the builder. Another template set as the Weekly Plan shows nothing until its fields carry the key.

The dashboard's Daily Reflection is a separate mechanism from `journal_prompts`: its questions are authored in `src/lib/daily-reflection.ts` and picked by calendar day, and it writes into a seeded system template whose id is a constant in that same module. Nothing about the day's question is stored per entry; it is derived from the entry's date.

`journal_entries.prompt_text` (`20261228120000_prompt_library.sql`, 1 to 500 characters) keeps the prompt-library question an entry answers, as it was worded then; null for every other entry. The same migration seeds the "Journal Prompt" system template with fixed ids. See [Prompt library](../features/prompt-library.md).

Responses support text, numeric, boolean, and JSON value columns. The field definition determines which representation is meaningful.

Standalone metrics (`20261101120000_create_standalone_metrics.sql`, `20261101120100_migrate_tracked_metrics.sql`): `metrics` and `metric_values` replace the `config.track_as_metric` flag and `metric_targets`. The data migration has two parts. Part A runs once (it does nothing when `metric_legacy_fields` already has rows, so applying the file again creates no duplicates): it collects user-owned `number` fields with `track_as_metric = 'true'` (archived templates included), merges them per owner by `lower(trim(label))` plus trimmed `metric_unit`, and inserts one metric per group. Fields on system templates (`journal_templates.user_id is null`) are not migrated. A group's `template_id`/`source_field_id` come from its field on the newest active template and stay null when every field is on an archived template. Targets are copied from `metric_targets`, the linked field's target winning. Part B is `public.backfill_metric_values()` (`security definer`, `search_path = public`, returns the number of rows written): for each metric and entry date it takes the response of the owner's entry with the latest `created_at` (ties broken by entry id, then field id) and upserts it into `metric_values`. An existing row is replaced only when it has a `source_entry_id` whose entry is not newer than the incoming one and its number differs, which picks up entries edited since the last run. A value entered directly is never replaced, and a re-run writes nothing when there is no new or changed journal data. The function runs once at the end of the migration and can be run again after deploy. `config.track_as_metric` stays in `template_fields.config` but is no longer read. `scripts/verify-standalone-metrics.mjs` checks the migration against fixtures.

Insight metadata is stored on journal responses so a saved answer can be marked as a learning, problem, idea, or decision without duplicating its source text.

## Planning and productivity

| Table | Purpose |
| --- | --- |
| `tasks` | User tasks, completion, priority, due date, and optional project metadata |
| `day_plans` | Date-keyed plan, blocks, and serialized Today Plan envelope |
| `habits` | Daily binary habit definitions, ordering, archive state, optional `skill_category` |
| `habit_logs` | One user/habit/date completion record; false rows are preserved |
| `routines` | Named habit groups |
| `routine_items` | Ordered habit membership in a routine |
| `goals` | User-owned longer-term goals (admin-only until `20260922120000_open_goals_to_all_users.sql`, which production skipped; `20270102120000_new_user_blockers.sql` repeats it) |
| `productivity_daily_priorities` | Admin top-three task priorities by date |
| `focus_sessions` | User-owned planned/actual focus sessions shared by Toolbox and admin Productivity |
| `beta_feedback` | "Send feedback" messages: `category` (`problem`, `idea`, `other`), `message` (1–2000 characters), `page_path` (path only, ≤200), owner `user_id` (defaults to `auth.uid()`). Users can insert their own rows only; there is no select policy, admins read through `admin_beta_feedback` |

`tasks` and `day_plans` are actively used but are not included as complete table mappings in the current `Database` type. Their original creation migrations are also absent from this repository snapshot.

A plan's metadata lives in `day_plans.notes` as `LIFEQUEST_TODAY_PLAN_V1:` plus JSON (`TodayPlanMetadata` in `src/lib/today-plan.ts`). `ritual_completed_at` marks the Daily Plan ritual as done. `planned_ahead_at` is set when the plan was saved the evening before from `/plan?day=tomorrow`; such a plan is confirmed by the morning check-in, which then sets `ritual_completed_at`. `isPlanStarted` treats a day as planned once it has a block or either timestamp.

`20261029203006_library_focus_timer.sql` adds owner-only authenticated SELECT access and `start_focus_session(p_planned_minutes integer, p_task_id uuid default null)` / `finish_focus_session(p_session_id uuid, p_status text)` RPCs. Start validates 1–240 minutes and task ownership, serializes starts per user, and returns the active row as JSON. Finish accepts `completed` or `cancelled`, locks the owned session and profile, and returns `{ awarded, xpAwarded, previousTotal, newTotal }`. Server timestamps determine `actual_seconds`. Completed whole minutes yield one XP each, with the `focus_session` ledger entry and profile increment in the same transaction as closure. Retries of a closed session award nothing. Existing admin direct-write policy remains for older clients; normal users write only through RPCs.

`focus_sessions.committed_task_ids` holds up to three ordered task IDs. Older sessions have an empty list. `start_committed_focus_session(p_planned_minutes integer, p_task_ids uuid[])` requires one to three distinct open tasks owned by the caller, sets the first as the existing primary `task_id`, and uses the same lock as `start_focus_session`. The timer resolves titles through the current owned tasks, so deleted tasks are omitted from the countdown display.

The finish RPC compares the session UUID as text against `xp_events.source_id`. Stored focus seconds and XP are capped at the planned block duration, even when the session was left open after the countdown.

## Workout domain

| Table | Purpose |
| --- | --- |
| `exercises` | Global system exercises and user-owned custom exercises |
| `exercise_preferences` | Per-user favorite/recent metadata for an exercise |
| `workout_preferences` | Rest timer and previous-performance preferences |
| `workout_templates` | Routine header |
| `workout_template_exercises` | Ordered exercises in a routine, notes, supersets |
| `workout_template_sets` | Planned set type, targets, RIR, rest |
| `workout_sessions` | Active/completed workout header |
| `workout_session_exercises` | Ordered session exercises and copied context |
| `workout_sets` | Actual set values, completion, set type, RIR |

The model separates template intent from performed session data. Starting a workout copies the relevant structure so later template edits do not rewrite history.

Only one active workout is allowed for a user. `start_workout` and `finish_workout` enforce session lifecycle consistency.

## Nutrition domain

| Table | Purpose |
| --- | --- |
| `nutrition_targets` | User daily calorie and macro goals |
| `nutrition_entries` | Date/meal diary entries with nutrient snapshots |
| `food_items` | User foods and imported external foods, values per 100g |
| `food_portions` | Named gram portions for a food |
| `food_favorites` | User-to-food favorite relation |
| `saved_meals` | Reusable meal header |
| `saved_meal_items` | Food quantities inside a saved meal |
| `recipes` | Recipe header, portions, optional yield |
| `recipe_ingredients` | Food quantities inside a recipe |

Historical diary integrity comes from copying nutrient values into `nutrition_entries`. Consumers must not calculate old entries from the current `food_items` row.

External foods are owned cached records. Their primary import identity is `(user_id, source, external_id)`.

## Challenges and quests

| Table | Purpose |
| --- | --- |
| `quests` | User/custom one-time quests and completion, optional `skill_category` |
| `quest_completions` | Durable completion/claim record |
| `challenge_templates` | Program definition, admin-authored or personal (`is_personal`, owner = `created_by`, never published); optional unique `slug` (public landing page), `tagline` and `cover_image_url` |
| `challenge_days` | Ordered day instructions, `completion_type`/`completion_target`/`completion_param` rule (a `reflection` day requires `reflection_prompt`), optional `action_href`/`action_label` button and `image_url` |
| `challenge_enrollments` | User enrollment and start state; at most one `active` run per user and challenge |
| `challenge_day_progress` | Per-day completion in an enrollment; `journal_entry_id` links the Challenge Reflection entry that completed a reflection day |
| `lesson_completions` | Idempotent user lesson completion |

Reward RPCs update the completion record, XP, and coins together.

## Gamification and city

| Table | Purpose |
| --- | --- |
| `xp_events` | XP audit trail with source type/ID and optional `skill_category`; a confirmed daily plan is `daily_plan` with the `day_plans` id |
| `streak_history` | Date-keyed streak history |
| `city_buildings` | Global building catalog |
| `user_buildings` | User-owned/placed building instances |
| `city_states` | User coins and claimed-entry state |
| `city_buildings_placing` | Placement-related state retained by the existing city model |

The profile total is the canonical XP total. `xp_events` explains its sources and supports idempotency checks.

### Skill categories

`skill_category` is a nullable Postgres enum column (`public.skill_category`: `physical_health | mental_health | focus | learning | relationships | career`) on `habits`, `quests`, and `xp_events`. Untagged rows contribute to no per-category total — there is no forced migration or default assignment. Journal entries, tasks, system quests, and challenge programs are not tagged in this iteration, and their XP grants never populate `xp_events.skill_category`. `xp_events.skill_category` is copied from the source habit/quest by application code at insert time, not by a trigger, since XP-granting code paths differ.

Per-category totals are computed on read (`SUM(xp_amount) FROM xp_events WHERE user_id = ? AND skill_category = ?`, wrapped by `fetchSkillXpTotals` in `src/lib/skill-categories.ts`) rather than maintained as a denormalized total — unlike `profiles.total_xp`, which is updated incrementally. There is no backfill of historical `xp_events` rows.

### Habit check-in rewards

Habit check-ins grant XP and coins, using the same atomic-RPC pattern as the other reward claims below:

- `check_in_habit_reward(p_habit_id, p_date, p_xp, p_skill_category)` — inserts an `xp_events` row (`source_type = 'habit'`, `source_id = '<habit_id>:<date>'`), adds `p_xp` to `profiles.total_xp`, and adds a flat 3 coins to `city_states.coins`, all in one transaction. A partial unique index, `xp_events_habit_dedup_idx` on `(user_id, source_id) where source_type = 'habit'`, backs an `insert ... on conflict do nothing`, so a duplicate call for the same habit/date is a no-op (`awarded: false`) rather than a double grant.
- `undo_habit_check_in_reward(p_habit_id, p_date)` — deletes the matching `xp_events` row and reverses the same XP/coin amounts. If no row exists (e.g. pre-feature data, or an already-clawed-back grant), it is a no-op (`reversed: false`), not an error.
- `xp_events.source_id` is `text`, not a UUID foreign key, to hold this composite `habit_id:date` key.

XP is `round(10 * min(2.0, 1 + currentStreak * 0.02))` — 10 XP at streak 0, capped at 20 XP (2.0×) from streak 50 on. Coins are a flat 3, not streak-scaled. `src/lib/habit-xp.ts` holds the pure formula (`calculateHabitCheckInXp`) and the two RPC wrapper functions; `HabitManager.tsx`'s `saveCompletion` calls them on the false→true and true→false transitions. A reward-grant failure is caught separately from the habit-log save and does not roll back the completion — the log write is the source of truth for whether the habit was checked, and a lost reward is logged, not surfaced as a failed check-in.

## Knowledge and projects

| Table | Purpose |
| --- | --- |
| `knowledge_folders` | User note folders |
| `knowledge_notes` | Markdown note, metadata, optimistic version |
| `knowledge_note_links` | Parsed outgoing wiki links and resolution |
| `knowledge_note_versions` | Immutable note checkpoints |
| `knowledge_note_templates` | Reusable knowledge note templates |
| `knowledge_note_projects` | Note/project links |
| `knowledge_note_tasks` | Note/task links |
| `projects` | Project outcome, workflow, health, dates, home note |
| `project_milestones` | Project milestones and completion |
| `admin_notes` | Earlier lightweight admin notes retained by the schema |

Project tasks reuse `tasks` rather than having a separate task table.

## Other tables

| Table | Purpose |
| --- | --- |
| `waitlist_signups` | Waitlist signups, written by `/api/waitlist`; counted for admins by `admin_app_stats` and `admin_signup_series` |
| `landing_events` | Anonymous landing-page events (`pageview`, `cta_click`, `waitlist_signup`) with path, referrer host, UTM labels, device bucket, CTA name and a daily-salted visitor hash. RLS on, no policies; written only by `record_landing_event`, read only through the admin aggregates |
| `push_subscriptions` | One row per browser a user opted in to push from Settings: push service `endpoint` (unique, https), the browser's `p256dh` and `auth` keys, one switch per reminder (`evening_review`, default true; `daily_plan`, default false; at least one must be on), `created_at`, `last_sent_at`. Users select and delete their own rows and may update only `last_sent_at` and the switches; inserts go through `save_push_subscription` |
| `task_bets` | One row per bet on a task: `task_id` (null once the task is deleted), `task_title` at placing, `stake` (1-20), `due_date` and `created_day` (local), `status` (`open`, `won`, `lost`), `payout`, `settled_at`, `seen_at` (reported). One bet per task ever (unique `task_id`). Users select their own rows; all writes go through the functions below and the task triggers |
| `push_reminder_log` | One row per user, ritual (`evening_review` or `daily_plan`) and local day a reminder was claimed for; prevents a second reminder the same day. Rows older than a week are deleted by the claim. RLS on, no policies, no client privileges |
| `landing_visitor_salts` | Today's random salt for the visitor hash (UTC day → salt). Older days are deleted by the first event of a new day. RLS on, no policies, no client privileges |
| `integration_connections` | One row per user and provider (`notion` or `google_calendar`): `secret_ciphertext` (the provider's secret, encrypted by `src/lib/integrations/crypto.ts` with AES-256-GCM as `v1:<iv>:<tag>:<ciphertext>`; key in the `INTEGRATIONS_ENCRYPTION_KEY` environment variable, 32 bytes of base64), `settings` (jsonb, default `{}`), `status` (`setup`, `connected`, `error`; default `setup`), `last_synced_at`, `last_error`, `sync_locked_until` (the run lock: set 120 s ahead by a sync run, compared with the same value when the run finishes; see [Notion export](../features/notion-export.md#sync)), `created_at`, `updated_at`. For `notion`, `settings` holds `dataSourceId`, `dataSourceTitle`, `workspaceName` and `mapping` (the Notion column ids for type, date, tags and link, each or `null`). For `google_calendar`, `secret_ciphertext` is the OAuth refresh token and `settings` holds `calendarId` and `calendarTitle` ([Google Calendar sync](../features/google-calendar-sync.md)); the provider check was widened by `supabase/migrations/20261211120000_google_calendar_sync.sql`. Unique on (`user_id`, `provider`); deleted with the user. Service-only: RLS on, no policies, `anon` and `authenticated` have no privileges, so only the service-role key (admin API routes) reaches it. Migration `supabase/migrations/20261210120000_integration_connections.sql` |
| `notion_synced_insights` | One row per journal answer that has a page in Notion: `user_id`, `entry_id`, `field_id` (primary key together), `notion_page_id`, `content_hash`, `synced_at`. Keyed by entry and field rather than by `journal_responses.id` because saving an entry reinserts its responses. `entry_id` and `field_id` have no foreign key, so the row outlives a deleted entry or field and its Notion page can still be trashed; the row is deleted with the user. Service-only like `integration_connections` (RLS on, no policies, no client privileges) |
| `calendar_synced_blocks` | One row per plan block that has an event in Google Calendar: `user_id`, `plan_date`, `block_id` (primary key together), `calendar_id` (where the event is), `event_id`, `content_hash`, `synced_at`. No foreign key to `day_plans`, so the row outlives a removed block and its event can still be deleted; rows dated before today are deleted by the next sync run (their events stay). Service-only like `integration_connections`. Migration `supabase/migrations/20261211120000_google_calendar_sync.sql` |

## Database functions

### Transactional feature functions

- `start_workout`
- `finish_workout`
- `clone_workout_template`
- `save_workout_template`
- `log_saved_meal`
- `log_recipe`
- `save_knowledge_note`
- `create_project_with_home_note`

### Challenge and reward functions

- `create_personal_challenge`, `delete_personal_challenge`
- `admin_save_challenge_template` (cover via `p_cover_image_url`, day images inside `p_days`)
- `start_challenge_program`
- `restart_challenge_program`
- `complete_challenge_program_day(p_enrollment_id, p_note, p_journal_entry_id)` (refuses an automatic day whose rule is not met; links the reflection on a reflection day)
- `abandon_challenge_program`
- `sync_challenge_progress` (completes met automatic days, reports progress per active enrollment)
- `get_public_challenge` (the only challenge data `anon` can read; includes the cover and day images)
- `challenge_rule_count` (internal; no client role may execute it)
- `claim_system_quest_reward`
- `complete_custom_quest_reward`
- `complete_lesson_reward` (fixed XP and coins per id in `src/lib/lessons.ts`; raises `Unknown lesson id` for any other)
- `check_in_habit_reward`
- `undo_habit_check_in_reward`

### Utility/admin functions

- `admin_app_stats` — registered users and waitlist size
- `admin_signup_series` — waitlist entries and new accounts per UTC day since a date
- `save_push_subscription(p_endpoint, p_p256dh, p_auth, p_reminder)` — security definer upsert on `endpoint` for the signed-in user that turns on `p_reminder` (`evening_review` or `daily_plan`) and keeps the device's other switch. An endpoint already stored for another account moves to the current one with only `p_reminder` on, since an endpoint identifies one browser and that browser is now signed in as someone else. The three-argument form is kept for older clients and turns on the evening review
- `place_task_bet(p_task_id, p_stake)` — security definer. Places a bet for the signed-in user and returns `(bet_id, coins)`. Refuses with `bet:<reason>` (stake, not_found, completed, due_date, already_bet, daily_limit, coins); takes the stake from `city_states.coins` in the same transaction
- `settle_task_bets()` — security definer. Loses the user's open bets whose due day has passed, then returns every settled bet not reported yet, `(id, task_id, task_title, stake, status, payout, coins)`, and marks them reported
- Task triggers for bets: `tasks_settle_bet_on_completion` (after update, when a task becomes completed: won with twice the stake paid on or before the due day, lost after), `tasks_lock_bet_due_date` (before update of the due date: refuses while a bet is open), `tasks_lose_bet_on_delete` (before delete: loses an open bet). `task_bet_local_day(user)` gives the profile's day; not executable by clients
- `claim_daily_plan_reminders(p_grace_minutes)` — service role only. Returns `(user_id, endpoint, p256dh, auth)` for every device with `daily_plan` on of every user due a morning reminder now and records those users in `push_reminder_log`. Due: Daily Plan enabled with a `reminder_minutes`, reminder time within `p_grace_minutes` in the profile timezone (unknown zones count as UTC), today's `day_plans` note not committed (`ritual_completed_at` unset or unreadable), not claimed yet that day
- `claim_evening_review_reminders(p_grace_minutes)` — service role only. Returns `(user_id, template_id, endpoint, p256dh, auth)` for every device with `evening_review` on of every user due an evening review reminder now and records those users in `push_reminder_log` in the same statement. Due: ritual enabled with a template, window opened within `p_grace_minutes` in the profile timezone (unknown zones count as UTC), matching weekday, no complete entry with the template for the local day, not claimed yet that day
- `admin_landing_daily(p_since)` — landing-page page views, unique visitors, CTA clicks, visitors who clicked, and waitlist signups per UTC day since a date (days with events only)
- `admin_landing_breakdown(p_since)` — visitors and events per referrer host, UTM source, UTM campaign and device (page views), and per CTA (clicks); at most 25 labels per dimension, null label for none
- `record_landing_event(p_event, p_fingerprint, p_device, p_path, p_referrer_host, p_utm_source, p_utm_medium, p_utm_campaign, p_cta)` — security definer insert into `landing_events`; rotates the daily salt and stores `sha256(salt:fingerprint)` as the visitor hash. Executable by `anon` and `service_role` only
- `admin_activation_funnel(p_since)` — for accounts created since a date: signed up, onboarding completed, first task, first day plan, first completed habit log, and activity on a later calendar day (profile timezone). Counts derived from existing rows; no event table
- `admin_beta_feedback(p_limit)` — the latest `beta_feedback` rows (at most 500)
- `get_level`
- `get_city_tier`
- `xp_to_next_level`

Functions that mutate protected data validate the authenticated user and, for admin domains, the trusted app-metadata role.

## Migration inventory

Migrations currently cover:

1. Atomic reward claims and fixes.
2. Goals, a later admin restriction, and reopening them to all users.
3. Journal learnings and response insights.
4. Routines and later admin restriction.
5. Admin productivity, workout, and nutrition hubs.
6. Admin application statistics.
7. Daily challenge quests and challenge programs, their second iteration (completion rules, public slugs, sync, and fixes for the start-policy recursion and the admin participant check), personal challenges, which absorbed the daily-challenge quests (`quest_daily_logs` and the `quests.quest_type`/`challenge_*` columns are gone), and the reconciliation with the parallel challenge-engine migration (reflection days, one rule representation).
8. AI assistant consent.
9. Workout/nutrition daily-driver expansion.
10. Knowledge and projects.
11. The metadata-only exercise catalog import.
12. Skill categories (`habits`/`quests`/`xp_events`) and habit check-in reward RPCs, including the `xp_events.source_id` widening to `text` and the habit-dedup unique index.
13. First-cohort readiness: `beta_feedback` and the admin activation and feedback functions (`20261025120000_beta_feedback_and_activation.sql`).
14. Standalone metrics: `metrics`, `metric_values`, the migration-only `metric_legacy_fields`, the one-time conversion of tracked journal fields and the re-runnable `backfill_metric_values()` (`20261101120000_create_standalone_metrics.sql`, `20261101120100_migrate_tracked_metrics.sql`).
15. Carry-over flag: `20261220120000_evening_review_tomorrow_focus.sql` sets `config.tomorrowFocus` on the Evening Review's focus field.
16. Weekly Plan roles: `20261225120000_weekly_plan_field_roles.sql` sets `config.weeklyRole` on the seeded Weekly Plan's theme and outcome fields.
17. Personalization: `20261227120000_user_personalization.sql` creates `user_personalization` with own-row policies; `20261227130000_focus_details.sql` adds `focus_details`, and `20261227140000_focus_areas_no_limit.sql` lifts the limit of three areas. `20261231120000_streak_goal.sql` adds `streak_goal` (1 to 1000, or null).


Apply migrations strictly in filename timestamp order.

## Type maintenance

After changing the database:

1. Add an additive migration.
2. Add/verify RLS policies and explicit grants.
3. Regenerate Supabase TypeScript types where possible.
4. Reconcile any handwritten `MutableTable` definitions.
5. Run `npx tsc --noEmit`.
6. Add RLS tests for owner, foreign user, non-admin, and system-record behavior.

### Projects workspace additions

Migration `20261003084218_projects_usability.sql` adds `project_areas` (owner/name), `projects.area_id`, `status_before_archive`, `board_version`, and `project_links` (owner/project/title, web URL, description, order). Composite foreign keys reject foreign areas/projects. `project_overview` is an invoker-secured view with complete main-task counts. Existing projects receive no automatic area assignment.

`create_project_with_home_note` retains the original four arguments and adds optional description, health, start/target dates, color and area. There is one signature rather than ambiguous overloads. `get_project_board` returns a JSON snapshot of version and all project tasks. `reorder_project_tasks` checks the expected version and exact main-task ID set, then commits status/dense per-column order atomically. Every task write invalidates the board version.

`save_project_task`, `assign_project_task` and `delete_project_task` operate on a main task/checklist atomically, validating ownership and the expected task timestamp. Immediate validation prevents cycles/nested checklists; deferred validation ensures the family has one project after a move. Child mutations invalidate open parent editors. Deleting from any Tasks entry point deletes children instead of promoting them. `create_project_note` atomically creates/links a Knowledge note; `reorder_project_links` verifies the exact link ID set. All RPCs use security invoker and explicit authenticated execution grants. Mapped contracts live in `src/lib/supabase/database.types.ts`; UI-facing types live in `src/lib/projects/project-workspace.ts`.

## Personal contacts
The contacts_management migration adds owner-scoped profiles/channels, groups, explicit relationship types/pairs, shared events/interactions, occurrence state and links to existing Tasks/Knowledge. Composite owner FKs and admin RLS protect every entity; new FK access paths are indexed. See features/contacts.md for recurrence, deletion and consistency rules.

## Personal Academy course

The optional `entrepreneurial-information-systems` path uses the existing version/unit/lesson/exercise/enrollment tables. No new table or column is introduced. Optional visual blocks, product/company perspectives and reflection practice duration live in exercise `content` JSONB. `20261029191235_learning_academy.sql` accepts the fourth path, rejects unknown/duplicate IDs and protects learner RPCs with trusted-admin wrappers. Existing version pinning and transactional rewards are retained. The migration contains no seed or publication.

## Landing-page traffic

Migration `20261110120000_landing_page_traffic.sql` adds `landing_events`, `landing_visitor_salts`, `record_landing_event`, `admin_landing_daily` and `admin_landing_breakdown`. It is additive and touches no existing table. Check constraints hold the event list (`pageview`, `cta_click`, `waitlist_signup`), the device list (`mobile`, `tablet`, `desktop`, `other`), the CTA name format, a 64-character hex `visitor_hash`, and lengths (path 200, referrer host 120, UTM labels 100). Days are UTC. Because the salt changes every UTC day, a distinct count of `visitor_hash` over a range equals the sum of daily unique visitors. Mapped function contracts are in `src/lib/supabase/database.types.ts`; aggregation in `src/lib/landing-analytics.ts`. See [Landing-page traffic](../features/landing-traffic.md).
