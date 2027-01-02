import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EntryForm } from '@/components/journal/entry-form'
import type { Metric } from '@/lib/metrics'
import type { JournalTemplate, TemplateField } from '@/lib/types'
import { journalDraftKey, serializeJournalDraft } from '@/components/journal/journal-wizard'
import { useUserStore } from '@/lib/stores/user-store'

// Only the metric writes of the submit are under test here; everything else
// the form saves goes through a fake client that accepts any call.
const logMetricValue = vi.fn()
const { routerPush } = vi.hoisted(() => ({ routerPush: vi.fn() }))
const scrollTo = vi.fn()
const insertedTables: string[] = []
const inserted: Array<{ table: string; payload: unknown }> = []
const upserted: Array<{ table: string; payload: unknown }> = []
const updated: Array<{ table: string; payload: unknown }> = []
/** Rows a list read returns, by table. */
const listResults: Record<string, unknown[]> = {}

vi.mock('next/font/google', () => ({ Fraunces: () => ({ variable: 'display' }) }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => fakeClient() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, back: vi.fn(), refresh: vi.fn() }),
}))
vi.mock('@/lib/metrics', async () => {
  const actual = await vi.importActual<typeof import('@/lib/metrics')>('@/lib/metrics')
  return { ...actual, logMetricValue: (...a: unknown[]) => logMetricValue(...a) }
})
const { requestNotionSync } = vi.hoisted(() => ({ requestNotionSync: vi.fn() }))
vi.mock('@/lib/integrations/notion/request-sync', () => ({ requestNotionSync }))
const { requestCalendarSync } = vi.hoisted(() => ({ requestCalendarSync: vi.fn() }))
vi.mock('@/lib/integrations/google-calendar/request-sync', () => ({ requestCalendarSync }))

const { fetchEveningRecap } = vi.hoisted(() => ({ fetchEveningRecap: vi.fn() }))
vi.mock('@/lib/evening-recap', async () => ({
  ...(await vi.importActual<typeof import('@/lib/evening-recap')>('@/lib/evening-recap')),
  fetchEveningRecap,
}))

const singleResults: Record<string, unknown> = {
  journal_entries: { id: 'entry-new' },
  profiles: {
    total_xp: 10,
    current_streak: 1,
    best_streak: 1,
    last_journal_date: '2026-11-01',
    streak_freezes: 0,
  },
}

function fakeClient() {
  return {
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
    from(table: string) {
      const builder: Record<string, unknown> = {}
      for (const method of ['select', 'insert', 'update', 'delete', 'upsert', 'eq', 'in', 'order']) {
        builder[method] = (payload: unknown) => {
          if (method === 'insert') {
            insertedTables.push(table)
            inserted.push({ table, payload })
          }
          if (method === 'upsert') upserted.push({ table, payload })
          if (method === 'update') updated.push({ table, payload })
          return builder
        }
      }
      builder.single = async () => ({ data: singleResults[table] ?? null, error: null })
      builder.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: listResults[table] ?? [], error: null }).then(resolve)
      return builder
    },
  }
}

const template = {
  id: 'tpl-1',
  user_id: 'user-1',
  name: 'Morning',
  description: null,
  entry_type: 'morning',
  icon: '☀️',
  is_default: false,
  is_system: false,
  xp_reward: 10,
  sort_order: 0,
  is_active: true,
  created_at: '2026-10-01T08:00:00Z',
  updated_at: '2026-10-01T08:00:00Z',
} as JournalTemplate

const numberField = {
  id: 'field-steps',
  template_id: 'tpl-1',
  field_type: 'number',
  label: 'Steps',
  description: null,
  placeholder: null,
  is_required: false,
  sort_order: 0,
  config: {},
  created_at: '2026-10-01T08:00:00Z',
} as TemplateField

function metric(overrides: Partial<Metric> = {}): Metric {
  return {
    id: 'metric-weight',
    name: 'Weight',
    unit: 'kg',
    targetValue: null,
    targetDirection: null,
    templateId: 'tpl-1',
    templateName: 'Morning',
    templateArchived: false,
    sourceFieldId: null,
    createdAt: '2026-10-01T08:00:00Z',
    ...overrides,
  }
}

const weight = { metric: metric(), value: null }
const stepsMetric = {
  metric: metric({ id: 'metric-steps', name: 'Daily steps', unit: null, sourceFieldId: 'field-steps' }),
  value: null,
}

function renderForm(props: Partial<React.ComponentProps<typeof EntryForm>> = {}) {
  return render(
    <EntryForm
      userId="user-1"
      template={template}
      fields={[numberField]}
      timezone="UTC"
      today="2026-11-01"
      {...props}
    />
  )
}

