// What happens right after an auth route has established a session: make sure
// the profile row exists and decide where the user goes. Shared by
// /auth/callback (OAuth and PKCE links) and /auth/confirm (token-hash links
// from our email templates).

import { NextResponse } from 'next/server'
import type { createClient } from '@/lib/supabase/server'
import { supabaseInsert } from '@/lib/supabase/helpers'

type ServerClient = Awaited<ReturnType<typeof createClient>>

interface AuthProfileState {
  id: string
  onboarding_complete: boolean
}

/**
 * Creates the profile row when it is missing and returns the path to land on:
 * `explicitNext` when given (already checked by `safeNextPath`), otherwise the
 * dashboard for a finished onboarding and /onboarding for everyone else.
 */
export async function landingPathAfterAuth(
  supabase: ServerClient,
  explicitNext: string | null
): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser()

  let profileComplete = false

  if (user) {
    const { data: profileData } = await supabase
      .from('profiles')
      .select('id, onboarding_complete')
      .eq('id', user.id)
      .single()
    const profile = profileData as AuthProfileState | null

    if (!profile) {
      await supabaseInsert(supabase, 'profiles', {
        id: user.id,
        username: user.user_metadata?.full_name ?? null,
        avatar_url: user.user_metadata?.avatar_url ?? null,
      })
    } else {
      profileComplete = Boolean(profile.onboarding_complete)
    }
  }

  return explicitNext ?? (profileComplete ? '/dashboard' : '/onboarding')
}

/**
 * Redirects to a same-site path. Behind the production proxy the request's own
 * origin is the internal one, so the forwarded host is used there.
 */
export function redirectToPath(request: Request, path: string): NextResponse {
  const { origin } = new URL(request.url)
  const forwardedHost = request.headers.get('x-forwarded-host')
  const isLocalEnv = process.env.NODE_ENV === 'development'

  if (!isLocalEnv && forwardedHost) {
    return NextResponse.redirect(`https://${forwardedHost}${path}`)
  }
  return NextResponse.redirect(`${origin}${path}`)
}
