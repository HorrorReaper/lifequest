import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadJarvisDay } from './day-data'

const mocks = vi.hoisted(() => ({ loadCalendarData: vi.fn(), loadContactOccurrences: vi.fn() }))
vi.mock('@/lib/calendar/calendar-data', () => ({ loadCalendarData: mocks.loadCalendarData }))
vi.mock('@/lib/contacts/data', () => ({ loadContactOccurrences: mocks.loadContactOccurrences }))

type Result = { data?: unknown; error?: unknown }

function fakeSupabase(results: Record<string, Result>) {
  const calls: { table: string; ops: [string, unknown[]][] }[] = []
  const client = {
    from(table: string) {
      const entry = { table, ops: [] as [string, unknown[]][] }
      calls.push(entry)
      const builder: Record<string, unknown> = {}
      for (const op of ['select', 'eq', 'in', 'maybeSingle']) {
        builder[op] = (...args: unknown[]) => {
          entry.ops.push([op, args])
          return builder
        }
      }
      builder.then = (resolve: (value: Result) => void) => resolve({ data: null, error: null, ...results[table] })
      return builder
    },
  }
  return { client: client as unknown as SupabaseClient, calls }
}

const NOW = new Date('2026-11-28T09:15:00.000Z') // Saturday, 10:15 in Berlin
const base = {
  profiles: { data: { timezone: 'Europe/Berlin' } },
  day_plans: {
    data: {
      blocks: [
        { id: 'b1', start_time: '09:00', end_time: '10:00', title: 'Bericht', category: 'work', source_type: 'task', source_id: 't1' },
        { id: 'b2', start_time: '11:00', end_time: '12:00', title: 'Lesen', category: 'learning' },
      ],
    },
  },
  tasks: { data: [{ id: 't1', is_completed: true }] },
}

beforeEach(() => {
  mocks.loadCalendarData.mockResolvedValue({
    plans: [],
    tasks: [{ id: 't9', title: 'Steuer', due_date: '2026-11-30', is_completed: false, project_id: null }],
  })
  mocks.loadContactOccurrences.mockResolvedValue([{ id: 'o1', title: 'Anna', kind: 'birthday', occurrence_date: '2026-11-29' }])
})

describe('loadJarvisDay', () => {
  it('loads the plan with task status and a seven-day agenda', async () => {
    const { client, calls } = fakeSupabase(base)
    const day = await loadJarvisDay(client, 'user-1', NOW)

    expect(day.today).toBe('2026-11-28')
    expect(day.timezone).toBe('Europe/Berlin')
    expect(day.serverNow).toBe(NOW.getTime())
    expect(day.plan.map((b) => [b.id, b.taskCompleted])).toEqual([['b1', true], ['b2', undefined]])
    expect(mocks.loadCalendarData).toHaveBeenCalledWith(client, 'user-1', '2026-11-28', '2026-12-04')
    expect(mocks.loadContactOccurrences).toHaveBeenCalledWith(client, '2026-11-28', '2026-12-04')
    expect(day.agenda).toHaveLength(7)
    expect(day.agenda[1].entries[0].label).toBe('Geburtstag · Anna')
    expect(day.agenda[2].entries[0].label).toBe('Steuer')
    expect(day.occasionsAvailable).toBe(true)

    const tasks = calls.find((c) => c.table === 'tasks')!
    expect(tasks.ops).toContainEqual(['in', ['id', ['t1']]])
    expect(tasks.ops).toContainEqual(['eq', ['user_id', 'user-1']])
  })

  it('keeps the agenda when contact occasions fail', async () => {
    mocks.loadContactOccurrences.mockRejectedValue(new Error('rpc down'))
    const day = await loadJarvisDay(fakeSupabase(base).client, 'user-1', NOW)
    expect(day.occasionsAvailable).toBe(false)
    expect(day.agenda[2].entries[0].label).toBe('Steuer')
  })

  it('skips the task lookup when no block links a task', async () => {
    const { client, calls } = fakeSupabase({ ...base, day_plans: { data: null } })
    const day = await loadJarvisDay(client, 'user-1', NOW)
    expect(day.plan).toEqual([])
    expect(calls.some((c) => c.table === 'tasks')).toBe(false)
  })

  it('throws when the calendar fails', async () => {
    mocks.loadCalendarData.mockRejectedValue(new Error('Calendar tasks could not be loaded: boom'))
    await expect(loadJarvisDay(fakeSupabase(base).client, 'user-1', NOW)).rejects.toThrow('boom')
  })
})
