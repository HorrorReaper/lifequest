import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { recordPlannedDay } from '@/lib/plan-xp'

const recordStreakDay = vi.hoisted(() => vi.fn())
vi.mock('@/lib/streak-day', () => ({ recordStreakDay }))

function fakeClient({ paid = false, offline = false } = {}) {
  const inserted: Record<string, unknown>[] = []
  const builder = {
    select: () => builder,
    eq: () => builder,
    limit: async () =>
      offline
        ? { data: null, error: { message: 'offline' } }
        : { data: paid ? [{ id: 'event-1' }] : [], error: null },
    insert: (row: Record<string, unknown>) => {
      inserted.push(row)
      return Promise.resolve({ data: null, error: null })
    },
  }
  return { client: { from: () => builder } as unknown as SupabaseClient, inserted }
}

const day = { userId: 'user-1', date: '2027-01-02', planId: 'plan-1' }

beforeEach(() => {
  recordStreakDay.mockReset()
  recordStreakDay.mockResolvedValue({ streak: 1, xpEarned: 15, totalXp: 15, celebration: null })
})

describe('recordPlannedDay', () => {
  it('pays 15 XP for a confirmed plan and counts the day', async () => {
    const { client, inserted } = fakeClient()
    await recordPlannedDay(client, day)

    expect(inserted).toEqual([
      expect.objectContaining({ source_type: 'daily_plan', source_id: 'plan-1', xp_amount: 15 }),
    ])
    expect(recordStreakDay).toHaveBeenCalledWith(client, {
      userId: 'user-1',
      today: '2027-01-02',
      xp: 15,
      sourceId: 'plan-1',
    })
  })

  it('pays a plan only once, but still counts the day', async () => {
    const { client, inserted } = fakeClient({ paid: true })
    await recordPlannedDay(client, day)

    expect(inserted).toEqual([])
    expect(recordStreakDay).toHaveBeenCalledWith(client, expect.objectContaining({ xp: 0 }))
  })

  it('counts the day even when the XP cannot be checked', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { client, inserted } = fakeClient({ offline: true })
    await recordPlannedDay(client, day)

    expect(inserted).toEqual([])
    expect(recordStreakDay).toHaveBeenCalledWith(client, expect.objectContaining({ xp: 0 }))
    quiet.mockRestore()
  })
})
