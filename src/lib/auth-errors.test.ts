import { describe, expect, it } from 'vitest'
import { describeAuthError } from './auth-errors'

describe('describeAuthError', () => {
  it('never shows the raw Supabase message', () => {
    const raw = 'Invalid login credentials'
    const { message } = describeAuthError({ code: 'invalid_credentials', message: raw }, 'signin')
    expect(message).toBe('Wrong email or password.')
    expect(describeAuthError({ code: 'something_new', message: 'internal detail' }, 'signin').message).toBe(
      'Something went wrong. Please try again.'
    )
    expect(describeAuthError({ message: 'no code at all' }, 'signup').message).toBe(
      'Something went wrong. Please try again.'
    )
  })

  it('flags an unconfirmed email so the form can offer to resend the link', () => {
    const described = describeAuthError({ code: 'email_not_confirmed' }, 'signin')
    expect(described.needsConfirmation).toBe(true)
    expect(described.message).toMatch(/Confirm your email/)
    expect(describeAuthError({ code: 'invalid_credentials' }, 'signin').needsConfirmation).toBeFalsy()
  })

  it('does not confirm that an account exists for an already registered email', () => {
    for (const code of ['user_already_exists', 'email_exists']) {
      const { message } = describeAuthError({ code, message: 'User already registered' }, 'signup')
      expect(message).not.toMatch(/already registered|already exists|already have an account\./i)
      expect(message).toMatch(/If you already have one/)
    }
  })

  it('explains rate limits', () => {
    expect(describeAuthError({ code: 'over_email_send_rate_limit' }, 'reset-request').message).toMatch(
      /Too many emails/
    )
    expect(describeAuthError({ code: 'over_request_rate_limit' }, 'signin').message).toMatch(/Too many attempts/)
  })

  it('names the password rule for a weak password, and breached ones separately', () => {
    expect(describeAuthError({ code: 'weak_password', reasons: ['length'] }, 'signup').message).toBe(
      'Choose a stronger password: at least 8 characters.'
    )
    expect(describeAuthError({ code: 'weak_password', reasons: ['pwned'] }, 'new-password').message).toMatch(
      /data breach/
    )
  })

  it('asks for a different password when the new one equals the old one', () => {
    expect(describeAuthError({ code: 'same_password' }, 'new-password').message).toBe(
      'Your new password must be different from your old one.'
    )
  })

  it('reads an expired session on the new-password form as an expired reset link', () => {
    expect(describeAuthError({ code: 'session_not_found' }, 'new-password').message).toMatch(/reset link has expired/)
    expect(describeAuthError({ code: 'session_not_found' }, 'signin').message).toMatch(/sign in again/)
  })

  it('reports an unreachable server as a connection problem', () => {
    expect(describeAuthError({ name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' }, 'signin').message).toMatch(
      /Check your connection/
    )
  })
})
