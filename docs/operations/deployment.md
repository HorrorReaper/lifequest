# Deployment and production

## Current model

LifeQuest is deployed to Vercel through the GitHub repository's external Vercel integration. The production branch is `master`.

There is no checked-in `vercel.json`, deployment workflow, or infrastructure-as-code file. Vercel project settings, domains, environment variables, and Git integration therefore live outside this repository.

## Pre-deployment checklist

From a clean `master` worktree:

```bash
git pull --ff-only origin master
npm ci
npm run test
npx tsc --noEmit
npm run lint
git diff --check
npm run build
```

Also verify:

- New migrations have been reviewed and applied to the correct Supabase project.
- Required production environment variables exist in Vercel.
- Admin app metadata is correct in production Auth.
- No service/API key appears in a `NEXT_PUBLIC_` variable.
- Provider terms/attribution still match the implementation.
- Production smoke tests use a test account where destructive actions are involved.

## Environment variables

### Required

```text
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
```

### Product configuration

```text
NEXT_PUBLIC_IS_MVP
NEXT_PUBLIC_APP_URL
ADMIN_EMAILS
ADMIN_USER_IDS
```

### Optional AI

```text
OPENROUTER_API_KEY
OPENROUTER_MODEL
OPENROUTER_SITE_URL
```

### Optional nutrition providers

```text
USDA_FDC_API_KEY
OPEN_FOOD_FACTS_USER_AGENT
```

### Push notifications

```text
NEXT_PUBLIC_VAPID_PUBLIC_KEY
VAPID_PRIVATE_KEY
VAPID_SUBJECT
CRON_SECRET
```

The scheduled reminder also needs `SUPABASE_SECRET_KEY` (see Account deletion below). Set the same key pair in Preview and Production when they share the database: a subscription created with one public key cannot be pushed with another pair. Rotating the pair invalidates all stored subscriptions.

### Account deletion

```text
SUPABASE_SECRET_KEY
```

`SUPABASE_SERVICE_ROLE_KEY` remains a legacy fallback.

### Integrations (admin experiment)

```text
INTEGRATIONS_ENCRYPTION_KEY
GOOGLE_CALENDAR_CLIENT_ID
GOOGLE_CALENDAR_CLIENT_SECRET
```

