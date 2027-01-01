import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createDefaultTodayPlanMetadata, serializeTodayPlanNotes } from '@/lib/today-plan'
import type { FieldValue, TemplateField } from '@/lib/types'
import { buildEveningRecap, fetchEveningRecap, tomorrowWords, type RecapDay } from './evening-recap'

const quietDay: RecapDay = {
  mainFocus: null,
  tasksDone: [],
  habitsDone: [],
  openPriorities: [],
  streak: 1,
  tomorrow: null,
}
const deck = { id: 'deck', title: 'Finish the pitch deck' }

describe('buildEveningRecap', () => {
  it('leads with the main focus and lists the rest of a good day', () => {
    const recap = buildEveningRecap({
      ...quietDay,
      mainFocus: deck,
      tasksDone: [{ id: 'invoice', title: 'Send the invoice' }, deck, { id: 'mail', title: 'Answer Sam' }],
      habitsDone: [
        { name: 'Read', days: 1 },
        { name: 'Evening walk', days: 3 },
      ],
      tomorrow: 'Call the first two customers',
    })
    expect(recap).toEqual({
      title: 'You finished your main focus.',
      text: '“Evening walk” is at 3 days in a row.',
      facts: [
        { kind: 'done', title: 'Finish the pitch deck', detail: 'Main focus' },
        { kind: 'done', title: '2 habits', detail: 'Read, Evening walk' },
        { kind: 'done', title: '2 tasks', detail: 'Including “Send the invoice”' },
      ],
      tomorrow: 'Call the first two customers',
    })
  })

  it('starts a weak day with what was done and hands the main focus to tomorrow', () => {
    const recap = buildEveningRecap({
      ...quietDay,
      mainFocus: deck,
      habitsDone: [{ name: 'Evening walk', days: 1 }],
      openPriorities: [deck, { id: 'mail', title: 'Answer Sam' }],
      streak: 6,
    })
    expect(recap.title).toBe('You checked off “Evening walk”.')
    expect(recap.text).toBe('Your main focus is still open. It will be there when you plan tomorrow.')
    expect(recap.facts).toEqual([
      { kind: 'done', title: 'Evening walk', detail: 'Habit' },
      { kind: 'open', title: 'Finish the pitch deck', detail: 'Suggested for tomorrow' },
    ])
  })

  it('lets the review itself count on an empty day', () => {
    expect(buildEveningRecap({ ...quietDay, streak: 6 })).toEqual({
      title: 'You took a moment to look back.',
      text: 'Your streak is at 6 days.',
      facts: [],
      tomorrow: null,
    })
    expect(buildEveningRecap(quietDay).text).toBe('Your review is saved in your journal.')
  })

  it('says nothing about a main focus that is open but will not be suggested', () => {
    const recap = buildEveningRecap({ ...quietDay, mainFocus: deck })
    expect(JSON.stringify(recap)).not.toMatch(/focus|pitch deck/i)
  })

  it('does not repeat in a list what the headline already names', () => {
    const recap = buildEveningRecap({ ...quietDay, habitsDone: [{ name: 'Evening walk', days: 4 }] })
    expect(recap.title).toBe('You checked off “Evening walk”.')
    expect(recap.text).toBe('That makes 4 days in a row.')
    expect(recap.facts).toEqual([])
  })

  it('keeps long names out of the headline and in the list', () => {
    const title = 'Prepare the quarterly report for the board meeting'
    const recap = buildEveningRecap({ ...quietDay, tasksDone: [{ id: 'report', title }] })
    expect(recap.title).toBe('You finished a task today.')
    expect(recap.facts).toEqual([{ kind: 'done', title, detail: 'Task' }])
  })

  it('does not claim an exact run beyond the history it read', () => {
    const recap = buildEveningRecap({ ...quietDay, habitsDone: [{ name: 'Read', days: 61 }] })
    expect(recap.text).toBe('That makes 60+ days in a row.')
  })
})

