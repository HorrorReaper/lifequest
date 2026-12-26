import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  CARRIED_FOCUS_MINUTES,
  carryOverSourceDay,
  fetchCarryOver,
  openCarryOverTaskIds,
  tomorrowFocusField,
  toPlannerTask,
  withCarriedFocus,
} from '@/lib/carry-over'
import { createDefaultTodayPlanMetadata, MAX_OUTCOME_TITLE_LENGTH, parseTodayPlanNotes, serializeTodayPlanNotes } from '@/lib/today-plan'

afterEach(() => vi.restoreAllMocks())

const outcome = (role: 'must_win' | 'progress' | 'health', title: string, task_id: string | null) => ({
  id: `o-${role}`, role, title, task_id, duration_minutes: 60,
})

describe('carryOverSourceDay', () => {
  const base = { planDate: '2026-12-21', calendarToday: '2026-12-20', plannedAhead: false }
  it('reads today when planning tomorrow, yesterday in the morning ritual', () => {
    expect(carryOverSourceDay({ ...base, flow: 'tomorrow', startAt: undefined })).toBe('2026-12-20')
    expect(carryOverSourceDay({ ...base, planDate: '2026-12-20', flow: 'today', startAt: undefined })).toBe('2026-12-19')
  })
  it('reads nothing for the editor, the check-in, or a ritual over a plan made ahead', () => {
    expect(carryOverSourceDay({ ...base, flow: 'tomorrow', startAt: 'timeline' })).toBeNull()
    expect(carryOverSourceDay({ ...base, flow: 'today', startAt: 'timeline' })).toBeNull()
    expect(carryOverSourceDay({ ...base, flow: 'checkin', startAt: undefined })).toBeNull()
    expect(carryOverSourceDay({ ...base, flow: 'today', startAt: undefined, plannedAhead: true })).toBeNull()
  })
})

describe('tomorrowFocusField', () => {
  it('takes the first flagged text or textarea field by sort order', () => {
    const fields = [
      { id: 'b', field_type: 'textarea', config: { tomorrowFocus: true }, sort_order: 5 },
      { id: 'a', field_type: 'text', config: { tomorrowFocus: true }, sort_order: 2 },
      { id: 'c', field_type: 'rating', config: { tomorrowFocus: true }, sort_order: 1 },
    ]
    expect(tomorrowFocusField(fields)?.id).toBe('a')
  })
  it('ignores unflagged fields, other types and odd configs', () => {
    expect(tomorrowFocusField([
      { id: 'a', field_type: 'text', config: {}, sort_order: 1 },
      { id: 'b', field_type: 'slider', config: { tomorrowFocus: true }, sort_order: 2 },
      { id: 'c', field_type: 'text', config: { tomorrowFocus: 'true' }, sort_order: 3 },
      { id: 'd', field_type: 'text', config: null, sort_order: 4 },
    ])).toBeNull()
  })
})

describe('openCarryOverTaskIds', () => {
  it('returns the task ids of the main focus and second task, in role order, once each', () => {
    const metadata = {
      ...createDefaultTodayPlanMetadata(),
      outcomes: [
        outcome('progress', 'Invoice', 'task-2'),
        outcome('health', 'Walk', 'task-3'),
        outcome('must_win', 'Brief', 'task-1'),
      ],
    }
    expect(openCarryOverTaskIds(metadata)).toEqual(['task-1', 'task-2'])
    expect(openCarryOverTaskIds({ ...metadata, outcomes: [outcome('must_win', 'A', 't'), outcome('progress', 'A again', 't')] })).toEqual(['t'])
  })
  it('leaves out text priorities, empty titles and a missing plan', () => {
    const metadata = { ...createDefaultTodayPlanMetadata(), outcomes: [outcome('must_win', 'Just text', null), outcome('progress', '  ', 'task-2')] }
    expect(openCarryOverTaskIds(metadata)).toEqual([])
    expect(openCarryOverTaskIds(null)).toEqual([])
  })
})

