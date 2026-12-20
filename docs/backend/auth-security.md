# Authentication, authorization, and privacy

## Authentication

LifeQuest uses Supabase Auth with cookie-backed SSR sessions.

Supported entry flows include:

- Email/password sign-in and sign-up.
- Google OAuth.
- Password reset (`resetPasswordForEmail` from `/login`, completed at `/reset-password`).
- Google OAuth callback at `/auth/callback`.
- Email-link landing at `/auth/confirm` (confirm sign-up, reset password, magic link).

Both routes end the same way (`src/lib/auth-landing.ts`): they create the profile row if it is missing and send the user to onboarding, the dashboard, or an explicit `next` target.

### Email links

`/auth/callback` (`src/app/auth/callback/route.ts`) exchanges a PKCE `code`. The exchange needs the code-verifier cookie stored by the browser that asked for the email, so a link opened on another device or in another browser fails. Supabase's default templates (`{{ .ConfirmationURL }}`) produce exactly such links.

`/auth/confirm` (`src/app/auth/confirm/route.ts`) instead receives `token_hash` and `type` and calls `verifyOtp` itself. Nothing from the original browser is needed, so confirmation and reset links work on any device. Accepted types: `email`, `signup`, `invite`, `magiclink`, `recovery`, `email_change`. Anything else, or a missing token, goes to `/login?error=link_expired` without calling Supabase.

Where the user lands:

| Link | Success | Expired, used or unknown token |
| --- | --- | --- |
| `type=recovery` | `/reset-password`, whatever `next` says | `/login?error=reset_link_invalid` (the form opens in reset mode) |
| other types | safe `next`, else `/onboarding` or `/dashboard` | `/login?error=link_expired` |

Any other verification error goes to `/login?error=auth_callback_failed`. `/auth/callback` also sends Supabase's `error_code=otp_expired` (an expired link from the default template) to `/login?error=link_expired` instead of the generic message.

Links only point at `/auth/confirm` once the templates below are pasted into Supabase (Authentication → Email Templates). They use `{{ .SiteURL }}`, so the Site URL must be the production origin.

Confirm signup (subject: `Confirm your LifeQuest account`):

```html
<h2>Confirm your email</h2>
<p>Welcome to LifeQuest. Confirm your email address to start your trail:</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email">Confirm my email</a></p>
<p>If you did not sign up for LifeQuest, you can ignore this email.</p>
```

Reset password (subject: `Reset your LifeQuest password`):

```html
<h2>Reset your password</h2>
<p>Someone asked to reset the password of your LifeQuest account. Choose a new one here:</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">Choose a new password</a></p>
<p>If you did not ask for this, ignore this email. Your password stays the same.</p>
```

Magic link (subject: `Your LifeQuest sign-in link`). The app does not send magic links today; the template only matters if that changes:

```html
<h2>Sign in to LifeQuest</h2>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=magiclink">Sign in</a></p>
<p>If you did not ask for this, you can ignore this email.</p>
```

The app does not offer email changes or invites either, so those templates can stay as they are.