Server-only, 32 bytes as base64, used to encrypt the secrets stored for the [Notion export](../features/notion-export.md). Generate it once with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` and set the same value in every environment that shares a database: a secret encrypted with one key cannot be read with another, and changing the key means each admin has to connect again. Without a valid key the Notion routes answer `503` and nothing is stored. The integration also needs the service-role key above (`SUPABASE_SECRET_KEY`), because its tables are service-only.

`GOOGLE_CALENDAR_CLIENT_ID` and `GOOGLE_CALENDAR_CLIENT_SECRET` are the OAuth client of the [Google Calendar sync](../features/google-calendar-sync.md#setup), server-only. Its redirect URI is `<NEXT_PUBLIC_APP_URL>/api/integrations/google-calendar/callback` and must be registered exactly in Google Cloud, so `NEXT_PUBLIC_APP_URL` has to be the public URL of each environment that offers it. Without any of these, the encryption key or the service-role key, the Google Calendar routes answer `503` and the card says it is not configured.

Configure variables separately for Preview and Production as appropriate. A Vercel environment-variable change requires a new deployment to affect the built application.

## Database release order

For a release containing an additive migration:

1. Back up or confirm recovery options.
2. Test the migration against a representative non-production database.
3. Apply the additive/backward-compatible migration.
4. Deploy application code.
5. Run authenticated smoke tests.
6. Review Supabase logs and advisors.

Avoid deploying browser code that requires a column/function before the database has it. For destructive or incompatible changes, use expand-and-contract across multiple releases.

The first-cohort release (`feat/first-cohort-readiness`) adds `supabase/migrations/20261025120000_beta_feedback_and_activation.sql`. It is additive. Without it the app still works, except that "Send feedback" shows its failure message and the Beta activation card on `/admin/tools` says the numbers are not available yet; apply it before inviting the cohort.

The landing-page traffic release adds `supabase/migrations/20261110120000_landing_page_traffic.sql`. It is additive. Without it the landing page still works and `/api/landing-events` answers 204 while logging the failed insert, signups are still saved, and the Landing page traffic card on `/admin/tools` names the migration to apply. Apply it before deploying so no visits are lost.

The push notifications release adds `supabase/migrations/20261115120000_push_subscriptions.sql`. It is additive. Without it, turning on reminders in Settings fails with "Could not turn reminders on" and nothing else is affected. Apply it and set the three VAPID variables before deploying.

The personalization release adds `supabase/migrations/20261227120000_user_personalization.sql`, `supabase/migrations/20261227130000_focus_details.sql` and `supabase/migrations/20261227140000_focus_areas_no_limit.sql`, in this order. They are additive and can be applied before or after the deployment. Without the first two, or without the third for more than three areas, onboarding still creates the chosen habits but forgets the focus areas, and saving them in Settings fails with a message.

The scheduled reminder adds `20261115130000_evening_review_reminders.sql`, also additive. After applying it and setting `CRON_SECRET` and `SUPABASE_SECRET_KEY`, schedule the job once in the Supabase SQL editor as described in [Push notifications](../features/push-notifications.md#scheduler). Without the schedule nothing is sent; without the migration the route answers `500` on each run and nothing else is affected.

The morning reminder adds `20261118120000_daily_plan_reminders.sql`. Apply it before deploying: the new Settings card saves with the four-argument `save_push_subscription` and reads the per-reminder columns, so without it turning a reminder on fails. Existing devices keep the evening review and get no morning reminder until the user turns it on. The existing `pg_cron` job keeps working, since `/api/push/evening-review` now runs both reminders; point it at `/api/push/reminders` when convenient ([Scheduler](../features/push-notifications.md#scheduler)).


The Notion export adds `supabase/migrations/20261210120000_integration_connections.sql` (`integration_connections` and `notion_synced_insights`). It is additive. Apply it and set `INTEGRATIONS_ENCRYPTION_KEY` before deploying, and make sure `NEXT_PUBLIC_APP_URL` is the public URL, since the "Link back" column in Notion is built from it (otherwise from the origin of the sync request). Without the key the Settings card for admins says the integration is not configured; without the migration the routes fail with a `500` and the card says "Notion is unavailable right now." In both cases `notionSyncEnabled` returns false and nothing else is affected.

The Google Calendar sync adds `supabase/migrations/20261211120000_google_calendar_sync.sql`: it widens the `integration_connections` provider check to `google_calendar` and adds `calendar_synced_blocks`. It is additive and needs the Notion migration first. Without it, connecting fails at the callback (`reason=failed`) and `calendarSyncEnabled` returns false; nothing else is affected.
The prompt library adds `supabase/migrations/20261228120000_prompt_library.sql` (a column on `journal_entries` and a system template). It is additive. Apply it before deploying: without it the prompts can be read, but opening one leads back to `/journal`. Everything else, including "Need a prompt?" and the public pages, works without it.

The streak goal adds `supabase/migrations/20261231120000_streak_goal.sql` (a nullable column on `user_personalization`). It is additive and can be applied before or after the deployment. Without it nobody has a goal, and "Plant my flag" ends in "Your flag could not be saved."; everything else works.

`supabase/migrations/20270102120000_new_user_blockers.sql` opens goals to every user and lets the eight habit lessons be completed. It changes policies and one function, touches no rows, can be run more than once, and can be applied before or after the deployment. Without it, creating a goal fails for everyone but admins (which also blocks the challenge day that counts goals), and those lessons end in "could not be saved".

`supabase/migrations/20270102150000_one_weekly_review.sql` switches off the older of two built-in templates called "Weekly Review". It deletes nothing, can be run more than once, and can be applied before or after the deployment. Without it both are offered.

Two files share the timestamp `20260922120000`; one of them was missed in production that way. Give every new migration a timestamp of its own.

## Supabase Auth email setup

Sign-up confirmation and password reset depend on settings in the Supabase dashboard that are not in the repository. Do them in this order, so no email ever points at a route that is not deployed yet:

1. Deploy the code with `/auth/confirm` (`src/app/auth/confirm/route.ts`). Links from the default templates keep working through `/auth/callback` in the meantime.
2. Authentication → URL Configuration: Site URL `https://uselifequest.com`; Redirect URLs include `https://uselifequest.com/**` (and `http://localhost:3000/**` for local development). The templates build their links from the Site URL, and `redirectTo` values outside the list are ignored.
3. Authentication → Emails → SMTP Settings: turn on custom SMTP with a verified sender domain (for example Resend: host `smtp.resend.com`, port `465`, user `resend`, password a Resend API key, sender `no-reply@uselifequest.com`). Supabase's built-in mailer only delivers to the project's team members and sends very few emails per hour. Then raise the email rate limit under Authentication → Rate Limits.
4. Authentication → Email Templates: set the subject and paste the content of the file from `supabase/templates/` for "Confirm signup", "Reset password" and "Magic link". Subjects and files are listed in [Authentication](../backend/auth-security.md#email-links).
5. Check: request a password reset for your own account on one device and open the email on another. It must land on `/reset-password`.
6. Authentication → Sign In / Providers → Email: turn on "Confirm email". Accounts created while it was off were confirmed automatically and are not affected.
7. Check: sign up with a new address, open the confirmation email on a second device, and land on `/onboarding`. Delete that account afterwards in Authentication → Users.

## Production smoke test

After Vercel reports Ready:

1. Open the production URL in a private window.
2. Verify landing, login, callback, and onboarding routing.
3. Sign in as a normal user and test dashboard, Today Plan, task, habit, and journal reads.
4. Verify a journal submission and refresh.
5. Verify Settings and timezone.
6. Sign in as the trusted admin and open each admin section.
7. Run one reversible workout/nutrition operation.
8. Check browser console, Vercel function logs, and Supabase logs.

Do not use account deletion, destructive project deletion, or large provider imports as routine production smoke tests.

## Rollback

Application rollback:

- Redeploy the last known-good Vercel deployment, or revert the faulty commit on `master`.

Database rollback:

- Prefer a forward-fix migration.
- Do not blindly reverse a migration after production writes may depend on it.
- Restore from backup only for severe integrity incidents and after assessing data loss.

If application and database versions become incompatible, first restore service by deploying a code version compatible with the current schema.

## Monitoring

At minimum, review:

- Vercel build and function errors.
- Supabase Auth/Postgres/API logs.
- External provider failures and timeouts.
- RLS denials from trusted admin flows.
- Duplicate XP/coin events.
- Failed multi-table browser workflows listed in known constraints.

The repository does not currently include a dedicated error-monitoring or analytics service.

## PWA note

`public/manifest.json` provides standalone metadata. The referenced PNG icons under `public/icons/` are currently missing, and there is no service worker/offline application shell. Treat LifeQuest as an installable web manifest, not a complete offline PWA.


## Projects workspace release

The user confirmed that Staging and Production share the LifeQuest Supabase database. Apply the reviewed `projects_usability` migration before deploying the feature branch to Staging; local disposable-Postgres integration tests must pass first. The original four-argument project creation call stays compatible. Tables, columns and functions are added without copying or deleting existing projects. Release the application only after schema/RPC verification. Rolling application code back leaves the additive schema in place; do not drop the new tables or revert the task-family safeguards as a rollback shortcut.

The follow-up `20261003084708_projects_workspace_indexes.sql` covers project/owner foreign keys and uses explicit auth initplans for new policies. Local migration filenames match the remote migration-history versions. The initial migration and this follow-up were applied to the shared LifeQuest database after disposable-Postgres tests. A rollback-only smoke transaction verified creation fields, checklist status sync, board conflicts, detachment, archive state and normal-user denial on the deployed schema. No test projects were retained. Security-advisor findings were unchanged from the pre-migration baseline; performance-advisor findings for new foreign keys/policies were resolved (new indices may appear as unused until real traffic uses them).
The generated `supabase/.temp/` CLI cache is ignored and is not part of the release.

Contacts rollout requires contacts_management before deploying the new routes and Calendar source. Staging/Production share a database; verify migrations locally first, apply the additive schema, verify deployed RPCs with a rollback-only smoke transaction, then publish the application. Application rollback leaves contact tables intact.

The contacts_management migration was applied to the shared LifeQuest database as 20261004193855 after disposable Postgres tests. A deployed-schema smoke transaction checked shared occasions, idempotent task creation, note unlinking, archive visibility and normal-user denial, then rolled back all test data. Advisor checks found no new Contacts security warnings; new indexes can appear unused before regular traffic.

## Admin Academy rollout

Apply `20261029191235_learning_academy.sql` to the intended Supabase environment before saving the optional fourth course. Confirm the intended admin has trusted `app_metadata.role = admin`; email/route allowlisting alone is insufficient. The migration does not change account roles, seed content or publish drafts. Legacy article rewards and shared Toolbox operations are unaffected.

After deployment, `/learn` offers the authored personal course as a labelled device-only preview if it has no published version. In Learning Studio, use Add personal course, inspect Preview draft, Save draft and explicitly Publish. Existing enrollments stay pinned to their prior versions. Verify normal users and normal-user preview retain the original Library and cannot call course RPCs. A code deployment without the database migration does not establish that backend role boundary.

## Standalone metrics rollout

Pre-flight, before applying anything: run this read-only query and confirm it returns 0.

```sql
select count(*) from public.template_fields f
join public.journal_templates t on t.id = f.template_id
where f.config->>'track_as_metric' = 'true' and t.user_id is null;
```

The migration only converts fields on user-owned templates. A non-zero count means tracked fields on system templates would be silently skipped, so the rollout is blocked until a per-entry-user variant of Part A exists.

Apply `20261101120000_create_standalone_metrics.sql` and `20261101120100_migrate_tracked_metrics.sql` in that order, then deploy. A preview or deployment of this code against a database without these tables keeps the dashboard and the chat working with empty metric sections, but `/journal/metrics` and the metric pages show the error page. The second migration creates the metrics from tracked journal fields (once) and runs `public.backfill_metric_values()` at its end. Staging and Production share one database, so until the new code is live the old code keeps writing tracked values only to `journal_responses`. Right after the new code reaches Production, run `select public.backfill_metric_values();` once more (as the migration role, for example in the Supabase SQL editor) to copy the values written in that window; it is safe to repeat and never replaces a directly entered value. It also copies values for entries edited in that window. A day value that came from a journal entry and that the user deleted during the window comes back, because the entry still holds the number. The re-run can also revert a value the user corrected in the value dialog during the window, because the source entry is the same and the number differs. Targets that the old code changed during the window are not carried over, since the data migration copies them once. Applying the second migration file again does not recreate metrics (Part A skips itself once `metric_legacy_fields` has rows), but prefer the single function call. Dropping `metric_targets`, `metric_legacy_fields` and the function happens in a later migration, which is not part of this release.

## Library focus timer

Apply `20261029203006_library_focus_timer.sql` before deploying the Toolbox timer or updated admin timer. It adds owner SELECT and authenticated server-timed RPCs, preserving existing admin policies for compatibility. It has no dependency on the optional Academy migration and changes no existing sessions or roles. Verify normal-user start/resume/complete/cancel and admin return navigation. Rolling the frontend back is compatible with the additive migration; do not remove the RPCs while the new clients are deployed.

Apply `20261110170036_focus_task_commitments.sql` before deploying the full-screen Toolbox flow. It adds the ordered task IDs and a dedicated start RPC. Verify choosing one to three existing tasks and direct resume.

Apply `20261110184928_fix_focus_session_finish.sql` before deploying the expired-block controls. It replaces the finish RPC in place so existing clients can also close sessions against the text XP reference. Verify both closing actions and the ability to start a new block afterward.