describe('withCarriedFocus', () => {
  it('fills an empty main focus with the focus as a text priority', () => {
    const result = withCarriedFocus(createDefaultTodayPlanMetadata(), '  Ship the release ')
    expect(result.outcomes).toEqual([
      { id: 'outcome-must_win', role: 'must_win', title: 'Ship the release', task_id: null, duration_minutes: CARRIED_FOCUS_MINUTES },
    ])
  })
  it('replaces a main focus with an empty title but keeps the other priorities', () => {
    const metadata = { ...createDefaultTodayPlanMetadata(), outcomes: [outcome('must_win', ' ', null), outcome('progress', 'Invoice', 'task-2')] }
    const result = withCarriedFocus(metadata, 'Ship')
    expect(result.outcomes.map((o) => [o.role, o.title])).toEqual([['progress', 'Invoice'], ['must_win', 'Ship']])
  })
  it('keeps a chosen main focus, and changes nothing without a focus', () => {
    const metadata = { ...createDefaultTodayPlanMetadata(), outcomes: [outcome('must_win', 'Brief', 'task-1')] }
    expect(withCarriedFocus(metadata, 'Ship')).toBe(metadata)
    const empty = createDefaultTodayPlanMetadata()
    expect(withCarriedFocus(empty, null)).toBe(empty)
    expect(withCarriedFocus(empty, '   ')).toBe(empty)
  })
})

describe('toPlannerTask', () => {
  it('maps a task row and flags it overdue against the planned day', () => {
    expect(toPlannerTask({ id: 't', title: 'Brief', due_date: '2026-12-20', priority: null, estimate_minutes: 45 }, '2026-12-21')).toEqual({
      id: 't', title: 'Brief', dueDate: '2026-12-20', priority: 'medium', isOverdue: true, estimateMinutes: 45,
    })
    expect(toPlannerTask({ id: 't', title: 'Brief', due_date: null, priority: 'high', estimate_minutes: null }, '2026-12-21').isOverdue).toBe(false)
  })
})

type Result = { data: unknown; error: unknown }
function fakeClient(tables: Record<string, Result>, calls: unknown[][] = []) {
  return {
    from: (table: string) => {
      const result = tables[table] ?? { data: null, error: null }
      const record = (method: string) => (...args: unknown[]) => { calls.push([table, method, ...args]); return builder }
      const builder = {
        select: record('select'), eq: record('eq'), in: record('in'), is: record('is'), neq: record('neq'),
        order: record('order'), limit: record('limit'),
        maybeSingle: async () => result,
        then: (resolve: (value: Result) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result).then(resolve, reject),
      }
      return builder
    },
  } as unknown as SupabaseClient
}

