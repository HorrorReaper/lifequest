import { NextResponse, type NextRequest } from 'next/server'
import { authenticatedAdminApi } from '@/lib/admin-api'
import { googleCalendarConfigured, oauthConfig } from '@/lib/integrations/google-calendar/config'
import { OAUTH_COOKIE, OAUTH_COOKIE_SECONDS, buildAuthUrl, createOAuthState, encodeOAuthCookie } from '@/lib/integrations/google-calendar/oauth'
import { oauthCookieOptions, settingsRedirect } from '@/lib/integrations/google-calendar/route-context'
import { createServiceClient } from '@/lib/supabase/service'

/** Starts the Google sign-in. A full page navigation from the Settings card, so failures redirect back there. */
export async function GET(request: NextRequest) {
  const config = oauthConfig()
  const base = config?.appUrl ?? request.nextUrl.origin

  const auth = await authenticatedAdminApi()
  if (auth.response) return settingsRedirect(base, 'forbidden')
  if (!config || !googleCalendarConfigured() || !createServiceClient()) return settingsRedirect(base, 'config')

  const { state, verifier, challenge } = createOAuthState()
  const response = NextResponse.redirect(buildAuthUrl(config, state, challenge), 303)
  response.cookies.set(OAUTH_COOKIE, encodeOAuthCookie({ state, verifier }), oauthCookieOptions(OAUTH_COOKIE_SECONDS))
  return response
}