function weightInput() {
  return screen.getByRole('textbox', { name: 'Weight' }) as HTMLInputElement
}

/** The template's own number field: the only textbox that is not a metrics input. */
function stepsInput() {
  return screen
    .getAllByRole('textbox')
    .find((input) => !input.id.startsWith('journal-metric-')) as HTMLInputElement
}

async function save() {
  // One footer carries the Save button.
  await act(async () => {
    fireEvent.click(screen.getAllByRole('button', { name: /save reflection/i })[0])
  })
}

beforeEach(() => {
  logMetricValue.mockReset().mockResolvedValue(undefined)
  // The user store is shared across tests: a celebration one save left open
  // must not hold the next test's completion page back.
  useUserStore.setState({ pendingStreak: null, pendingChallengeDay: null, pendingLevelUp: null })
  requestNotionSync.mockReset()
  requestCalendarSync.mockReset()
  insertedTables.length = 0
  inserted.length = 0
  upserted.length = 0
  updated.length = 0
  for (const table of Object.keys(listResults)) delete listResults[table]
  routerPush.mockClear()
  scrollTo.mockClear()
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-01T22:30:00Z') })
})

afterEach(() => {
  vi.useRealTimers()
  cleanup()
  window.sessionStorage.clear()
})

describe('EntryForm metrics block', () => {
  it('asks only for metrics that the template does not already feed from a field', () => {
    renderForm({ linkedMetrics: [weight, stepsMetric] })

    expect(screen.getByRole('textbox', { name: 'Weight' })).toBeTruthy()
    expect(screen.queryByRole('textbox', { name: 'Daily steps' })).toBeNull()
  })

  it('shows no block without linked metrics', () => {
    renderForm()

    expect(screen.queryByRole('heading', { name: 'Metrics' })).toBeNull()
  })

  it('prefills the entry date value and warns that saving replaces it', () => {
    renderForm({ linkedMetrics: [{ metric: metric(), value: 81.6 }] })

    expect(weightInput().value).toBe('81.6')
    expect(
      screen.getByText('Already logged for this day (81.6 kg). Changing it replaces it.')
    ).toBeTruthy()
  })
})