describe('fetchCarryOver', () => {
  const input = { sourceDay: '2026-12-20', planDate: '2026-12-21', eveningReviewTemplateId: 'tpl-evening' }
  const notes = serializeTodayPlanNotes({
    ...createDefaultTodayPlanMetadata(),
    outcomes: [outcome('must_win', 'Brief', 'task-1'), outcome('progress', 'Invoice', 'task-2')],
  })

  it('reads the focus from the source day\'s complete Evening Review and the still-open priority tasks', async () => {
    const calls: unknown[][] = []
    const client = fakeClient({
      template_fields: { data: [{ id: 'f-focus', field_type: 'text', config: { tomorrowFocus: true }, sort_order: 5 }], error: null },
      journal_entries: { data: { id: 'entry-1' }, error: null },
      journal_responses: { data: { value_text: '  Ship the release  ' }, error: null },
      day_plans: { data: { notes }, error: null },
      // The query filters out done and cancelled tasks; only task-2 is still open.
      tasks: { data: [{ id: 'task-2', title: 'Invoice', due_date: null, priority: 'low', estimate_minutes: 30 }], error: null },
    }, calls)

    const result = await fetchCarryOver(client, 'user-1', input)

    expect(result.focus).toBe('Ship the release')
    expect(result.openTasks.map((task) => task.id)).toEqual(['task-2'])
    expect(calls).toContainEqual(['template_fields', 'eq', 'template_id', 'tpl-evening'])
    expect(calls).toContainEqual(['journal_entries', 'eq', 'entry_date', '2026-12-20'])
    expect(calls).toContainEqual(['journal_entries', 'eq', 'is_complete', true])
    expect(calls).toContainEqual(['journal_entries', 'eq', 'user_id', 'user-1'])
    expect(calls).toContainEqual(['journal_responses', 'eq', 'field_id', 'f-focus'])
    expect(calls).toContainEqual(['day_plans', 'eq', 'plan_date', '2026-12-20'])
    expect(calls).toContainEqual(['tasks', 'in', 'id', ['task-1', 'task-2']])
    expect(calls).toContainEqual(['tasks', 'eq', 'is_completed', false])
    expect(calls).toContainEqual(['tasks', 'neq', 'status', 'cancelled'])
    expect(calls).toContainEqual(['tasks', 'is', 'parent_task_id', null])
    expect(calls).toContainEqual(['tasks', 'eq', 'user_id', 'user-1'])
  })

  it('has no focus without a template, a flagged field, an entry or text', async () => {
    expect((await fetchCarryOver(fakeClient({}), 'u', { ...input, eveningReviewTemplateId: null })).focus).toBeNull()
    expect((await fetchCarryOver(fakeClient({ template_fields: { data: [{ id: 'f', field_type: 'text', config: {}, sort_order: 1 }], error: null } }), 'u', input)).focus).toBeNull()
    expect((await fetchCarryOver(fakeClient({
      template_fields: { data: [{ id: 'f', field_type: 'text', config: { tomorrowFocus: true }, sort_order: 1 }], error: null },
      journal_entries: { data: null, error: null },
    }), 'u', input)).focus).toBeNull()
    expect((await fetchCarryOver(fakeClient({
      template_fields: { data: [{ id: 'f', field_type: 'text', config: { tomorrowFocus: true }, sort_order: 1 }], error: null },
      journal_entries: { data: { id: 'e' }, error: null },
      journal_responses: { data: { value_text: '   ' }, error: null },
    }), 'u', input)).focus).toBeNull()
  })

  it('normalises a long, multi-line answer once so the stored focus round-trips unchanged', async () => {
    const focusFor = async (answer: string) => (await fetchCarryOver(fakeClient({
      template_fields: { data: [{ id: 'f', field_type: 'textarea', config: { tomorrowFocus: true }, sort_order: 1 }], error: null },
      journal_entries: { data: { id: 'e' }, error: null },
      journal_responses: { data: { value_text: answer }, error: null },
    }), 'u', input)).focus

    const long = await focusFor(`  Ship\n\nthe   release\t today ${'x'.repeat(300)}`)
    expect(long).toBe(`Ship the release today ${'x'.repeat(300)}`.slice(0, MAX_OUTCOME_TITLE_LENGTH))
    expect(long).toHaveLength(MAX_OUTCOME_TITLE_LENGTH)
    // The cut can land on a space; it is trimmed again.
    expect(await focusFor(`${'a'.repeat(MAX_OUTCOME_TITLE_LENGTH - 1)} bbb`)).toBe('a'.repeat(MAX_OUTCOME_TITLE_LENGTH - 1))
    // The cut can land inside an emoji; half of one is dropped, not kept.
    expect(await focusFor(`${'a'.repeat(MAX_OUTCOME_TITLE_LENGTH - 1)}🚀 go`)).toBe('a'.repeat(MAX_OUTCOME_TITLE_LENGTH - 1))
    expect(await focusFor(' \n\t ')).toBeNull()

    // What the planner stores comes back from the saved notes as the same title.
    const stored = withCarriedFocus(createDefaultTodayPlanMetadata(), long)
    const reread = parseTodayPlanNotes(serializeTodayPlanNotes(stored)).metadata
    expect(reread?.outcomes.find((item) => item.role === 'must_win')?.title).toBe(long)
  })

  it('reads no tasks when the source day has no task priorities', async () => {
    const calls: unknown[][] = []
    const result = await fetchCarryOver(fakeClient({ day_plans: { data: null, error: null } }, calls), 'u', input)
    expect(result.openTasks).toEqual([])
    expect(calls.some((call) => call[0] === 'tasks')).toBe(false)
  })

  it('returns nothing and logs a fixed message when a read fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await fetchCarryOver(fakeClient({ day_plans: { data: null, error: { message: 'offline' } } }), 'u', input)
    expect(result).toEqual({ focus: null, openTasks: [] })
    expect(log).toHaveBeenCalledWith('Carry-over could not be loaded')
  })
})
