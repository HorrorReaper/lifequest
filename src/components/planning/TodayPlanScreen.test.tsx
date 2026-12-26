import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TodayPlanScreen } from './TodayPlanScreen'
import { createDefaultTodayPlanMetadata, serializeTodayPlanNotes } from '@/lib/today-plan'

const mocks = vi.hoisted(() => ({ calendarSyncEnabled: vi.fn(async () => true), fetchCarryOver: vi.fn(), fetchWeeklyPlan: vi.fn(), from: vi.fn(), profile: { timezone: 'UTC', onboarding_complete: true }, failedTable: '',
  eqCalls: [] as Array<[string, string, unknown]>, ritualRows: [] as unknown[], planRow: { blocks: [{ id: 'block-1' }], notes: 'Keep these notes' } as unknown }))
vi.mock('next/navigation', () => ({ redirect: (path: string) => { throw new Error(`redirect:${path}`) } }))
vi.mock('@/lib/admin', () => ({ showAdminUi: async () => true }))
vi.mock('@/lib/integrations/google-calendar/enabled', () => ({ calendarSyncEnabled: mocks.calendarSyncEnabled }))
vi.mock('@/lib/carry-over', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/carry-over')>()),
  fetchCarryOver: mocks.fetchCarryOver,
}))
vi.mock('@/lib/weekly-plan', () => ({ fetchWeeklyPlan: mocks.fetchWeeklyPlan }))
vi.mock('@/components/planning/TodayPlanner', () => ({ TodayPlanner: () => null }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({
  auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) }, from: mocks.from,
}) }))

const savedBlock = { id: 'block-1', title: 'Existing task', start_time: '09:00', end_time: '10:00', category: 'deep_work', source_type: 'task', source_id: 'task-1' }

beforeEach(() => {
  mocks.fetchCarryOver.mockReset()
  mocks.fetchWeeklyPlan.mockReset()
  mocks.fetchWeeklyPlan.mockResolvedValue({ state: 'unavailable' })
  mocks.fetchCarryOver.mockResolvedValue({ focus: null, openTasks: [] })
  mocks.failedTable = ''
  mocks.from.mockClear()
  mocks.ritualRows = []
  mocks.eqCalls.length = 0
  mocks.planRow = { blocks: [savedBlock], notes: 'Keep these notes' }
  mocks.from.mockImplementation((table: string) => {
    const data = table === 'profiles' ? mocks.profile
      : table === 'day_plans' ? mocks.planRow
        : table === 'tasks' ? [{ id: 'task-1', title: 'Existing task', priority: 'high', due_date: null, estimate_minutes: 60 }]
          : table === 'ritual_settings' ? mocks.ritualRows
            : []
    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => { mocks.eqCalls.push([table, column, value]); return builder },
      order: () => builder,
      is: () => builder, neq: () => builder,
      limit: () => builder, or: () => builder, maybeSingle: () => builder,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data, error: table === mocks.failedTable ? { message: 'offline' } : null }).then(resolve),
    }
    return builder
  })
})