describe('EntryForm metric writes', () => {
  it('writes a typed comma decimal and a field-fed value for the day of the entry', async () => {
    renderForm({ linkedMetrics: [weight, stepsMetric] })

    fireEvent.change(weightInput(), { target: { value: '81,6' } })
    fireEvent.change(stepsInput(), { target: { value: '8200' } })
    await save()

    await waitFor(() => expect(logMetricValue).toHaveBeenCalledTimes(2))
    expect(logMetricValue).toHaveBeenCalledWith(expect.anything(), 'user-1', {
      metricId: 'metric-weight',
      date: '2026-11-01',
      value: 81.6,
      sourceEntryId: 'entry-new',
    })
    expect(logMetricValue).toHaveBeenCalledWith(expect.anything(), 'user-1', {
      metricId: 'metric-steps',
      date: '2026-11-01',
      value: 8200,
      sourceEntryId: 'entry-new',
    })
    expect(await screen.findByText('Reflection saved')).toBeTruthy()
  })

  it.each([
    // Ahead of UTC: 00:30 on Nov 2 in Berlin is still Nov 1 in UTC.
    ['Europe/Berlin', '2026-11-01T23:30:00Z', '2026-11-02'],
    // Behind UTC: 22:30 on Nov 1 in New York is already Nov 2 in UTC.
    ['America/New_York', '2026-11-02T03:30:00Z', '2026-11-01'],
  ])('files a late-evening entry in %s under the user day, not the UTC one', async (timezone, now, day) => {
    vi.setSystemTime(new Date(now))
    renderForm({ timezone, linkedMetrics: [weight] })

    fireEvent.change(weightInput(), { target: { value: '80' } })
    await save()

    await waitFor(() => expect(logMetricValue).toHaveBeenCalledTimes(1))
    expect(logMetricValue.mock.calls[0][2]).toMatchObject({ date: day })
  })

  it('writes to the date of an entry that is edited later', async () => {
    renderForm({
      existingEntryId: 'entry-old',
      existingResponses: {},
      entryDate: '2026-10-20',
      linkedMetrics: [weight],
    })

    fireEvent.change(weightInput(), { target: { value: '79.5' } })
    await save()

    await waitFor(() => expect(logMetricValue).toHaveBeenCalledTimes(1))
    expect(logMetricValue).toHaveBeenCalledWith(expect.anything(), 'user-1', {
      metricId: 'metric-weight',
      date: '2026-10-20',
      value: 79.5,
      sourceEntryId: 'entry-old',
    })
  })

  describe('a field-fed value on an edited entry', () => {
    const stepsResponse = {
      'field-steps': {
        field_id: 'field-steps',
        value_text: null,
        value_number: 8200,
        value_boolean: null,
        value_json: null,
        insight_type: null,
        topic_tags: [],
      },
    } as unknown as React.ComponentProps<typeof EntryForm>['existingResponses']

    function renderEdit() {
      renderForm({
        existingEntryId: 'entry-old',
        existingResponses: stepsResponse,
        entryDate: '2026-10-20',
        linkedMetrics: [stepsMetric],
      })
    }

    it('writes nothing when the field still holds the loaded number', async () => {
      renderEdit()

      expect(stepsInput().value).toBe('8200')
      await save()

      // An edit ends on its own screen since the streak fix on master.
      expect(await screen.findByText('Changes saved')).toBeTruthy()
      expect(logMetricValue).not.toHaveBeenCalled()
    })

    it('writes the number when the field was changed', async () => {
      renderEdit()

      fireEvent.change(stepsInput(), { target: { value: '9000' } })
      await save()

      await waitFor(() => expect(logMetricValue).toHaveBeenCalledTimes(1))
      expect(logMetricValue).toHaveBeenCalledWith(expect.anything(), 'user-1', {
        metricId: 'metric-steps',
        date: '2026-10-20',
        value: 9000,
        sourceEntryId: 'entry-old',
      })
    })

    it('writes the number of a new entry even when it equals nothing loaded', async () => {
      renderForm({ linkedMetrics: [stepsMetric] })

      fireEvent.change(stepsInput(), { target: { value: '8200' } })
      await save()

      await waitFor(() => expect(logMetricValue).toHaveBeenCalledTimes(1))
      expect(logMetricValue.mock.calls[0][2]).toMatchObject({ metricId: 'metric-steps', value: 8200 })
    })
  })

  it('writes nothing for an empty input or an empty field', async () => {
    renderForm({ linkedMetrics: [weight, stepsMetric] })

    await save()

    expect(await screen.findByText('Reflection saved')).toBeTruthy()
    expect(logMetricValue).not.toHaveBeenCalled()
  })

  it('keeps the entry and asks for a retry when a metric write fails', async () => {
    logMetricValue.mockRejectedValueOnce(new Error('boom'))
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderForm({ linkedMetrics: [weight] })

    fireEvent.change(weightInput(), { target: { value: '81,6' } })
    await save()

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('saved')
    expect(alert.textContent).toContain('try again')
    expect(screen.queryByText('Reflection saved')).toBeNull()
    expect(weightInput().value).toBe('81,6')
    const entryInserts = insertedTables.filter((table) => table === 'journal_entries').length

    // The retry updates the entry that was saved instead of creating a second one.
    await save()

    expect(await screen.findByText('Reflection saved')).toBeTruthy()
    expect(logMetricValue).toHaveBeenCalledTimes(2)
    expect(logMetricValue.mock.calls[1][2]).toMatchObject({ sourceEntryId: 'entry-new' })
    expect(insertedTables.filter((table) => table === 'journal_entries')).toHaveLength(entryInserts)
    consoleError.mockRestore()
  })

  it('keeps the saved entry day on a retry after midnight', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    logMetricValue.mockRejectedValueOnce(new Error('boom'))
    renderForm({ linkedMetrics: [weight] })

    fireEvent.change(weightInput(), { target: { value: '81' } })
    await save()
    await screen.findByRole('alert')

    vi.setSystemTime(new Date('2026-11-02T00:10:00Z'))
    await save()

    await waitFor(() => expect(logMetricValue).toHaveBeenCalledTimes(2))
    expect(logMetricValue.mock.calls[0][2]).toMatchObject({ date: '2026-11-01' })
    expect(logMetricValue.mock.calls[1][2]).toMatchObject({ date: '2026-11-01' })
    consoleError.mockRestore()
  })
})

