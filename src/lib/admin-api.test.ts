// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser } }),
}))

import { authenticatedAdminApi } from './admin-api'

describe('authenticatedAdminApi', () => {
  beforeEach(() => {
    vi.stubEnv('ADMIN_EMAILS', '')
    vi.stubEnv('ADMIN_USER_IDS', '')
  })

  it('answers 401 without a user', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null })
    const result = await authenticatedAdminApi()
    expect(result.response?.status).toBe(401)
  })

  it('answers 403 for a user without the trusted admin role', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'u1', email: 'a@b.c', app_metadata: {} } }, error: null })
    const result = await authenticatedAdminApi()
    expect(result.response?.status).toBe(403)
  })

  it('returns the user and client for a trusted admin', async () => {
    const user = { id: 'u1', email: 'a@b.c', app_metadata: { role: 'admin' } }
    getUser.mockResolvedValue({ data: { user }, error: null })
    const result = await authenticatedAdminApi()
    expect(result.response).toBeUndefined()
    expect(result.user).toEqual(user)
  })
})
