// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { PLANS_PAGE_SIZE, loadProfileTimeZone, loadUpcomingPlans, validTimeZone } from './plans'

function client(pages: { data?: unknown; error?: { message: string } }[]) {
  const calls: unknown[][] = []
  const builder: Record<string, unknown> = {}
  for (const method of ['from', 'select', 'eq', 'gte', 'order']) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args])
      return builder
    }
  }
  builder.range = (...args: unknown[]) => {
    calls.push(['range', ...args])
    const page = pages.shift() ?? { data: [] }
    return Promise.resolve({ data: page.data ?? null, error: page.error ?? null })
  }
  builder.maybeSingle = async () => {
    const page = pages.shift() ?? { data: null }
    return { data: page.data ?? null, error: page.error ?? null }
  }
  return { supabase: builder as unknown as SupabaseClient, calls }
}

describe('loadUpcomingPlans', () => {
  it('reads plans from today on, in pages, ordered by date', async () => {
    const full = Array.from({ length: PLANS_PAGE_SIZE }, () => ({ plan_date: '2026-12-11', blocks: [] }))
    const { supabase, calls } = client([{ data: full }, { data: [{ plan_date: '2026-12-31', blocks: null }] }])
    const plans = await loadUpcomingPlans(supabase, 'u1', '2026-12-11')
    expect(plans).toHaveLength(PLANS_PAGE_SIZE + 1)
    expect(plans[PLANS_PAGE_SIZE]).toEqual({ planDate: '2026-12-31', blocks: [] })
    expect(calls).toContainEqual(['gte', 'plan_date', '2026-12-11'])
    expect(calls).toContainEqual(['order', 'plan_date', { ascending: true }])
  })

  it('throws on a failed page', async () => {
    const { supabase } = client([{ error: { message: 'denied' } }])
    await expect(loadUpcomingPlans(supabase, 'u1', '2026-12-11')).rejects.toThrow('Could not read your plans: denied')
  })
})

describe('profile timezone', () => {
  it('falls back to UTC for an empty or unknown zone', () => {
    expect(validTimeZone('Europe/Berlin')).toBe('Europe/Berlin')
    expect(validTimeZone(null)).toBe('UTC')
    expect(validTimeZone('Mars/Olympus')).toBe('UTC')
  })

  it('reads it from the profile and throws when the read fails', async () => {
    expect(await loadProfileTimeZone(client([{ data: { timezone: 'Asia/Tokyo' } }]).supabase, 'u1')).toBe('Asia/Tokyo')
    await expect(loadProfileTimeZone(client([{ error: { message: 'x' } }]).supabase, 'u1')).rejects.toThrow('Could not read your profile: x')
  })
})
