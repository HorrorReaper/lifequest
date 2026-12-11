// src/app/auth/callback/route.ts
//
// Google sign-in and links built from Supabase's default `{{ .ConfirmationURL }}`
// land here with a PKCE `code`. Exchanging it needs the code verifier cookie of
// the browser that started the flow, so an email link opened on another device
// fails here; our email templates therefore point to /auth/confirm instead
// (docs/backend/auth-security.md).

import { createClient } from '@/lib/supabase/server'
import { safeNextPath } from '@/lib/auth-redirect'
import { landingPathAfterAuth, redirectToPath } from '@/lib/auth-landing'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')
  const explicitNext = safeNextPath(searchParams.get('next'))

  // Supabase sends an expired or already used email link here with the
  // reason in the query instead of a code.
  if (searchParams.get('error_code') === 'otp_expired') {
    return redirectToPath(request, '/login?error=link_expired')
  }

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)

    if (!error) {
      return redirectToPath(request, await landingPathAfterAuth(supabase, explicitNext))
    }
  }

  return redirectToPath(request, '/login?error=auth_callback_failed')
}
