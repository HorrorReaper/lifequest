import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadJarvisSnapshot } from './data'

type Result = { data?: unknown; count?: number | null; error?: unknown }

/** A chainable fake: every builder call returns itself; awaiting resolves the table's result. */
function fakeSupabase(results: Record<string, Result | Result[]>) {
  const calls: { table: string; ops: [string, unknown[]][] }[] = []
  const used: Record<string, number> = {}
  const client = {
    from(table: string) {
      const entry = { table, ops: [] as [string, unknown[]][] }
      calls.push(entry)
      const builder: Record<string, unknown> = {}
      for (const op of ['select', 'eq', 'is', 'neq', 'gte', 'lt', 'order', 'limit', 'maybeSingle']) {
        builder[op] = (...args: unknown[]) => {
          entry.ops.push([op, args])
          return builder
        }
      }
      builder.then = (resolve: (value: Result) => void) => {
        const configured = results[table]
        const index = used[table] ?? 0
        used[table] = index + 1
        const value = Array.isArray(configured) ? configured[index] : configured
        resolve({ data: null, count: null, error: null, ...value })
      }
      return builder
    },
  }
  return { client: client as unknown as SupabaseClient, calls }
}

const NOW = new Date('2026-11-27T09:15:00.000Z') // 10:15 in Berlin

describe('loadJarvisSnapshot', () => {
  it('combines profile, tasks, progress, XP and the active focus session', async () => {
    const { client, calls } = fakeSupabase({
      profiles: { data: { username: 'Patrick', timezone: 'Europe/Berlin' } },
      tasks: [
        {
          data: [
            { id: 't1', title: 'Überfällig', due_date: '2026-11-25', priority: 'high' },
            { id: 't2', title: 'Heute', due_date: '2026-11-27', priority: 'medium' },
            { id: 't3', title: 'Morgen', due_date: '2026-11-28', priority: 'low' },
            { id: 't4', title: 'Ohne Datum', due_date: null, priority: 'medium' },
          ],
        },
        { count: 2 },
      ],
      xp_events: { data: [{ xp_amount: 5 }, { xp_amount: 90 }] },
      focus_sessions: { data: null },
    })

    const snapshot = await loadJarvisSnapshot(client, 'user-1', NOW)

    expect(snapshot.displayName).toBe('Patrick')
    expect(snapshot.today).toBe('2026-11-27')
    expect(snapshot.localHour).toBe(10)
    expect(snapshot.serverNow).toBe(NOW.getTime())
    expect(snapshot.dueTasks.map((t) => t.id)).toEqual(['t1', 't2'])
    expect(snapshot.openTasks).toHaveLength(4)
    expect(snapshot.progress).toEqual({ done: 2, total: 4, ratio: 0.5 })
    expect(snapshot.xpToday).toBe(95)
    expect(snapshot.activeFocus).toBeNull()

    const completed = calls.filter((c) => c.table === 'tasks')[1]
    expect(completed.ops).toContainEqual(['gte', ['completed_at', '2026-11-26T23:00:00.000Z']])
    expect(completed.ops).toContainEqual(['lt', ['completed_at', '2026-11-27T23:00:00.000Z']])
    const focus = calls.find((c) => c.table === 'focus_sessions')!
    expect(focus.ops).toContainEqual(['eq', ['user_id', 'user-1']])
  })

  it('falls back to UTC without a profile timezone', async () => {
    const { client } = fakeSupabase({
      profiles: { data: null },
      tasks: [{ data: [] }, { count: 0 }],
      xp_events: { data: [] },
      focus_sessions: { data: null },
    })
    const snapshot = await loadJarvisSnapshot(client, 'user-1', NOW)
    expect(snapshot.timezone).toBe('UTC')
    expect(snapshot.displayName).toBeNull()
  })

  it('throws when a query fails', async () => {
    const { client } = fakeSupabase({
      profiles: { data: { username: null, timezone: 'UTC' } },
      tasks: [{ error: new Error('boom') }, { count: 0 }],
      xp_events: { data: [] },
      focus_sessions: { data: null },
    })
    await expect(loadJarvisSnapshot(client, 'user-1', NOW)).rejects.toThrow('boom')
  })

  it("adds today's plan blocks from day_plans", async () => {
    const { client, calls } = fakeSupabase({
      profiles: { data: { username: null, timezone: 'Europe/Berlin' } },
      tasks: [{ data: [] }, { count: 0 }],
      xp_events: { data: [] },
      focus_sessions: { data: null },
      day_plans: { data: { blocks: [{ id: 'b1', start_time: '09:00', end_time: '10:00', title: 'Bericht', category: 'work' }] } },
    })
    const snapshot = await loadJarvisSnapshot(client, 'user-1', NOW)
    expect(snapshot.todayPlan).toEqual([{ id: 'b1', startTime: '09:00', endTime: '10:00', title: 'Bericht', taskId: null }])
    const plan = calls.find((c) => c.table === 'day_plans')!
    expect(plan.ops).toContainEqual(['eq', ['plan_date', '2026-11-27']])
    expect(plan.ops).toContainEqual(['eq', ['user_id', 'user-1']])
  })

  it('has an empty plan without a day_plans row', async () => {
    const { client } = fakeSupabase({
      profiles: { data: { username: null, timezone: 'UTC' } },
      tasks: [{ data: [] }, { count: 0 }],
      xp_events: { data: [] },
      focus_sessions: { data: null },
      day_plans: { data: null },
    })
    expect((await loadJarvisSnapshot(client, 'user-1', NOW)).todayPlan).toEqual([])
  })
})
