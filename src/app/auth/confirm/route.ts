// src/app/auth/confirm/route.ts
//
// Target of the links in our Supabase email templates (confirm sign-up, reset
// password, magic link, change email). The link carries a one-time token hash,
// which is verified here directly. Unlike the PKCE code handled by
// /auth/callback, it does not need a cookie from the browser that asked for the
// email, so the link works on any device. The template text lives in
// docs/backend/auth-security.md.

import type { EmailOtpType } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { safeNextPath } from '@/lib/auth-redirect'
import { landingPathAfterAuth, redirectToPath } from '@/lib/auth-landing'

const EMAIL_OTP_TYPES: readonly EmailOtpType[] = [
  'email',
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
]

function isEmailOtpType(value: string | null): value is EmailOtpType {
  return value !== null && (EMAIL_OTP_TYPES as readonly string[]).includes(value)
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const tokenHash = searchParams.get('token_hash')
  const type = searchParams.get('type')
  const explicitNext = safeNextPath(searchParams.get('next'))

  if (!tokenHash || !isEmailOtpType(type)) {
    return redirectToPath(request, '/login?error=link_expired')
  }

  const isRecovery = type === 'recovery'
  const supabase = await createClient()
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash })

  if (error) {
    // Supabase answers an expired, already used or unknown token with
    // `otp_expired`. A recovery link always gets the reset message, because
    // the way forward is the same: ask for a new reset email.
    if (isRecovery) return redirectToPath(request, '/login?error=reset_link_invalid')
    if (error.code === 'otp_expired') return redirectToPath(request, '/login?error=link_expired')
    return redirectToPath(request, '/login?error=auth_callback_failed')
  }

  // A recovery link always ends on the new-password form, whatever `next` says.
  const next = isRecovery ? '/reset-password' : explicitNext
  return redirectToPath(request, await landingPathAfterAuth(supabase, next))
}
