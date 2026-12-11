import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'

const verifyOtp = vi.fn()
const getUser = vi.fn()
const profileSingle = vi.fn()
const supabaseInsert = vi.hoisted(() => vi.fn())

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      verifyOtp: (...args: unknown[]) => verifyOtp(...args),
      getUser: () => getUser(),
    },
    from: () => ({
      select: () => ({ eq: () => ({ single: () => profileSingle() }) }),
    }),
  }),
}))

vi.mock('@/lib/supabase/helpers', () => ({ supabaseInsert }))

function confirm(query: string, headers: Record<string, string> = {}) {
  return GET(new Request(`http://localhost:3000/auth/confirm?${query}`, { headers }))
}

function location(response: Response) {
  return response.headers.get('location')
}

beforeEach(() => {
  verifyOtp.mockResolvedValue({ error: null })
  getUser.mockResolvedValue({ data: { user: { id: 'user-1', user_metadata: {} } } })
  profileSingle.mockResolvedValue({ data: { id: 'user-1', onboarding_complete: false } })
  vi.stubEnv('NODE_ENV', 'development')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('GET /auth/confirm', () => {
  it('verifies the token hash itself, so no cookie from the original browser is needed', async () => {
    const response = await confirm('token_hash=abc&type=email')

    expect(verifyOtp).toHaveBeenCalledWith({ type: 'email', token_hash: 'abc' })
    expect(location(response)).toBe('http://localhost:3000/onboarding')
  })

  it('sends a confirmed user with finished onboarding to the dashboard', async () => {
    profileSingle.mockResolvedValue({ data: { id: 'user-1', onboarding_complete: true } })

    expect(location(await confirm('token_hash=abc&type=signup'))).toBe('http://localhost:3000/dashboard')
  })

  it('creates the missing profile row', async () => {
    profileSingle.mockResolvedValue({ data: null })

    await confirm('token_hash=abc&type=email')

    expect(supabaseInsert).toHaveBeenCalledWith(expect.anything(), 'profiles', expect.objectContaining({ id: 'user-1' }))
  })

  it('always ends a recovery link on the new-password form', async () => {
    expect(location(await confirm('token_hash=abc&type=recovery'))).toBe('http://localhost:3000/reset-password')
    expect(location(await confirm('token_hash=abc&type=recovery&next=/dashboard'))).toBe(
      'http://localhost:3000/reset-password'
    )
  })

  it('follows a safe next path and ignores an unsafe one', async () => {
    expect(location(await confirm('token_hash=abc&type=magiclink&next=/jarvis'))).toBe('http://localhost:3000/jarvis')
    expect(location(await confirm('token_hash=abc&type=magiclink&next=//evil.com'))).toBe(
      'http://localhost:3000/onboarding'
    )
  })

  it('explains an expired or used link', async () => {
    verifyOtp.mockResolvedValue({ error: { code: 'otp_expired', message: 'Email link is invalid or has expired' } })

    expect(location(await confirm('token_hash=abc&type=email'))).toBe('http://localhost:3000/login?error=link_expired')
    expect(location(await confirm('token_hash=abc&type=recovery'))).toBe(
      'http://localhost:3000/login?error=reset_link_invalid'
    )
  })

  it('falls back to the generic message for other verification errors', async () => {
    verifyOtp.mockResolvedValue({ error: { code: 'unexpected_failure', message: 'boom' } })

    expect(location(await confirm('token_hash=abc&type=email'))).toBe(
      'http://localhost:3000/login?error=auth_callback_failed'
    )
  })

  it('rejects a link without token or with an unknown type before calling Supabase', async () => {
    expect(location(await confirm('type=email'))).toBe('http://localhost:3000/login?error=link_expired')
    expect(location(await confirm('token_hash=abc&type=sms'))).toBe('http://localhost:3000/login?error=link_expired')
    expect(verifyOtp).not.toHaveBeenCalled()
  })

  it('uses the forwarded host behind the production proxy', async () => {
    vi.stubEnv('NODE_ENV', 'production')

    const response = await confirm('token_hash=abc&type=email', { 'x-forwarded-host': 'uselifequest.com' })

    expect(location(response)).toBe('https://uselifequest.com/onboarding')
  })
})
