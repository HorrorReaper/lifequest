import type { NextRequest } from 'next/server'
import { authenticatedAdminApi } from '@/lib/admin-api'
import { encryptSecret } from '@/lib/integrations/crypto'
import { googleCalendarConfigured, oauthConfig, type OAuthConfig } from '@/lib/integrations/google-calendar/config'
import {
  OAUTH_COOKIE,
  decodeOAuthCookie,
  exchangeCode,
  hasCalendarScopes,
  revokeToken,
} from '@/lib/integrations/google-calendar/oauth'
import { oauthCookieOptions, settingsRedirect } from '@/lib/integrations/google-calendar/route-context'
import { createCalendarStore } from '@/lib/integrations/google-calendar/store'
import { EMPTY_CALENDAR_SETTINGS, type ConnectReason } from '@/lib/integrations/google-calendar/types'
import { createServiceClient } from '@/lib/supabase/service'

/** Google sends the admin back here. Always clears the state cookie and redirects to Settings. */
export async function GET(request: NextRequest) {
  const config = oauthConfig()
  const base = config?.appUrl ?? request.nextUrl.origin
  const response = settingsRedirect(base, await connect(request, config))
  response.cookies.set(OAUTH_COOKIE, '', oauthCookieOptions(0))
  return response
}

async function connect(request: NextRequest, config: OAuthConfig | null): Promise<'connected' | ConnectReason> {
  const auth = await authenticatedAdminApi()
  if (auth.response) return 'forbidden'
  const db = config && googleCalendarConfigured() ? createServiceClient() : null
  if (!config || !db) return 'config'

  const params = request.nextUrl.searchParams
  const saved = decodeOAuthCookie(request.cookies.get(OAUTH_COOKIE)?.value)
  const state = params.get('state')
  if (!saved || !state || state !== saved.state) return 'state'
  if (params.get('error')) return 'denied'
  const code = params.get('code')
  if (!code) return 'exchange'

  let refreshToken: string
  try {
    const exchanged = await exchangeCode(config, code, saved.verifier)
    refreshToken = exchanged.refreshToken
    if (!hasCalendarScopes(exchanged.scopes)) {
      await revokeToken(refreshToken).catch(() => {})
      return 'scopes'
    }
  } catch {
    return 'exchange'
  }

  try {
    const store = createCalendarStore(db)
    const existing = await store.getConnection(auth.user.id)
    // A reconnect keeps the chosen calendar and the sync rows, so it continues where it was.
    await store.saveSecret(auth.user.id, encryptSecret(refreshToken), existing?.settings ?? EMPTY_CALENDAR_SETTINGS)
  } catch (error) {
    console.error('Google Calendar: could not store the connection', error instanceof Error ? error.message : 'unknown error')
    return 'failed'
  }
  return 'connected'
}