describe('EntryForm prefilled metric values', () => {
  const logged = { metric: metric(), value: 81.6 }

  it('writes nothing for a prefilled value that was not touched', async () => {
    renderForm({ linkedMetrics: [logged] })

    await save()

    expect(await screen.findByText('Reflection saved')).toBeTruthy()
    expect(logMetricValue).not.toHaveBeenCalled()
  })

  it('treats the same number typed with a comma as untouched', async () => {
    renderForm({ linkedMetrics: [logged] })

    fireEvent.change(weightInput(), { target: { value: '81,6' } })
    await save()

    expect(await screen.findByText('Reflection saved')).toBeTruthy()
    expect(logMetricValue).not.toHaveBeenCalled()
  })

  it('writes a prefilled value that was edited', async () => {
    renderForm({ linkedMetrics: [logged] })

    fireEvent.change(weightInput(), { target: { value: '80,9' } })
    await save()

    await waitFor(() => expect(logMetricValue).toHaveBeenCalledTimes(1))
    expect(logMetricValue.mock.calls[0][2]).toMatchObject({ metricId: 'metric-weight', value: 80.9 })
  })

  it('writes nothing for a cleared prefilled input and leaves the value of the day', async () => {
    renderForm({ linkedMetrics: [logged] })

    fireEvent.change(weightInput(), { target: { value: '' } })
    await save()

    expect(await screen.findByText('Reflection saved')).toBeTruthy()
    expect(logMetricValue).not.toHaveBeenCalled()
  })
})

describe('EntryForm draft', () => {
  const draftKey = journalDraftKey({ userId: 'user-1', templateId: 'tpl-1' })

  it('restores what was typed in the Metrics block', () => {
    window.sessionStorage.setItem(
      draftKey,
      serializeJournalDraft({ activeStep: 0, values: {}, metricInputs: { 'metric-weight': '79,5' } })
    )

    renderForm({ linkedMetrics: [weight] })

    expect(weightInput().value).toBe('79,5')
  })

  it('keeps the prefill when the draft predates the block', () => {
    window.sessionStorage.setItem(draftKey, serializeJournalDraft({ activeStep: 0, values: {} }))

    renderForm({ linkedMetrics: [{ metric: metric(), value: 81.6 }] })

    expect(weightInput().value).toBe('81.6')
  })

  it('stores the block input in the draft', async () => {
    renderForm({ linkedMetrics: [weight] })

    fireEvent.change(weightInput(), { target: { value: '78' } })

    await waitFor(() => {
      const stored = JSON.parse(window.sessionStorage.getItem(draftKey) ?? '{}')
      expect(stored.metricInputs).toEqual({ 'metric-weight': '78' })
    })
  })
})

describe('EntryForm Notion sync', () => {
  it('asks for a Notion sync once the entry is saved', async () => {
    renderForm()
    fireEvent.change(stepsInput(), { target: { value: '8200' } })
    await save()
    expect(await screen.findByText('Reflection saved')).toBeTruthy()
    expect(requestNotionSync).toHaveBeenCalledTimes(1)
  })

  it('asks for a Notion sync when an existing entry is edited and saved', async () => {
    renderForm({
      existingEntryId: 'entry-old',
      existingResponses: {
        'field-steps': { field_id: 'field-steps', value_number: 8200 },
      } as unknown as React.ComponentProps<typeof EntryForm>['existingResponses'],
      entryDate: '2026-10-20',
    })
    fireEvent.change(stepsInput(), { target: { value: '9000' } })
    await save()
    expect(await screen.findByText('Changes saved')).toBeTruthy()
    expect(requestNotionSync).toHaveBeenCalledTimes(1)
  })

  it('asks for a Notion sync when the entry is saved but a metric write fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    logMetricValue.mockRejectedValueOnce(new Error('boom'))
    renderForm({ linkedMetrics: [weight] })
    fireEvent.change(weightInput(), { target: { value: '81,6' } })
    await save()
    await screen.findByRole('alert')
    expect(requestNotionSync).toHaveBeenCalledTimes(1)
    consoleError.mockRestore()
  })
})

describe('EntryForm Google Calendar sync', () => {
  const plannerField = {
    ...numberField,
    id: 'field-plan',
    field_type: 'day_planner',
    label: 'Plan',
  } as TemplateField

  it('asks for a calendar sync when a Day planner field with blocks is saved', async () => {
    renderForm({
      fields: [plannerField],
      existingResponses: {
        'field-plan': {
          field_id: 'field-plan',
          value_json: {
            plan_date: '2026-11-01',
            blocks: [{ id: 'b1', start_time: '09:00', end_time: '10:00', title: 'Write', category: 'deep_work' }],
          },
        },
      } as unknown as React.ComponentProps<typeof EntryForm>['existingResponses'],
    })
    await save()
    expect(await screen.findByText('Reflection saved')).toBeTruthy()
    expect(requestCalendarSync).toHaveBeenCalledTimes(1)
  })

  it('does not ask without a Day planner field', async () => {
    renderForm()
    fireEvent.change(stepsInput(), { target: { value: '8200' } })
    await save()
    expect(await screen.findByText('Reflection saved')).toBeTruthy()
    expect(requestCalendarSync).not.toHaveBeenCalled()
  })
})