describe('tomorrowWords', () => {
  const field = { id: 'f', field_type: 'textarea', config: { tomorrowFocus: true }, sort_order: 0 } as unknown as TemplateField
  const answer = (value_text: string | null) => ({ f: { field_id: 'f', value_text } as FieldValue })

  it('reads the answer of the flagged field as one line', () => {
    expect(tomorrowWords([field], answer('  Call\n the customers '))).toBe('Call the customers')
  })

  it('is null without an answer or without such a field', () => {
    expect(tomorrowWords([field], answer('  '))).toBeNull()
    expect(tomorrowWords([{ ...field, config: {} }], answer('Call'))).toBeNull()
  })
})

describe('fetchEveningRecap', () => {
  const metadata = createDefaultTodayPlanMetadata()
  metadata.outcomes = [
    { id: 'outcome-must_win', role: 'must_win', title: deck.title, task_id: deck.id, duration_minutes: 90 },
  ]
  const notes = serializeTodayPlanNotes(metadata)
  const options = { today: '2026-12-30', timezone: 'Europe/Berlin', carriesOver: true, streak: 2, tomorrow: null }

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  /** Answers each table with its rows; open and completed tasks are told apart by their filter. */
  function client(rows: { habits?: unknown[]; logs?: unknown[]; done?: unknown[]; open?: unknown[]; error?: unknown; hang?: boolean }) {
    const calls: Array<[string, string, unknown[]]> = []
    const from = (table: string) => {
      let completed = false
      const builder: Record<string, unknown> = {}
      for (const method of ['select', 'eq', 'neq', 'is', 'in', 'gte', 'lt', 'lte', 'order', 'maybeSingle']) {
        builder[method] = (...args: unknown[]) => {
          calls.push([table, method, args])
          if (method === 'eq' && args[0] === 'is_completed') completed = args[1] === true
          return builder
        }
      }
      builder.then = (resolve: (value: unknown) => unknown, reject: (cause: unknown) => unknown) => {
        if (rows.hang) return new Promise(() => {})
        const data = {
          day_plans: { notes },
          habits: rows.habits ?? [],
          habit_logs: rows.logs ?? [],
          tasks: completed ? (rows.done ?? []) : (rows.open ?? []),
        }[table]
        return Promise.resolve({ data, error: rows.error ?? null }).then(resolve, reject)
      }
      return builder
    }
    return { supabase: { from } as unknown as SupabaseClient, calls }
  }

  it('reads the local day and builds the recap from it', async () => {
    const { supabase, calls } = client({
      habits: [{ id: 'walk', name: 'Evening walk', emoji: null }, { id: 'read', name: 'Read', emoji: null }],
      logs: ['2026-12-30', '2026-12-29', '2026-12-28'].map((log_date) => ({ habit_id: 'walk', log_date })),
      done: [deck],
    })
    const recap = await fetchEveningRecap(supabase, 'user-1', options)
    expect(recap?.title).toBe('You finished your main focus.')
    expect(recap?.facts[1]).toEqual({ kind: 'done', title: 'Evening walk', detail: '3 days in a row' })
    expect(calls).toContainEqual(['tasks', 'gte', ['completed_at', '2026-12-29T23:00:00.000Z']])
    expect(calls).toContainEqual(['tasks', 'lt', ['completed_at', '2026-12-30T23:00:00.000Z']])
    for (const table of ['day_plans', 'habits', 'habit_logs', 'tasks']) {
      expect(calls).toContainEqual([table, 'eq', ['user_id', 'user-1']])
    }
  })

  it('offers an open main focus for tomorrow only while tomorrow is unplanned', async () => {
    const open = [{ ...deck, due_date: null, priority: null, estimate_minutes: null }]
    const offered = await fetchEveningRecap(client({ open }).supabase, 'user-1', options)
    expect(offered?.facts).toEqual([{ kind: 'open', title: deck.title, detail: 'Suggested for tomorrow' }])
    const planned = await fetchEveningRecap(client({ open }).supabase, 'user-1', { ...options, carriesOver: false })
    expect(planned?.facts).toEqual([])
  })

  it('answers null when a read fails or takes too long', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await fetchEveningRecap(client({ error: { message: 'no' } }).supabase, 'user-1', options)).toBeNull()

    vi.useFakeTimers()
    const slow = fetchEveningRecap(client({ hang: true }).supabase, 'user-1', options)
    await vi.advanceTimersByTimeAsync(3000)
    expect(await slow).toBeNull()
  })
})
