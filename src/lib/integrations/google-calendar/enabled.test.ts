// @vitest-environment node
import type { User } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
const { integrationConnected } = vi.hoisted(() => ({ integrationConnected: vi.fn(async () => true) }))
vi.mock('@/lib/integrations/enabled', () => ({ integrationConnected }))
import { calendarSyncEnabled } from './enabled'

describe('calendarSyncEnabled', () => {
  it('asks for a connected google_calendar connection', async () => {
    const user = { id: 'u1' } as User
    expect(await calendarSyncEnabled(user)).toBe(true)
    expect(integrationConnected).toHaveBeenCalledWith(user, 'google_calendar')
  })
})