describe('shared Daily Planner screen', () => {
  afterEach(() => vi.useRealTimers())

  it('loads the same tasks, plan, notes and task links in public and Work views', async () => {
    const publicScreen = await TodayPlanScreen({ requestedStep: 'timeline' })
    const workScreen = await TodayPlanScreen({ requestedStep: 'timeline', embedded: true, returnHref: '/admin/work' })
    expect(workScreen.props.initialBlocks).toEqual([savedBlock])
    expect(workScreen.props.initialNotes).toBe('Keep these notes')
    expect(workScreen.props.tasks).toEqual(publicScreen.props.tasks)
    expect(workScreen.props.initialBlocks).toEqual(publicScreen.props.initialBlocks)
    expect(workScreen.props.startAt).toBe('timeline')
    expect(workScreen.props.returnHref).toBe('/admin/work')
    expect(publicScreen.props.returnHref).toBe('/dashboard')
  })

  it('opens an existing plan in the editor, and the ritual only on request', async () => {
    expect((await TodayPlanScreen({})).props.startAt).toBe('timeline')
    expect((await TodayPlanScreen({ requestedStep: 'ritual' })).props.startAt).toBeUndefined()
  })

  it('hands the planner the profile timezone for the current time', async () => {
    expect((await TodayPlanScreen({})).props.timezone).toBe('UTC')
  })

  it('lets the planner load calendar events only with a connected Google Calendar', async () => {
    mocks.calendarSyncEnabled.mockResolvedValueOnce(true)
    expect((await TodayPlanScreen({})).props.calendarEventsEnabled).toBe(true)
    mocks.calendarSyncEnabled.mockResolvedValueOnce(false)
    expect((await TodayPlanScreen({})).props.calendarEventsEnabled).toBe(false)
  })

  it('plans tomorrow in the profile timezone and reads that day', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T21:00:00Z') })
    mocks.planRow = null
    const screen = await TodayPlanScreen({ day: 'tomorrow' })

    expect(screen.props.date).toBe('2026-12-21')
    expect(screen.props.dateLabel).toBe('Tomorrow · Monday, December 21')
    expect(screen.props.flow).toBe('tomorrow')
    // Due labels read against the real today, not the planned day.
    expect(screen.props.calendarToday).toBe('2026-12-20')
    expect(screen.props.startAt).toBeUndefined()
    expect(mocks.eqCalls).toContainEqual(['day_plans', 'plan_date', '2026-12-21'])
    expect(mocks.eqCalls).toContainEqual(['habit_logs', 'log_date', '2026-12-21'])
    expect(mocks.eqCalls).toContainEqual(['journal_entries', 'entry_date', '2026-12-21'])
  })

  it('opens a planned tomorrow on the timeline', async () => {
    const screen = await TodayPlanScreen({ day: 'tomorrow' })
    expect(screen.props.flow).toBe('tomorrow')
    expect(screen.props.startAt).toBe('timeline')
  })

  it('opens the check-in for a plan made the evening before', async () => {
    mocks.planRow = {
      blocks: [savedBlock],
      notes: serializeTodayPlanNotes({ ...createDefaultTodayPlanMetadata(), planned_ahead_at: '2026-12-19T20:00:00Z' }),
    }
    const screen = await TodayPlanScreen({})
    expect(screen.props.flow).toBe('checkin')
    expect(screen.props.startAt).toBeUndefined()
  })

  it('sorts tasks overdue for tomorrow first, then those due tomorrow', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T10:00:00Z') })
    mocks.from.mockImplementation((table: string) => {
      const data = table === 'profiles' ? mocks.profile
        : table === 'tasks' ? [
          { id: 'later', title: 'Later', priority: 'high', due_date: '2026-12-25', estimate_minutes: null },
          { id: 'due', title: 'Due tomorrow', priority: 'low', due_date: '2026-12-21', estimate_minutes: null },
          { id: 'over', title: 'Due today', priority: 'low', due_date: '2026-12-20', estimate_minutes: null },
        ]
          : table === 'day_plans' ? null : []
      const builder = {
        select: () => builder, eq: () => builder, order: () => builder, is: () => builder, neq: () => builder,
        limit: () => builder, or: () => builder, maybeSingle: () => builder,
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data, error: null }).then(resolve),
      }
      return builder
    })
    const screen = await TodayPlanScreen({ day: 'tomorrow' })
    expect(screen.props.tasks.map((task: { id: string }) => task.id)).toEqual(['over', 'due', 'later'])
    expect(screen.props.tasks[0].isOverdue).toBe(true)
  })

  it('keeps today as it was without a day', async () => {
    const screen = await TodayPlanScreen({})
    expect(screen.props.flow).toBe('today')
    expect(screen.props.startAt).toBe('timeline')
  })

  it('carries today over into the evening plan for tomorrow', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T21:00:00Z') })
    mocks.planRow = null
    mocks.fetchCarryOver.mockResolvedValue({
      focus: 'Ship the release',
      openTasks: [{ id: 'task-9', title: 'Left open', dueDate: null, priority: 'medium', isOverdue: false, estimateMinutes: null }],
    })
    const screen = await TodayPlanScreen({ day: 'tomorrow' })

    expect(mocks.fetchCarryOver).toHaveBeenCalledWith(expect.anything(), 'user-1', {
      sourceDay: '2026-12-20',
      planDate: '2026-12-21',
      eveningReviewTemplateId: null,
    })
    expect(screen.props.carryOver).toEqual({
      focus: 'Ship the release',
      openTasks: [expect.objectContaining({ id: 'task-9' })],
      source: 'today',
    })
    expect(screen.props.tasks.map((task: { id: string }) => task.id)).toEqual(['task-1', 'task-9'])
  })

  it('carries yesterday over into the morning ritual without a plan made ahead', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T07:00:00Z') })
    mocks.planRow = null
    const screen = await TodayPlanScreen({})
    expect(mocks.fetchCarryOver).toHaveBeenCalledWith(expect.anything(), 'user-1', expect.objectContaining({ sourceDay: '2026-12-19', planDate: '2026-12-20' }))
    expect(screen.props.carryOver.source).toBe('yesterday')
  })

  it('carries nothing into the editor or the check-in', async () => {
    const editor = await TodayPlanScreen({})
    expect(editor.props.startAt).toBe('timeline')
    expect(editor.props.carryOver).toBeUndefined()

    mocks.planRow = {
      blocks: [savedBlock],
      notes: serializeTodayPlanNotes({ ...createDefaultTodayPlanMetadata(), planned_ahead_at: '2026-12-19T20:00:00Z' }),
    }
    const checkin = await TodayPlanScreen({})
    expect(checkin.props.flow).toBe('checkin')
    expect(checkin.props.carryOver).toBeUndefined()
    expect(mocks.fetchCarryOver).not.toHaveBeenCalled()
  })

  it('does not list a carried task twice', async () => {
    mocks.planRow = null
    mocks.fetchCarryOver.mockResolvedValue({
      focus: null,
      openTasks: [{ id: 'task-1', title: 'Existing task', dueDate: null, priority: 'high', isOverdue: false, estimateMinutes: 60 }],
    })
    const screen = await TodayPlanScreen({ day: 'tomorrow' })
    expect(screen.props.tasks.map((task: { id: string }) => task.id)).toEqual(['task-1'])
  })

  it('passes the Evening Review template from the ritual settings', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T21:00:00Z') })
    mocks.planRow = null
    mocks.ritualRows = [
      { ritual: 'weekly_review', template_id: 'tpl-weekly' },
      { ritual: 'evening_review', template_id: 'tpl-evening' },
    ]
    await TodayPlanScreen({ day: 'tomorrow' })
    expect(mocks.fetchCarryOver).toHaveBeenCalledWith(expect.anything(), 'user-1', expect.objectContaining({ eveningReviewTemplateId: 'tpl-evening' }))
  })

  it('still carries open tasks and logs one fixed message when the ritual settings fail to load', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T21:00:00Z') })
    mocks.planRow = null
    mocks.failedTable = 'ritual_settings'
    mocks.fetchCarryOver.mockResolvedValue({
      focus: null,
      openTasks: [{ id: 'task-9', title: 'Left open', dueDate: null, priority: 'medium', isOverdue: false, estimateMinutes: null }],
    })
    const screen = await TodayPlanScreen({ day: 'tomorrow' })
    expect(mocks.fetchCarryOver).toHaveBeenCalledWith(expect.anything(), 'user-1', expect.objectContaining({ eveningReviewTemplateId: null }))
    expect(screen.props.carryOver.openTasks).toHaveLength(1)
    expect(log).toHaveBeenCalledTimes(1)
    expect(log).toHaveBeenCalledWith('Planner settings could not be loaded')
    log.mockRestore()
  })

  it('reads the planned day\'s week from the Weekly Plan template and passes its outcomes', async () => {
    // Sunday evening: Monday is planned, so the new week counts.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T21:00:00Z') })
    mocks.planRow = null
    mocks.ritualRows = [
      { ritual: 'evening_review', template_id: 'tpl-evening' },
      { ritual: 'weekly_plan', template_id: 'tpl-week' },
    ]
    mocks.fetchWeeklyPlan.mockResolvedValue({ state: 'planned', plan: { entryId: 'e', theme: 'Theme', outcomes: ['Launch the beta'] } })
    const screen = await TodayPlanScreen({ day: 'tomorrow' })
    expect(mocks.fetchWeeklyPlan).toHaveBeenCalledWith(expect.anything(), 'user-1', { day: '2026-12-21', templateId: 'tpl-week' })
    expect(screen.props.weeklyOutcomes).toEqual(['Launch the beta'])
  })

  it('offers the outcomes in the check-in and the ritual over a plan made ahead, but reads nothing for the editor', async () => {
    mocks.fetchWeeklyPlan.mockResolvedValue({ state: 'planned', plan: { entryId: 'e', theme: null, outcomes: ['Launch the beta'] } })
    const editor = await TodayPlanScreen({})
    expect(editor.props.startAt).toBe('timeline')
    expect(editor.props.weeklyOutcomes).toEqual([])
    expect(mocks.fetchWeeklyPlan).not.toHaveBeenCalled()
    expect(mocks.from).not.toHaveBeenCalledWith('ritual_settings')
    mocks.planRow = {
      blocks: [savedBlock],
      notes: serializeTodayPlanNotes({ ...createDefaultTodayPlanMetadata(), planned_ahead_at: '2026-12-19T20:00:00Z' }),
    }
    const checkin = await TodayPlanScreen({})
    expect(checkin.props.flow).toBe('checkin')
    expect(checkin.props.weeklyOutcomes).toEqual(['Launch the beta'])
    const ritual = await TodayPlanScreen({ requestedStep: 'ritual' })
    expect(ritual.props.carryOver).toBeUndefined()
    expect(ritual.props.weeklyOutcomes).toEqual(['Launch the beta'])
  })

  it.each(['open', 'unavailable'])('offers no outcomes when the week is %s', async (state) => {
    mocks.planRow = null
    mocks.fetchWeeklyPlan.mockResolvedValue({ state })
    expect((await TodayPlanScreen({})).props.weeklyOutcomes).toEqual([])
  })

  it.each(['day_plans', 'tasks', 'profiles'])('refuses to offer an empty replacement when %s fails to load', async (table) => {
    mocks.failedTable = table
    await expect(TodayPlanScreen({ embedded: true })).rejects.toThrow('could not be loaded')
  })
})
