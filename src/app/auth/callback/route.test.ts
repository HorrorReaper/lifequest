import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'

const exchangeCodeForSession = vi.fn()
const getUser = vi.fn()
const profileSingle = vi.fn()

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      exchangeCodeForSession: (...args: unknown[]) => exchangeCodeForSession(...args),
      getUser: () => getUser(),
    },
    from: () => ({
      select: () => ({ eq: () => ({ single: () => profileSingle() }) }),
    }),
  }),
}))

vi.mock('@/lib/supabase/helpers', () => ({ supabaseInsert: vi.fn() }))

function callback(query: string) {
  return GET(new Request(`http://localhost:3000/auth/callback?${query}`))
}

beforeEach(() => {
  exchangeCodeForSession.mockResolvedValue({ error: null })
  getUser.mockResolvedValue({ data: { user: { id: 'user-1', user_metadata: {} } } })
  profileSingle.mockResolvedValue({ data: { id: 'user-1', onboarding_complete: true } })
  vi.stubEnv('NODE_ENV', 'development')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('GET /auth/callback', () => {
  it('exchanges the code and lands on the dashboard or a safe next path', async () => {
    expect((await callback('code=abc')).headers.get('location')).toBe('http://localhost:3000/dashboard')
    expect((await callback('code=abc&next=/reset-password')).headers.get('location')).toBe(
      'http://localhost:3000/reset-password'
    )
  })

  it('explains an expired or used email link instead of the generic failure', async () => {
    const response = await callback('error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid')

    expect(response.headers.get('location')).toBe('http://localhost:3000/login?error=link_expired')
    expect(exchangeCodeForSession).not.toHaveBeenCalled()
  })

  it('reports a failed exchange', async () => {
    exchangeCodeForSession.mockResolvedValue({ error: { code: 'bad_code_verifier' } })

    expect((await callback('code=abc')).headers.get('location')).toBe(
      'http://localhost:3000/login?error=auth_callback_failed'
    )
  })
})
