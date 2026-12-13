// Turns Supabase Auth errors into LifeQuest's own wording.
//
// Supabase's `error.message` is written for developers ("Invalid login
// credentials", "User already registered", "For security purposes, you can
// only request this after 42 seconds"), and some of it says more than a sign-in
// form should. The forms therefore never show it: they branch on the stable
// `error.code` and fall back to a generic line for anything unknown.

/** Where the error happened; some codes read differently per form. */
export type AuthErrorContext =
  | 'signin'
  | 'signup'
  | 'reset-request'
  | 'new-password'
  | 'resend'
  | 'oauth'

/** The shape the forms get back from supabase-js; kept loose on purpose. */
export interface AuthErrorLike {
  code?: string | null
  name?: string | null
  status?: number | null
  message?: string | null
  reasons?: readonly string[] | null
}

export interface AuthErrorDescription {
  message: string
  /** The address exists but was never confirmed: offer to resend the link. */
  needsConfirmation?: boolean
}

export const MIN_PASSWORD_LENGTH = 8

const FALLBACK = 'Something went wrong. Please try again.'

function isNetworkError(error: AuthErrorLike): boolean {
  // supabase-js reports an unreachable server as AuthRetryableFetchError with
  // status 0 instead of throwing.
  return error.name === 'AuthRetryableFetchError' || error.status === 0
}

function weakPasswordMessage(reasons: readonly string[] | null | undefined): string {
  if (reasons?.includes('pwned')) {
    return 'This password has appeared in a data breach. Choose a different one.'
  }
  return `Choose a stronger password: at least ${MIN_PASSWORD_LENGTH} characters.`
}

export function describeAuthError(
  error: AuthErrorLike,
  context: AuthErrorContext
): AuthErrorDescription {
  if (isNetworkError(error)) {
    return { message: 'Could not reach LifeQuest. Check your connection and try again.' }
  }

  switch (error.code) {
    case 'invalid_credentials':
      return { message: 'Wrong email or password.' }

    case 'email_not_confirmed':
      return {
        message: 'Confirm your email address first. Open the link we sent you when you signed up.',
        needsConfirmation: true,
      }

    // Only reachable while email confirmation is switched off in Supabase.
    // With it on, Supabase answers a sign-up for a known address exactly like
    // a new one, so the form cannot tell the two apart either. The wording
    // here does not confirm that an account exists.
    case 'user_already_exists':
    case 'email_exists':
      return {
        message:
          'We could not create an account with this email. If you already have one, sign in or reset your password.',
      }

    case 'over_email_send_rate_limit':
      return { message: 'Too many emails were sent just now. Wait a minute, then try again.' }

    case 'over_request_rate_limit':
      return { message: 'Too many attempts. Wait a minute, then try again.' }

    case 'weak_password':
      return { message: weakPasswordMessage(error.reasons) }

    case 'same_password':
      return { message: 'Your new password must be different from your old one.' }

    case 'email_address_invalid':
      return { message: 'Enter a valid email address.' }

    // The built-in Supabase mailer only delivers to the project's own team.
    case 'email_address_not_authorized':
      return { message: 'We could not send an email to this address right now. Please try again later.' }

    case 'signup_disabled':
      return { message: 'New sign-ups are closed right now.' }

    case 'user_banned':
      return { message: 'This account has been disabled.' }

    // The recovery session behind /reset-password is gone or too old.
    case 'session_not_found':
    case 'session_expired':
    case 'reauthentication_needed':
      return context === 'new-password'
        ? { message: 'Your reset link has expired. Request a new one from the sign-in page.' }
        : { message: 'Your session has expired. Please sign in again.' }

    case 'otp_expired':
      return { message: 'That link has expired or was already used. Request a new one.' }

    default:
      return { message: FALLBACK }
  }
}
