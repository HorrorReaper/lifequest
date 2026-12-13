import 'server-only'

import { integrationsConfigured } from '@/lib/integrations/crypto'

export const GOOGLE_CALENDAR_NOT_CONFIGURED = 'Google Calendar is not configured on this server.'

export interface OAuthConfig {
  clientId: string
  clientSecret: string
  /** NEXT_PUBLIC_APP_URL without a trailing slash. */
  appUrl: string
  /** Must match a redirect URI registered on the Google OAuth client exactly. */
  redirectUri: string
}

/** The OAuth client and the app URL, or null when any is missing. */
export function oauthConfig(): OAuthConfig | null {
  const clientId = process.env.GOOGLE_CALENDAR_CLIENT_ID?.trim()
  const clientSecret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim()
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, '')
  if (!clientId || !clientSecret || !appUrl) return null
  return { clientId, clientSecret, appUrl, redirectUri: `${appUrl}/api/integrations/google-calendar/callback` }
}

/** The OAuth client, the app URL and the encryption key are all set. The service key is checked by the route context. */
export function googleCalendarConfigured(): boolean {
  return oauthConfig() !== null && integrationsConfigured()
}
