# Getting started

## Prerequisites

- Node.js `>=20.9.0`, required by the installed Next.js version.
- npm and the checked-in `package-lock.json`.
- A Supabase project with the application schema and migrations applied.
- Optional provider credentials for AI, USDA search, and account deletion.

## Install and run

```bash
npm install
npm run dev
```

The default development URL is `http://localhost:3000`. If that port is occupied, Next.js chooses another available port.

Production-mode local verification:

```bash
npm run build
npm run start
```

## Required environment variables

Create `.env.local` and set:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

These are intentionally public browser configuration values. Supabase Row Level Security remains the authorization boundary.

## Optional application configuration

```bash
# Landing page mode
NEXT_PUBLIC_IS_MVP=true

# Canonical public app URL
NEXT_PUBLIC_APP_URL=https://your-domain.example
```

When `NEXT_PUBLIC_IS_MVP` is `true`, the landing page directs visitors to authentication. Otherwise it presents the waitlist flow.

`NEXT_PUBLIC_APP_URL` is also the base of the "Link back" column the [Notion export](features/notion-export.md) writes; without it the link uses the origin of the sync request. Set it wherever the Notion export is used.

## Admin access

Route-level fallback allowlists are server-only:

```bash
ADMIN_EMAILS=patrick@example.com
ADMIN_USER_IDS=00000000-0000-0000-0000-000000000000
```

Values are comma-separated. Never prefix them with `NEXT_PUBLIC_`.

The trusted database role must be stored in Supabase Auth app metadata:

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
  || '{"role":"admin"}'::jsonb
where email = 'patrick@example.com';
```

Sign out and sign in again so the JWT contains the new claim. Do not use `raw_user_meta_data` for authorization.

## Optional AI configuration

```bash
OPENROUTER_API_KEY=...
OPENROUTER_MODEL=openai/gpt-4o-mini
OPENROUTER_SITE_URL=http://localhost:3000
```

`OPENROUTER_MODEL` defaults to `openai/gpt-4o-mini`. The contextual assistant is admin-only and also requires explicit per-user consent in Settings. Goal-to-quest suggestions are admin-only but use their own route.

## Optional nutrition providers

```bash
USDA_FDC_API_KEY=...
OPEN_FOOD_FACTS_USER_AGENT="LifeQuest/0.1 (contact@example.com)"
```

- USDA is disabled cleanly when its key is absent.
- Open Food Facts remains available without a secret.
- Provider requests run on the server with a seven-second timeout.
- Local, recent, favorite, and saved foods remain available when providers fail.

## Push notifications

The evening review reminder ([Push notifications](./features/push-notifications.md)) needs a VAPID key pair:

```bash
npx web-push generate-vapid-keys
```

```bash
NEXT_PUBLIC_VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:you@example.com
```

Without them the Settings switch is disabled and `POST /api/push/test` answers `503`. Push works on `localhost` in Chrome and Firefox; Safari needs `next dev --experimental-https`.

The scheduled reminders additionally need `CRON_SECRET` and `SUPABASE_SECRET_KEY`. To trigger them by hand:

```bash
curl -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/push/reminders
```

## Account deletion

Permanent account deletion uses the server-only Supabase Admin API:

```bash
SUPABASE_SECRET_KEY=sb_secret_...
# Legacy fallback:
SUPABASE_SERVICE_ROLE_KEY=eyJ...
```

Never expose either key to browser code. Without one of these keys, the endpoint returns `503` and no account is deleted.

## Integrations (admin experiment)

The [Notion export](./features/notion-export.md) stores an admin's Notion integration secret encrypted. It needs an encryption key and the service-role key (see Account deletion above) in the server environment:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

```bash
INTEGRATIONS_ENCRYPTION_KEY=<the generated value: 32 bytes, base64>
```

The key is server-only; never put it in a `NEXT_PUBLIC_` variable. Without a valid key the Notion routes answer `503` "Integrations are not configured on this server." and the Settings card says so. Changing the key makes every stored secret unreadable, so the admin has to connect again. The tables come from `supabase/migrations/20261210120000_integration_connections.sql` (next section).

The [Google Calendar sync](./features/google-calendar-sync.md) also needs an OAuth client from Google Cloud (Calendar API enabled, consent screen in Testing with your account as a test user, a "Web application" client with the redirect URI `http://localhost:3000/api/integrations/google-calendar/callback`):

```bash
GOOGLE_CALENDAR_CLIENT_ID=<client id>
GOOGLE_CALENDAR_CLIENT_SECRET=<client secret>
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

The redirect URI is built from `NEXT_PUBLIC_APP_URL`, so locally it must be `http://localhost:3000`. Without the client id or secret, the app URL, the encryption key or the service-role key the Google Calendar routes answer `503` and the Settings card says so. Its table comes from `supabase/migrations/20261211120000_google_calendar_sync.sql`.

## Supabase migrations

Migration files live in `supabase/migrations/`. Apply them in timestamp order using your normal Supabase workflow.

Important:

- The checked-in migrations are additive for the features developed in this repository.
- Several foundational tables, including `tasks` and `day_plans`, are referenced by the application but their original creation migrations are not present in the current repository history. A new Supabase project therefore needs the original base schema in addition to the visible migrations.
- TypeScript table and RPC contracts live in `src/lib/supabase/database.types.ts`. Some newer tables use handwritten `MutableTable` mappings rather than fully generated relationship metadata.

## Common commands

```bash
npm run dev
npm run test
npm run lint
npx tsc --noEmit
npm run build
```

See [Testing and quality checks](./operations/testing.md) for targeted commands and the expected verification sequence.