The order of the Supabase dashboard steps is in [Deployment](../operations/deployment.md#supabase-auth-email-setup).

### Error messages

The forms never show Supabase's `error.message`: it is written for developers, and some of it says more than a sign-in form should ("User already registered"). `describeAuthError` (`src/lib/auth-errors.ts`) maps the stable `error.code` to LifeQuest's wording and falls back to "Something went wrong. Please try again." for anything unknown. `src/components/auth/login-form.tsx` and `src/components/auth/reset-password-form.tsx` both use it.

- `invalid_credentials`: "Wrong email or password." (one message for an unknown address and a wrong password).
- `email_not_confirmed`: asks to confirm first and shows a "Resend confirmation email" button, which calls `auth.resend({ type: 'signup' })` for the typed address.
- `user_already_exists` / `email_exists`: "We could not create an account with this email. If you already have one, sign in or reset your password." Supabase only returns this while email confirmation is off. With it on, a sign-up for a known address looks like a new one and no mail is sent, so the form's "Check your email" line also tells people with an account to sign in or reset their password.
- `over_email_send_rate_limit`, `over_request_rate_limit`: wait a minute and try again.
- `weak_password`: names the 8-character minimum, or says the password appeared in a breach when Supabase's leaked-password check (`reasons: ['pwned']`) rejected it.
- `same_password`: the new password must differ from the old one.
- A network failure (`AuthRetryableFetchError`): check the connection.
- An expired session on the new-password form: the reset link has expired, request a new one.

The reset-request form always answers "If an account exists for that email, a reset link is on its way." on success, so it does not reveal whether an address has an account.

`next` is attacker-controllable input, since it comes straight from the URL. `src/lib/auth-redirect.ts` (`safeNextPath`) only accepts a same-origin absolute path and rejects protocol-relative values such as `//evil.com` or the `/\evil.com` variant browsers normalize into one, so the callback cannot be turned into an open redirect.

`/reset-password` itself requires a live Supabase session (the one the recovery link establishes). Without one it redirects to `/login?error=reset_link_invalid`; it does not accept or validate a token directly.

## Session middleware

`src/proxy.ts` applies Supabase session handling to every authenticated route group:

- `/dashboard`, `/dashboard2`
- `/admin`
- `/journal`
- `/plan`
- `/city`
- `/settings`
- `/routines`
- `/onboarding`
- `/tasks`
- `/habits`
- `/quests`
- `/learn`, `/learnings`
- `/analytics`
- `/jarvis`
- `/api`

A route left out of this matcher does not get its Supabase session refreshed (an expired access token sends the user to `/login` even though the refresh token is still valid) and the onboarding gate does not apply to it. Any new top-level authenticated route must be added here.

The middleware:

1. Refreshes Supabase cookies when needed.
2. Redirects an unauthenticated protected request to `/login`.
3. Loads the profile for authenticated users.
4. Redirects incomplete profiles to `/onboarding`.

Public short-circuits are `/`, `/login`, `/auth/callback`, `/auth/confirm`, `/api/waitlist`, `/api/landing-events`, `/api/push/reminders` and `/api/push/evening-review`. The API routes are listed because `/api/:path*` is in the proxy matcher; without the entry a request without a session would be redirected to `/login`. The two push routes are called by the scheduler and guard themselves with `CRON_SECRET`.

A signed-out request to `/jarvis` or below is redirected to `/login?next=<path>` (`loginNextFor` in `src/lib/auth-redirect.ts`). `/login` (`src/app/login/page.tsx`) passes the value through `safeNextPath` and then `loginNextFor`, so only a safe `/jarvis` path or one below it reaches `LoginForm`; any other `next` is dropped and the user lands on the dashboard as usual. `LoginForm` returns to that path after a password sign-in and forwards it to `/auth/callback` for Google sign-in. Narrowing it keeps a crafted `/login?next=...` link from sending a freshly signed-in user to an arbitrary page of the app; the password-reset link does not go through `/login`, it targets `/auth/confirm?type=recovery` (or, with Supabase's default template, `/auth/callback?next=/reset-password`) directly. `safeNextPath` rejects control characters, whitespace and backslashes anywhere in the value and requires the path to resolve to the same origin, because URL parsers strip tabs and newlines and would otherwise turn `/<TAB>/evil.com` into a cross-origin target.

Server pages and route handlers still call `auth.getUser()` themselves. Middleware is routing/session support, not the only authorization control.

## Admin concepts

LifeQuest has two separate admin checks.

### Route admin

`isAdminUser` returns true for:

- `app_metadata.role === "admin"`, or
- Email in the server-only `ADMIN_EMAILS`, or
- User ID in the server-only `ADMIN_USER_IDS`.

This permits access to the admin shell during development or recovery.

### Trusted admin

A trusted admin has:

```text
user.app_metadata.role = admin
```

This JWT claim is used by Supabase RLS, protected RPCs, `admin_app_stats`, workout/nutrition storage, and all nutrition food APIs.

Admin-only API routes (the nutrition food routes under `src/app/api/admin/nutrition/` and `PATCH /api/admin/templates/[id]/insight-defaults`) call `authenticatedAdminApi()` from `src/lib/admin-api.ts`. It answers 401 without a signed-in user and 403 unless `isAdminUser` is true and the JWT carries the trusted `admin` role; otherwise it returns the user and their session client. Server code that must read or write tables the browser never reaches uses `createServiceClient()` from `src/lib/supabase/service.ts`, the shared service-role client (`SUPABASE_SECRET_KEY`, falling back to `SUPABASE_SERVICE_ROLE_KEY`); it returns `null` when no key is configured. The insight-defaults route uses that client to write `template_fields` rows of system templates, after checking that the template is a system template and limiting the write to `config.defaultInsightType`.

The distinction is intentional:

```text
Route allowlist
  └── can render /admin

Trusted app_metadata role
  ├── can render /admin
  ├── passes protected RLS
  ├── can call protected RPCs
  └── can use nutrition provider APIs
```

Never use `user_metadata` for authorization because users can modify it.

## Setting the trusted claim

Use a privileged Supabase administration channel:

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
  || '{"role":"admin"}'::jsonb
where email = 'patrick@example.com';
```

The user must sign out and back in so a new JWT includes the claim.

## Row Level Security

Expected policy patterns:

- Personal rows: authenticated user can access only rows whose `user_id = auth.uid()`.
- Profile: user can access only the profile whose `id = auth.uid()`.
- System journal templates: authenticated users can read; browser mutation is denied.
- System exercises: trusted admins can read them alongside their own custom exercises; browser mutation is denied.
- Admin domains: both ownership and trusted admin claim are required.
- Foreign user IDs supplied by the browser are rejected by policy.
- Write-only inbox: `beta_feedback` lets a user insert rows with their own `user_id` and has no select policy, so feedback cannot be read back through the API, even by its author. The trusted-admin function `admin_beta_feedback` is the only reader, and `admin_activation_funnel` returns counts only. The funnel is derived from existing tables on purpose: an event log would have meant a second copy of activity, and task titles, journal text or free answers must not end up in analytics.


Security Invoker functions execute under the caller's role and should perform explicit ownership/claim checks before mutation.

## Supabase keys

### Publishable key

`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is intentionally available to the browser. It is safe only when every exposed table/function has correct RLS and grants.

### Secret/service-role key

`SUPABASE_SECRET_KEY` or the legacy service-role fallback is used in `DELETE /api/account` and in `/api/push/reminders` (also served at `/api/push/evening-review`). `SUPABASE_SERVICE_ROLE_KEY` is also preferred, when set, by `createPublicRouteClient` (`src/lib/supabase/public-route-client.ts`) for `/api/waitlist` and `/api/landing-events`, which otherwise fall back to the publishable key.

Rules:

- Never prefix it with `NEXT_PUBLIC_`.
- Never import it into a Client Component.
- Never include it in logs, screenshots, fixtures, or documentation examples.
- Never use it to bypass RLS for normal feature code.

## Server-only providers

The browser never receives:

- OpenRouter API key.
- USDA API key.
- Supabase secret/service-role key.

Open Food Facts does not require a secret, but requests still go through the server to apply normalization, identification, timeout, and user-agent behavior consistently.

## AI privacy

The contextual chatbot is:

- Admin-only.
- Disabled until the user explicitly enables it.
- Blocked unless `ai_consent_at` is recorded.

The server can send bounded recent task, habit, and journal context to OpenRouter. This should be clearly disclosed in the Settings consent copy.

The model returns a structured decision. The server validates available action types and ownership before applying an action.

## Account deletion

Deletion requires:

- Current authenticated session.
- Same-origin request when an Origin header is present.
- Exact email confirmation.
- A server-only Supabase Admin credential.

The route globally signs out the user, then deletes the Auth user. Database cleanup depends on foreign-key cascade policies in the deployed schema.

## Data stored in the browser

| Storage | Data |
| --- | --- |
| `sessionStorage` | Mobile journal drafts; Today Plan drafts |
| `localStorage` | Knowledge note drafts; theme-related browser preference where applicable |
| React memory | Unsaved active-workout set values |
| Auth cookies | Supabase session tokens managed by SSR helpers |

These drafts can contain sensitive personal text. Do not move them into shared analytics, logs, or error reports.

The landing-page traffic tracker stores nothing in the browser (see below).

## Push notifications

Web push for the evening review reminder ([Push notifications](../features/push-notifications.md)):

- **Opt-in per device.** Nothing is subscribed until the user flips the switch in Settings, which also triggers the browser's own permission prompt.
- **Minimal data.** `push_subscriptions` holds only what the Web Push protocol needs: the push service endpoint (an opaque URL at Google, Mozilla or Apple) and the browser's public keys. No user agent, IP or device name. Rows are deleted with the account (`on delete cascade`), when the user turns the switch off, or when a push service reports them gone.
- **RLS.** Users read and delete their own rows and may only update `last_sent_at` and the two reminder switches (`evening_review`, `daily_plan`); a check keeps at least one switch on. They cannot insert directly; `save_push_subscription` inserts for `auth.uid()` only.
- **Payload content.** Pushes go through the browser vendor's push service, encrypted end to end with the browser's keys. Keep journal text and other personal content out of payloads anyway; a title, a short line and a path are enough.
- **Keys.** `VAPID_PRIVATE_KEY` signs pushes and stays server-only; only the public key carries the `NEXT_PUBLIC_` prefix.
- **Notification clicks** open only paths on the site, never another origin.
- **Scheduled sending.** `/api/push/reminders` (and its old address `/api/push/evening-review`) accepts only `Authorization: Bearer <CRON_SECRET>` (constant-time comparison) and uses the Supabase secret key, because it reads every user's devices. `claim_daily_plan_reminders` and `claim_evening_review_reminders` are executable by `service_role` only, and `push_reminder_log` has no client privileges. The secret for `pg_cron` is kept in Supabase Vault, not in a migration.

## Task bets

- **Coins move only in the database.** `place_task_bet`, `settle_task_bets` and the task triggers are security definer functions; `task_bets` has a select policy for the owner and no client insert, update or delete privileges, so a browser can ask for a bet but never write a balance or a result.
- **Ownership.** `place_task_bet` only finds tasks of `auth.uid()` (`bet:not_found` otherwise) and settles only that user's bets.
- **Limits.** Stake 1-20, one bet per task ever, three new bets per local day, enforced in the function rather than the UI.

## Landing-page traffic

The landing page counts visits without cookies, browser storage or a third party, so it needs no consent banner ([Landing-page traffic](../features/landing-traffic.md)). The boundaries:

- **No IP or user agent at rest.** `/api/landing-events` and `/api/waitlist` hash `IP|user agent` with SHA-256 in the route and send only the hash. `record_landing_event` hashes it again with a salt that exists for one UTC day and is deleted when the next day's salt is created. Once the salt is gone, the stored `visitor_hash` cannot be recomputed from an address, and hashes from different days cannot be linked.
- **Minimal fields.** Referrer host only, short UTM labels, a four-value device bucket, a CTA name. No full URL, screen data, language or location.
- **Opt-out respected.** Global Privacy Control and `Do Not Track: 1` stop the tracker in the browser.
- **No direct table access.** `landing_events` and `landing_visitor_salts` have RLS on and no policies, and `anon`/`authenticated` have no table privileges. Writes go through `record_landing_event` (security definer, executable by `anon` and `service_role` only), reads through `admin_landing_daily` and `admin_landing_breakdown`, which return counts to a trusted admin and nothing to anyone else.
- **Why `anon` may execute the insert function.** The route uses the publishable key until `SUPABASE_SERVICE_ROLE_KEY` is set. Someone could therefore call `record_landing_event` directly and skip the route's bot filter and rate limit; the function still enforces the event list, field lengths and hash format, and can only add rows, never read them. Once the service-role key is set in every environment, revoking `anon` execute closes that path.

## Integrations (Notion export, Google Calendar sync)

The [Notion export](../features/notion-export.md) and the [Google Calendar sync](../features/google-calendar-sync.md) store a third party's secret, so their boundaries are strict. The first four bullets are written for Notion; the last one adds what Google Calendar does differently:

- **Admin only, in two layers.** `src/app/api/integrations/notion/` routes call `notionRouteContext()` (`src/lib/integrations/notion/route-context.ts`), which runs `authenticatedAdminApi()` first: 401 without a user, 403 unless the user is a trusted admin (`isAdminUser` and `app_metadata.role = admin`). The after-save trigger (`notionSyncEnabled`) uses the same two conditions, so a normal user's journal save makes no extra request. The Settings card is only an interface filter: it is shown when `showAdminUi` is true (`isAdminUser`, which also accepts the `ADMIN_EMAILS` / `ADMIN_USER_IDS` allowlists, and not while previewing as a normal user; `src/app/(app)/settings/page.tsx`). An allowlisted admin without the trusted role sees the card but every call answers 403 "Trusted admin access required.", which the card shows.
- **Service-only tables.** `integration_connections` and `notion_synced_insights` have RLS on, no policies and no privileges for `anon` or `authenticated`. The browser can never read them, the ciphertext included. Only the routes reach them, through the service-role client; a route answers `503` when `INTEGRATIONS_ENCRYPTION_KEY` or the service key is missing, so nothing runs half configured.
- **The secret is encrypted before it is stored** (AES-256-GCM, random IV, key in `INTEGRATIONS_ENCRYPTION_KEY`, `src/lib/integrations/crypto.ts`), decrypted only inside a request, and never returned by `GET /api/integrations/notion`, logged or put in an error message (`describeNotionError`). Why: a database dump, backup or a leaked service key alone then does not hand over a workspace token.
- **Scope of what is sent.** Only the user's own answers labelled win, idea or learning, read with the admin's session client under the usual RLS, plus the entry link; never other users' data.
- **Google Calendar** follows the same rules: the `src/app/api/integrations/google-calendar/` routes call `calendarRouteContext()` (`src/lib/integrations/google-calendar/route-context.ts`), which runs `authenticatedAdminApi()` first (`connect` and `callback` are opened as pages, so they redirect to Settings with a reason code instead of answering 401/403); `calendar_synced_blocks` is service-only like the other two tables (RLS on, no policies, no privileges for `anon` or `authenticated`); the after-save switch is `calendarSyncEnabled`. The stored secret is the OAuth refresh token, encrypted the same way; access tokens live only inside a request. The OAuth flow uses a random `state` and a PKCE verifier (S256), kept in an httpOnly, `SameSite=Lax` cookie scoped to `/api/integrations/google-calendar` for 10 minutes and cleared on every callback; the callback accepts only a `state` equal to the cookie's, so a sign-in started elsewhere cannot be attached to this admin. The client secret is server-only (`GOOGLE_CALENDAR_CLIENT_SECRET`), and the redirect URI is built from `NEXT_PUBLIC_APP_URL`, never from the request. Redirects back to Settings carry only a reason code, never a token. The sync reads the admin's own plans with the session client under the usual RLS and only changes events whose ids it stored itself.

## Security review checklist

Before shipping a new feature:

1. Identify public, authenticated, route-admin, and trusted-admin surfaces.
2. Add ownership filters in queries and RLS.
3. Protect global system records from mutation.
4. Keep provider credentials server-side.
5. Validate every route parameter/body.
6. Use an RPC for multi-table reward or integrity-critical writes.
7. Test unauthenticated, non-admin, foreign-user, and duplicate-submit cases.
8. Run Supabase Security and Performance Advisors after migrations.
9. Confirm no secret appears in the browser bundle.

## Projects ownership

Areas, links and the project overview preserve the current trusted-admin boundary. Table policies require both `auth.uid() = user_id` and `app_metadata.role = admin`; new tables revoke anonymous access and explicitly grant authenticated CRUD. Composite owner foreign keys prevent linking to another owner's project or area. The summary view uses `security_invoker=true`, and mutation RPCs run as the caller. Checklists reject foreign parents, cycles, nesting and mismatched project families. No normal-user access is enabled by this release. Knowledge return links accept only local project routes; external/protocol-relative redirect targets are rejected.

Contact profiles and all association tables require owner plus trusted app_metadata.role=admin, with explicit authenticated grants and no anonymous RPC execution. Contacts are independent of Auth accounts and are not added to AI context. Policies, composite ownership FKs and invoker mutations apply even when a route allowlist admits someone to the admin shell.

## Admin Academy

With `20261029191235_learning_academy.sql` applied, the three course learner RPCs require a signed-in trusted `app_metadata.role = admin`. Their renamed implementations are not executable by public/anon/authenticated roles. A user-editable metadata claim cannot grant access. UI routes additionally use `showAdminUi` so normal-user preview keeps the original article Library. Legacy article rewards and Toolbox access are unchanged. Without the migration, the previous authenticated course-RPC grants remain; the frontend filter alone is not a database boundary.

Unpublished local progress/reflections are keyed by authenticated user ID and never replace synchronized published progress. This isolates account display, not same-origin scripts. Studio preview snapshots contain curriculum only, use session storage and never write learner results. See `../features/learning-paths.md`.

## Metrics access

After `20261101120000_create_standalone_metrics.sql`, `metrics` and `metric_values` have four policies each (select, insert, update, delete) `to authenticated` with `(select auth.uid()) = user_id`, and authenticated CRUD grants; the migration explicitly revokes all privileges on both tables from `anon` and `public`, because Supabase default privileges would otherwise grant them. The insert and update checks on `metric_values` also require that the metric belongs to the same user, so a value cannot be attached to someone else's metric even with the caller's own `user_id`. `metric_legacy_fields` has RLS enabled, no policies and all privileges revoked. `public.backfill_metric_values()` is `security definer` with `search_path = public` and executable only by the migration role (execute revoked from `public`, `anon` and `authenticated`). Because it bypasses RLS, it copies a response only when the entry's `user_id` equals the metric's `user_id`. Checked by `scripts/verify-standalone-metrics.mjs`.

## Focus timer access

`start_committed_focus_session` is an authenticated invoker wrapper for the implementation in the non-exposed `focus_internal` schema. The implementation uses an empty search path, checks `auth.uid()`, and accepts only one to three distinct open tasks owned by the caller. Commitment IDs inherit the session's owner-only read policy.

After `20261029203006_library_focus_timer.sql`, signed-in users may SELECT only their own `focus_sessions`. Normal users have no direct INSERT/UPDATE/DELETE policy. `start_focus_session` and `finish_focus_session` intentionally use `SECURITY DEFINER` with an empty search path, fully qualified tables, `auth.uid()` ownership checks, validated inputs, and EXECUTE limited to authenticated callers (revoked from PUBLIC and anon). A task from another user cannot be linked; another user's timer cannot be closed. Client-supplied elapsed time, XP and owner IDs are never accepted. Locks make starts/resumes and completed rewards idempotent across tabs; XP failure rolls back closure so the user can retry. The existing trusted-admin own-row write policy remains for compatibility. Toolbox access does not grant access to admin routes.
