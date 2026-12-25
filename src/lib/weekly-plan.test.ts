import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchWeeklyPlan, weeklyPlanHref, weeklyRole } from '@/lib/weekly-plan'
import { MAX_OUTCOME_TITLE_LENGTH } from '@/lib/today-plan'

afterEach(() => vi.restoreAllMocks())

type Result = { data: unknown; error: unknown }

function fakeClient(tables: Record<string, Result>, calls: unknown[][] = []) {
  return {
    from: (table: string) => {
      const result = tables[table] ?? { data: null, error: null }
      const record = (method: string) => (...args: unknown[]) => { calls.push([table, method, ...args]); return builder }
      const builder = {
        select: record('select'), eq: record('eq'), in: record('in'), gte: record('gte'), lte: record('lte'),
        order: record('order'), limit: record('limit'),
        maybeSingle: async () => result,
        then: (resolve: (value: Result) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result).then(resolve, reject),
      }
      return builder
    },
  } as unknown as SupabaseClient
}

const ok = (data: unknown): Result => ({ data, error: null })
const field = (id: string, role: unknown, sort_order: number, field_type = 'text') => ({ id, field_type, config: { weeklyRole: role }, sort_order })
// Out of order on purpose: the reader sorts by sort_order.
const fields = [field('o2', 'outcome', 2), field('theme', 'theme', 0), field('o1', 'outcome', 1), field('o3', 'outcome', 3)]
const answer = (field_id: string, value_text: string | null) => ({ field_id, value_text })
const input = { day: '2026-12-23', templateId: 'tpl-week' }

const read = (answers: unknown[], calls?: unknown[][]) =>
  fetchWeeklyPlan(fakeClient({
    template_fields: ok(fields),
    journal_entries: ok({ id: 'entry-1' }),
    journal_responses: ok(answers),
  }, calls), 'user-1', input)

describe('weeklyRole', () => {
  it('reads the role of text and textarea fields only', () => {
    expect(weeklyRole(field('a', 'theme', 0))).toBe('theme')
    expect(weeklyRole(field('a', 'outcome', 0, 'textarea'))).toBe('outcome')
    expect(weeklyRole(field('a', 'outcome', 0, 'rating'))).toBeNull()
    expect(weeklyRole(field('a', 'other', 0))).toBeNull()
    expect(weeklyRole({ field_type: 'text', config: null })).toBeNull()
  })
})

describe('weeklyPlanHref', () => {
  const setting = { enabled: true, templateId: 'tpl-week' }
  it('leads to a new Weekly Plan from Monday to Saturday', () => {
    expect(weeklyPlanHref(setting, '2026-12-21')).toBe('/journal/new/tpl-week')
    expect(weeklyPlanHref(setting, '2026-12-26')).toBe('/journal/new/tpl-week')
  })
  it('offers nothing on Sunday, with the ritual off, or without a template', () => {
    expect(weeklyPlanHref(setting, '2026-12-27')).toBeNull()
    expect(weeklyPlanHref({ ...setting, enabled: false }, '2026-12-21')).toBeNull()
    expect(weeklyPlanHref({ ...setting, templateId: null }, '2026-12-21')).toBeNull()
  })
})

describe('fetchWeeklyPlan', () => {
  it('returns the theme and the outcomes in field order', async () => {
    const calls: unknown[][] = []
    expect(await read([answer('o2', 'Three workouts'), answer('o1', ' Launch the beta '), answer('theme', 'Finish before starting')], calls)).toEqual({
      state: 'planned',
      plan: { entryId: 'entry-1', theme: 'Finish before starting', outcomes: ['Launch the beta', 'Three workouts'] },
    })
    expect(calls).toContainEqual(['template_fields', 'eq', 'template_id', 'tpl-week'])
    expect(calls).toContainEqual(['journal_entries', 'eq', 'user_id', 'user-1'])
    expect(calls).toContainEqual(['journal_entries', 'eq', 'template_id', 'tpl-week'])
    expect(calls).toContainEqual(['journal_entries', 'eq', 'is_complete', true])
    expect(calls).toContainEqual(['journal_entries', 'order', 'created_at', { ascending: false }])
    expect(calls).toContainEqual(['journal_responses', 'eq', 'entry_id', 'entry-1'])
    expect(calls).toContainEqual(['journal_responses', 'in', 'field_id', ['theme', 'o1', 'o2', 'o3']])
  })

  it.each([['Monday', '2026-12-21'], ['Sunday', '2026-12-27']])('reads the Sunday before through Saturday on a %s', async (_name, day) => {
    const calls: unknown[][] = []
    await fetchWeeklyPlan(fakeClient({ template_fields: ok(fields) }, calls), 'user-1', { ...input, day })
    expect(calls).toContainEqual(['journal_entries', 'gte', 'entry_date', '2026-12-20'])
    expect(calls).toContainEqual(['journal_entries', 'lte', 'entry_date', '2026-12-26'])
  })

  it('leaves out empty and repeated outcomes, and reads each answer as one capped line', async () => {
    const long = 'x'.repeat(300)
    const result = await read([answer('theme', '  '), answer('o1', 'Launch\n the   beta'), answer('o2', 'Launch the beta'), answer('o3', long)])
    expect(result).toEqual({
      state: 'planned',
      plan: { entryId: 'entry-1', theme: null, outcomes: ['Launch the beta', long.slice(0, MAX_OUTCOME_TITLE_LENGTH)] },
    })
  })

  it('is open when the week has no complete entry', async () => {
    expect(await fetchWeeklyPlan(fakeClient({ template_fields: ok(fields) }), 'user-1', input)).toEqual({ state: 'open' })
  })

  it('is unavailable without a template, marked fields or marked answers', async () => {
    const calls: unknown[][] = []
    expect(await fetchWeeklyPlan(fakeClient({}, calls), 'user-1', { ...input, templateId: null })).toEqual({ state: 'unavailable' })
    expect(calls).toEqual([])
    expect(await fetchWeeklyPlan(fakeClient({
      template_fields: ok([{ id: 'o1', field_type: 'text', config: {}, sort_order: 1 }]),
      journal_entries: ok({ id: 'entry-1' }),
    }), 'user-1', input)).toEqual({ state: 'unavailable' })
    expect(await read([answer('o1', ' '), answer('theme', null)])).toEqual({ state: 'unavailable' })
  })

  it.each(['template_fields', 'journal_entries', 'journal_responses'])('is unavailable with one fixed log line when %s fails', async (table) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const tables: Record<string, Result> = { template_fields: ok(fields), journal_entries: ok({ id: 'entry-1' }), journal_responses: ok([]) }
    tables[table] = { data: null, error: { message: 'secret detail' } }
    expect(await fetchWeeklyPlan(fakeClient(tables), 'user-1', input)).toEqual({ state: 'unavailable' })
    expect(log.mock.calls).toEqual([['Weekly plan could not be loaded']])
  })
})