describe('EntryForm side effects of an edit', () => {
  type Responses = React.ComponentProps<typeof EntryForm>['existingResponses']

  function field(id: string, field_type: string, config = {}) {
    return { ...numberField, id, field_type, label: id, config } as TemplateField
  }

  function stored(values: Record<string, unknown>) {
    return Object.fromEntries(
      Object.entries(values).map(([id, value_json]) => [id, { field_id: id, value_json }])
    ) as unknown as Responses
  }

  function renderEdit(fields: TemplateField[], values: Record<string, unknown>) {
    renderForm({
      fields,
      existingEntryId: 'entry-old',
      existingResponses: stored(values),
      entryDate: '2026-10-20',
    })
  }

  const rowsOf = (writes: typeof inserted, table: string) =>
    writes.filter((write) => write.table === table).flatMap((write) => write.payload)

  const tasksField = field('field-tasks', 'tasks')
  const savedTask = { tempId: 't1', title: 'Call the bank', priority: 'medium', due_date: null }

  function addTask(title: string) {
    fireEvent.change(screen.getByPlaceholderText('Add a task...'), { target: { value: title } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  }

  it('creates no task again when the entry is only saved', async () => {
    renderEdit([tasksField], { 'field-tasks': [savedTask] })
    await save()

    expect(await screen.findByText('Changes saved')).toBeTruthy()
    expect(rowsOf(inserted, 'tasks')).toEqual([])
  })

  it('creates only the task that was added in the edit', async () => {
    renderEdit([tasksField], { 'field-tasks': [savedTask] })
    addTask('Book the dentist')
    await save()

    expect(await screen.findByText('Changes saved')).toBeTruthy()
    expect(rowsOf(inserted, 'tasks')).toEqual([
      expect.objectContaining({ title: 'Book the dentist', entry_id: 'entry-old' }),
    ])
  })

  it('creates the tasks of a new entry once, also when saving is retried', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const profile = singleResults.profiles
    // The profile is read after the tasks are stored: without it the save fails.
    Object.defineProperty(singleResults, 'profiles', {
      configurable: true,
      get: () => {
        throw new Error('offline')
      },
    })
    try {
      renderForm({ fields: [tasksField] })
      addTask('Call the bank')
      await save()
      await screen.findByRole('alert')
    } finally {
      Object.defineProperty(singleResults, 'profiles', {
        configurable: true,
        enumerable: true,
        writable: true,
        value: profile,
      })
      consoleError.mockRestore()
    }
    await save()

    expect(await screen.findByText('Reflection saved')).toBeTruthy()
    expect(rowsOf(inserted, 'tasks')).toHaveLength(1)
  })

  const habitsField = field('field-habits', 'habit_tracker', { showAll: true })
  const habit = (id: string, name: string) => ({ id, name, emoji: '💧', is_archived: false })

  it('leaves the habit logs alone when the selection did not change', async () => {
    renderEdit([habitsField], { 'field-habits': ['h1'] })
    await save()

    expect(await screen.findByText('Changes saved')).toBeTruthy()
    expect(rowsOf(upserted, 'habit_logs')).toEqual([])
    expect(rowsOf(updated, 'habit_logs')).toEqual([])
  })

  it('logs a habit checked in an edit for the day of the entry', async () => {
    listResults.habits = [habit('h1', 'Water'), habit('h2', 'Walk')]
    renderEdit([habitsField], { 'field-habits': ['h1'] })
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Mark Walk complete' }))
    await save()

    expect(await screen.findByText('Changes saved')).toBeTruthy()
    expect(rowsOf(upserted, 'habit_logs')).toEqual([
      expect.objectContaining({ habit_id: 'h1', log_date: '2026-10-20' }),
      expect.objectContaining({ habit_id: 'h2', log_date: '2026-10-20' }),
    ])
  })

  it('unchecks the last habit of an entry', async () => {
    listResults.habits = [habit('h1', 'Water')]
    listResults.habit_logs = [{ habit_id: 'h1' }]
    renderEdit([habitsField], { 'field-habits': ['h1'] })
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Mark Water incomplete' }))
    await save()

    expect(await screen.findByText('Changes saved')).toBeTruthy()
    expect(rowsOf(updated, 'habit_logs')).toEqual([{ completed: false }])
    expect(rowsOf(upserted, 'habit_logs')).toEqual([])
  })

  it('logs the habits of a new entry under the user day, not the browser one', async () => {
    vi.setSystemTime(new Date('2026-11-01T12:30:00Z'))
    renderForm({
      fields: [habitsField],
      existingResponses: stored({ 'field-habits': ['h1'] }),
      timezone: 'Pacific/Kiritimati',
    })
    await save()

    expect(await screen.findByText('Reflection saved')).toBeTruthy()
    expect(rowsOf(upserted, 'habit_logs')).toEqual([
      expect.objectContaining({ habit_id: 'h1', log_date: '2026-11-02' }),
    ])
  })

  it('logs two habit fields together, so neither unchecks the other', async () => {
    renderForm({
      fields: [habitsField, field('field-habits-2', 'habit_tracker', { showAll: true })],
      existingResponses: stored({ 'field-habits': ['h1'], 'field-habits-2': ['h2'] }),
    })
    fireEvent.click(screen.getByRole('button', { name: /continue|next/i }))
    await save()

    expect(await screen.findByText('Reflection saved')).toBeTruthy()
    const writes = upserted.filter((write) => write.table === 'habit_logs')
    expect(writes).toHaveLength(1)
    expect(writes[0].payload).toEqual([
      expect.objectContaining({ habit_id: 'h1' }),
      expect.objectContaining({ habit_id: 'h2' }),
    ])
  })

  const plannerField = field('field-plan', 'day_planner')
  const plan = {
    plan_date: '2026-10-21',
    blocks: [
      { id: 'b1', start_time: '09:00', end_time: '10:00', title: 'Write', category: 'deep_work' },
    ],
  }

  it('keeps the day plan as it is when the entry holds the same plan', async () => {
    renderEdit([plannerField], { 'field-plan': plan })
    await save()

    expect(await screen.findByText('Changes saved')).toBeTruthy()
    expect(rowsOf(upserted, 'day_plans')).toEqual([])
    expect(requestCalendarSync).not.toHaveBeenCalled()
  })

  it('stores the day plan when a block was added in the edit', async () => {
    renderEdit([plannerField], { 'field-plan': plan })
    fireEvent.change(screen.getByPlaceholderText('What will you do?'), {
      target: { value: 'Review' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await save()

    expect(await screen.findByText('Changes saved')).toBeTruthy()
    expect(rowsOf(upserted, 'day_plans')).toEqual([
      expect.objectContaining({ plan_date: '2026-10-21', entry_id: 'entry-old' }),
    ])
  })
})

describe('EntryForm step layout', () => {
  const firstField = {
    ...numberField,
    id: 'field-win',
    field_type: 'textarea',
    label: 'What was your biggest win today?',
    is_required: true,
    description: null,
    sort_order: 0,
  } as TemplateField
  const secondField = {
    ...numberField,
    id: 'field-learn',
    field_type: 'textarea',
    label: 'What did you learn?',
    is_required: false,
    description: 'Optional, but it helps later.',
    sort_order: 1,
  } as TemplateField

  function activePanel() {
    return document.querySelector('section[data-active="true"]') as HTMLElement
  }

  function renderSteps() {
    return renderForm({ fields: [firstField, secondField], linkedMetrics: [] })
  }

  it('shows the ritual, XP, date and step count in the header', () => {
    renderSteps()
    expect(screen.getByText('Morning')).toBeTruthy()
    expect(screen.getByText('Reflection · +10 XP · Sunday, November 1')).toBeTruthy()
    expect(screen.getByText('Step 1 of 2')).toBeTruthy()
    expect(screen.getByTestId('step-flow-icon').textContent).toBe('☀️')
  })

  it('uses the question as the heading of the step', () => {
    renderSteps()
    expect(within(activePanel()).getByRole('heading', { level: 1 }).textContent).toBe(
      'What was your biggest win today?'
    )
  })

  it('says Required. under a required answer without a description', () => {
    renderSteps()
    expect(within(activePanel()).getByText('Required.')).toBeTruthy()
  })

  it('offers Journal on the first step, then Back and Save Reflection on the last', () => {
    renderSteps()
    expect(screen.getByRole('button', { name: 'Journal' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Next' }).getAttribute('type')).toBe('button')

    fireEvent.change(within(activePanel()).getByRole('textbox'), { target: { value: 'Shipped it' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))

    expect(screen.getByText('Step 2 of 2')).toBeTruthy()
    expect(within(activePanel()).getByText('Optional, but it helps later.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Save Reflection' }).getAttribute('type')).toBe('submit')
  })

  it('does not reuse the Next button as the Save button', () => {
    // The bug: Next and Save were one <button> whose type flipped from
    // "button" to "submit". Tapping Next on the second-to-last step
    // re-rendered it as a submit button before the browser ran the click's
    // default action, so that same tap saved the entry instead of showing
    // the last step (reproduced in Chrome; jsdom does not run the default
    // action late enough to show it). Two separate elements cannot do that.
    renderSteps()
    fireEvent.change(within(activePanel()).getByRole('textbox'), { target: { value: 'Shipped it' } })
    const next = screen.getByRole('button', { name: 'Next' })
    fireEvent.click(next)

    const save = screen.getByRole('button', { name: 'Save Reflection' })
    expect(save).not.toBe(next)
    expect(next.isConnected).toBe(false)
    expect(insertedTables).not.toContain('journal_entries')
    expect(screen.queryByText('Reflection saved')).toBeNull()
  })

  it('asks before closing with unsaved changes', () => {
    renderSteps()
    fireEvent.change(within(activePanel()).getByRole('textbox'), { target: { value: 'Draft' } })
    fireEvent.click(screen.getByRole('button', { name: 'Close reflection' }))
    expect(screen.getByText('Keep this reflection?')).toBeTruthy()
  })

  it('leaves straight away from Journal when nothing was typed', () => {
    renderSteps()
    fireEvent.click(screen.getByRole('button', { name: 'Journal' }))
    expect(routerPush).toHaveBeenCalledWith('/journal')
  })

  it('leaves for the page it was opened from when there is one', () => {
    renderForm({
      fields: [firstField, secondField],
      linkedMetrics: [],
      returnTo: { href: '/plan', label: 'Back to plan' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Close reflection' }))
    expect(routerPush).toHaveBeenCalledWith('/plan')
  })

  it('goes to the journal after discarding a draft', () => {
    renderSteps()
    fireEvent.change(within(activePanel()).getByRole('textbox'), { target: { value: 'Draft' } })
    fireEvent.click(screen.getByRole('button', { name: 'Close reflection' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }))
    expect(routerPush).toHaveBeenCalledWith('/journal')
  })

  it('goes back to the first step, clears the field error and scrolls to the top', () => {
    renderSteps()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(scrollTo).not.toHaveBeenCalled()

    fireEvent.change(within(activePanel()).getByRole('textbox'), { target: { value: 'Shipped it' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Step 2 of 2')).toBeTruthy()
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'smooth' })

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('Step 1 of 2')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Journal' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(scrollTo).toHaveBeenCalledTimes(2)
  })

  it('announces the step as a status message', () => {
    renderSteps()
    expect(screen.getByRole('status').textContent).toBe('Step 1 of 2')
  })

  it('shows the XP in the header of a new entry but not of an edit', () => {
    renderSteps()
    expect(screen.getByText('Reflection · +10 XP · Sunday, November 1')).toBeTruthy()
    cleanup()

    renderForm({
      fields: [firstField, secondField],
      linkedMetrics: [],
      existingEntryId: 'entry-old',
      existingResponses: {},
      entryDate: '2026-10-20',
    })
    expect(screen.getByText('Reflection · Tuesday, October 20')).toBeTruthy()
  })

  it('ends on the completion page with the template, the XP and the ways on', async () => {
    renderForm({ linkedMetrics: [] })
    await save()

    expect(await screen.findByText('Morning complete')).toBeTruthy()
    expect(screen.getByText('Reflection saved')).toBeTruthy()
    // CountUp: the visible number is still counting; the screen-reader copy is final.
    expect(screen.getAllByText('+10 XP').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Back to Journal' })).toBeTruthy()
  })

  it('says the description and Required. under a required answer with a description', () => {
    renderForm({
      fields: [{ ...firstField, description: 'One line is enough.' }, secondField],
      linkedMetrics: [],
    })
    expect(within(activePanel()).getByText('One line is enough. Required.')).toBeTruthy()
  })

  it('puts a leading heading field above the question', () => {
    const heading = {
      ...numberField,
      id: 'field-heading',
      field_type: 'heading',
      label: 'Looking back',
      is_required: false,
      description: null,
      sort_order: -1,
    } as TemplateField
    renderForm({ fields: [heading, firstField, secondField], linkedMetrics: [] })

    const panel = activePanel()
    const sectionHeading = within(panel).getByText('Looking back')
    const question = within(panel).getByRole('heading', { level: 1 })
    expect(sectionHeading.compareDocumentPosition(question) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('adds no space below a step that shows nothing under it', () => {
    renderSteps()
    expect(screen.getByTestId('journal-step-extras').className).not.toContain('mt-6')
  })

  it('adds no space on a non-final step even when the form has metrics', () => {
    // Metrics exist, but the Metrics block only belongs to the final step.
    renderForm({ fields: [firstField, secondField], linkedMetrics: [weight] })
    expect(screen.getByText('Step 1 of 2')).toBeTruthy()
    expect(screen.getByTestId('journal-step-extras').className).not.toContain('mt-6')
  })

  it('keeps the space on the final step when the Metrics block shows under it', () => {
    // One field, so the only step is the final one, and the weight metric is
    // not fed by a field, so the Metrics block shows.
    renderForm({ linkedMetrics: [weight] })
    expect(screen.getByTestId('journal-step-extras').className).toContain('mt-6')
  })
})

describe('EntryForm prompts', () => {
  const answerField = {
    ...numberField,
    id: 'field-answer',
    field_type: 'textarea',
    label: 'Your answer',
    is_required: true,
  } as TemplateField
  const question = { text: 'What went right today?', topic: 'Mindfulness & gratitude' }
  const box = () => screen.getByRole('textbox', { name: 'Your answer' }) as HTMLTextAreaElement
  const savedEntry = () =>
    inserted.find(({ table }) => table === 'journal_entries')?.payload as Record<string, unknown>

  beforeEach(() => {
    inserted.length = 0
    window.sessionStorage.clear()
  })

  it('asks the library question instead of the label and saves it with the entry', async () => {
    renderForm({ fields: [answerField], question })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(question.text)
    expect(screen.getByText(question.topic)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Need a prompt?' })).toBeNull()

    fireEvent.change(box(), { target: { value: 'The coffee.' } })
    await save()
    expect(savedEntry()).toMatchObject({ template_id: 'tpl-1', prompt_text: question.text })
  })

  it('leaves the column out for an entry without a question', async () => {
    renderForm({ fields: [answerField] })
    fireEvent.change(box(), { target: { value: 'Hello' } })
    await save()
    expect(savedEntry()).not.toHaveProperty('prompt_text')
  })

  it('keeps a draft per question', () => {
    const first = renderForm({ fields: [answerField], question })
    fireEvent.change(box(), { target: { value: 'Half an answer' } })
    first.unmount()

    const second = renderForm({ fields: [answerField], question: { ...question, text: 'Another one?' } })
    expect(box().value).toBe('')
    second.unmount()

    renderForm({ fields: [answerField], question })
    expect(box().value).toBe('Half an answer')
  })

  it('adds a picked prompt under what is written, where people write freely', async () => {
    renderForm({ fields: [answerField], template: { ...template, entry_type: 'free_write' } })
    fireEvent.change(box(), { target: { value: 'A long day.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Need a prompt?' }))
    fireEvent.click(await screen.findByRole('button', { name: /^Mindfulness/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'What small thing went right today?' }))

    expect(box().value).toBe('A long day.\n\nWhat small thing went right today?\n\n')
    await waitFor(() => expect(document.activeElement).toBe(box()))
  })

  it('offers no prompts in a journal with questions of its own', () => {
    renderForm({ fields: [answerField] })
    expect(screen.queryByRole('button', { name: 'Need a prompt?' })).toBeNull()
  })
})

describe('EntryForm evening recap', () => {
  const focusField = {
    ...numberField,
    id: 'field-focus',
    field_type: 'textarea',
    label: 'Tomorrow I will focus on',
    config: { tomorrowFocus: true },
  } as TemplateField
  const recap = { title: 'You finished your main focus.', text: null, facts: [], tomorrow: null }
  const review = { fields: [focusField], eveningRecap: { carriesOver: true } }

  beforeEach(() => {
    fetchEveningRecap.mockReset().mockResolvedValue(recap)
  })

  it('ends a new evening review on the recap of its day', async () => {
    renderForm(review)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Call Sam' } })
    await save()
    expect(await screen.findByText(recap.title)).toBeTruthy()
    expect(screen.queryByText('Reflection saved')).toBeNull()
    expect(fetchEveningRecap).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'user-1', {
      today: '2026-11-01',
      timezone: 'UTC',
      carriesOver: true,
      streak: 1,
      tomorrow: 'Call Sam',
    })
  })

  it('falls back to the plain completion page when the day could not be read', async () => {
    fetchEveningRecap.mockResolvedValue(null)
    renderForm(review)
    await save()
    expect(await screen.findByText('Reflection saved')).toBeTruthy()
  })

  it('reads no recap for an edit, a first entry or another journal', async () => {
    for (const props of [
      { ...review, existingEntryId: 'entry-1' },
      { ...review, firstEntry: true },
      { fields: [focusField] },
    ]) {
      const { unmount } = renderForm(props)
      await save()
      await waitFor(() => expect(screen.queryByRole('button', { name: /save reflection/i })).toBeNull())
      unmount()
    }
    expect(fetchEveningRecap).not.toHaveBeenCalled()
  })
})
