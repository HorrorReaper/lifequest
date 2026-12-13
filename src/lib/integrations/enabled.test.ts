// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ createServiceClient: vi.fn(), isAdminUser: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: mocks.createServiceClient }))
vi.mock('@/lib/admin', () => ({ isAdminUser: mocks.isAdminUser }))

import type { User } from '@supabase/supabase-js'
import { integrationConnected } from './enabled'

const admin = { id: 'u1', app_metadata: { role: 'admin' } } as unknown as User

function db(status: string | null, error: { message: string } | null = null) {
  const calls: unknown[][] = []
  const builder: Record<string, unknown> = {}
  for (const method of ['from', 'select', 'eq']) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args])
      return builder
    }
  }
  builder.maybeSingle = async () => ({ data: status ? { status } : null, error })
  return { client: builder, calls }
}

describe('integrationConnected', () => {
  beforeEach(() => mocks.isAdminUser.mockReturnValue(true))

  it('is true for a trusted admin whose connection of that provider is connected', async () => {
    const { client, calls } = db('connected')
    mocks.createServiceClient.mockReturnValue(client)
    expect(await integrationConnected(admin, 'google_calendar')).toBe(true)
    expect(calls).toContainEqual(['eq', 'provider', 'google_calendar'])
  })

  it('is false without the trusted role, without a service client, or on any error', async () => {
    mocks.createServiceClient.mockReturnValue(db('connected').client)
    expect(await integrationConnected({ ...admin, app_metadata: {} } as User, 'notion')).toBe(false)
    mocks.createServiceClient.mockReturnValue(null)
    expect(await integrationConnected(admin, 'notion')).toBe(false)
    mocks.createServiceClient.mockReturnValue(db(null, { message: 'missing table' }).client)
    expect(await integrationConnected(admin, 'notion')).toBe(false)
    mocks.createServiceClient.mockReturnValue(db('setup').client)
    expect(await integrationConnected(admin, 'notion')).toBe(false)
  })
})
