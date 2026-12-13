import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LoginForm } from './login-form'

const push = vi.fn()
const refresh = vi.fn()
const signInWithPassword = vi.fn()
const signUp = vi.fn()
const resend = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh }),
}))

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: (...args: unknown[]) => signInWithPassword(...args),
      signUp: (...args: unknown[]) => signUp(...args),
      resend: (...args: unknown[]) => resend(...args),
    },
  }),
}))

beforeEach(() => {
  push.mockReset()
  refresh.mockReset()
  signInWithPassword.mockReset()
  signUp.mockReset()
  resend.mockReset()
})

afterEach(() => {
  cleanup()
})

async function submitSignIn() {
  fireEvent.change(screen.getByLabelText('Email'), {
    target: { value: 'user@example.com' },
  })
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'correct-horse-battery-staple' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Sign In' }))
}

describe('LoginForm sign-in transition', () => {
  it('keeps the busy overlay up after a successful sign-in instead of resetting to idle', async () => {
    signInWithPassword.mockResolvedValue({ error: null })
    render(<LoginForm />)

    await submitSignIn()

    // router.push happens synchronously once the promise resolves, well before
    // the destination route actually paints (see auth-loading-overlay.tsx) — a
    // premature setLoading(false) here is exactly the bug being guarded against.
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'))

    expect(screen.getByRole('status').textContent).toContain('Signing you in…')
    expect(screen.queryByRole('button', { name: 'Sign In' })).toBeNull()
    expect(
      (screen.getByRole('button', { name: /Working/ }) as HTMLButtonElement).disabled
    ).toBe(true)
  })

  it('clears loading and shows the error without navigating on failure', async () => {
    signInWithPassword.mockResolvedValue({
      error: { code: 'invalid_credentials', message: 'Invalid login credentials' },
    })
    render(<LoginForm />)

    await submitSignIn()

    expect((await screen.findByRole('alert')).textContent).toBe('Wrong email or password.')
    expect(screen.queryByText('Invalid login credentials')).toBeNull()

    expect(push).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).toBeNull()
    expect(
      (screen.getByRole('button', { name: 'Sign In' }) as HTMLButtonElement).disabled
    ).toBe(false)
  })

  it('goes to a safe next path after sign-in', async () => {
    signInWithPassword.mockResolvedValue({ error: null })
    render(<LoginForm nextPath="/jarvis" />)

    await submitSignIn()

    await waitFor(() => expect(push).toHaveBeenCalledWith('/jarvis'))
  })
})

describe('LoginForm error handling', () => {
  it('offers to resend the confirmation email when the address is unconfirmed', async () => {
    signInWithPassword.mockResolvedValue({
      error: { code: 'email_not_confirmed', message: 'Email not confirmed' },
    })
    resend.mockResolvedValue({ error: null })
    render(<LoginForm />)

    await submitSignIn()
    fireEvent.click(await screen.findByRole('button', { name: 'Resend confirmation email' }))

    await waitFor(() =>
      expect(resend).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'signup', email: 'user@example.com' })
      )
    )
    expect((await screen.findByRole('status')).textContent).toMatch(/new confirmation link/)
    expect(screen.queryByRole('button', { name: 'Resend confirmation email' })).toBeNull()
  })

  it('shows a rate limit on resend in our own words', async () => {
    signInWithPassword.mockResolvedValue({ error: { code: 'email_not_confirmed' } })
    resend.mockResolvedValue({
      error: { code: 'over_email_send_rate_limit', message: 'For security purposes, you can only request this after 42 seconds.' },
    })
    render(<LoginForm />)

    await submitSignIn()
    fireEvent.click(await screen.findByRole('button', { name: 'Resend confirmation email' }))

    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Too many emails/))
  })

  it('does not say whether an email is already registered on sign-up', async () => {
    signUp.mockResolvedValue({
      data: { session: null, user: null },
      error: { code: 'user_already_exists', message: 'User already registered' },
    })
    render(<LoginForm defaultSignUp />)

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct-horse-battery-staple' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).not.toMatch(/already registered/i)
    expect(alert.textContent).toMatch(/If you already have one/)
  })

  it('tells a new account without a session to check the inbox, covering existing addresses too', async () => {
    signUp.mockResolvedValue({ data: { session: null, user: { id: 'u' } }, error: null })
    render(<LoginForm defaultSignUp />)

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct-horse-battery-staple' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }))

    expect((await screen.findByRole('status')).textContent).toMatch(
      /Check your email.*If you already have an account/
    )
  })

  it('opens the reset form for an expired reset link', () => {
    render(<LoginForm errorCode="reset_link_invalid" />)

    expect(screen.getByRole('alert').textContent).toMatch(/reset link is invalid or has expired/)
    expect(screen.getByRole('button', { name: 'Send reset link' })).toBeTruthy()
  })

  it('explains an expired confirmation link', () => {
    render(<LoginForm errorCode="link_expired" />)

    expect(screen.getByRole('alert').textContent).toMatch(/expired or was already used/)
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeTruthy()
  })
})
