import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EntryForm } from '@/components/journal/entry-form'
import type { FieldValue, JournalTemplate, TemplateField } from '@/lib/types'

// A fake client that accepts every call and records what is inserted, so the
// tests can read the journal_responses rows the submit writes.
const inserts: Array<{ table: string; payload: unknown }> = []

vi.mock('next/font/google', () => ({ Fraunces: () => ({ variable: 'display' }) }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => fakeClient() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}))
vi.mock('@/lib/integrations/notion/request-sync', () => ({ requestNotionSync: vi.fn() }))
vi.mock('@/lib/integrations/google-calendar/request-sync', () => ({ requestCalendarSync: vi.fn() }))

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
      for (const method of ['select', 'update', 'delete', 'upsert', 'eq', 'in']) {
        builder[method] = () => builder
      }
      builder.insert = (payload: unknown) => {
        inserts.push({ table, payload })
        return builder
      }
      builder.single = async () => ({ data: singleResults[table] ?? null, error: null })
      builder.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(resolve)
      return builder
    },
  }
}

const template = {
  id: 'tpl-1',
  user_id: 'user-1',
  name: 'Evening',
  description: null,
  entry_type: 'evening',
  icon: '🌙',
  is_default: false,
  is_system: false,
  xp_reward: 10,
  sort_order: 0,
  is_active: true,
  created_at: '2026-10-01T08:00:00Z',
  updated_at: '2026-10-01T08:00:00Z',
} as JournalTemplate

function textField(config: Record<string, unknown>): TemplateField {
  return {
    id: 'field-win',
    template_id: 'tpl-1',
    field_type: 'textarea',
    label: 'What went well today?',
    description: null,
    placeholder: null,
    is_required: false,
    sort_order: 0,
    config,
    created_at: '2026-10-01T08:00:00Z',
  } as TemplateField
}

const withWinDefault = textField({ defaultInsightType: 'win' })

function renderForm(props: Partial<React.ComponentProps<typeof EntryForm>> = {}) {
  return render(
    <EntryForm
      userId="user-1"
      template={template}
      fields={[withWinDefault]}
      timezone="UTC"
      today="2026-11-01"
      {...props}
    />
  )
}

function type(text: string) {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } })
}

async function save() {
  await act(async () => {
    fireEvent.click(screen.getAllByRole('button', { name: /save reflection/i })[0])
  })
}

async function savedResponse() {
  await waitFor(() => expect(inserts.some((insert) => insert.table === 'journal_responses')).toBe(true))
  const rows = inserts.find((insert) => insert.table === 'journal_responses')!.payload as Array<Record<string, unknown>>
  return rows.find((row) => row.field_id === 'field-win')!
}

beforeEach(() => {
  inserts.length = 0
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-01T22:30:00Z') })
})

afterEach(() => {
  vi.useRealTimers()
  cleanup()
  window.sessionStorage.clear()
})

describe('EntryForm insight defaults', () => {
  it('shows the default in the marker chip as soon as there is text, and saves it', async () => {
    renderForm()
    expect(screen.queryByRole('button', { name: 'Win' })).toBeNull()

    type('Shipped the release')
    expect(screen.getByRole('button', { name: 'Win' })).toBeTruthy()

    await save()
    expect(await savedResponse()).toMatchObject({
      value_text: 'Shipped the release',
      insight_type: 'win',
      topic_tags: [],
      insight_is_favorite: false,
    })
    expect((await savedResponse()).insight_marked_at).toEqual(expect.any(String))
  })

  it('shows the unmarked chip for a field without a default', () => {
    renderForm({ fields: [textField({})] })
    type('Shipped the release')
    expect(screen.getByRole('button', { name: 'Mark answer' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Win' })).toBeNull()
  })

  it('stores no insight after the mark was removed', async () => {
    renderForm()
    type('Shipped the release')
    fireEvent.click(screen.getByRole('button', { name: 'Win' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove mark' }))
    expect(screen.getByRole('button', { name: 'Mark answer' })).toBeTruthy()

    await save()
    expect(await savedResponse()).toMatchObject({ insight_type: null, insight_marked_at: null })
  })

  it('stores no insight for an empty answer, even with a default', async () => {
    renderForm()
    await save()
    expect(await savedResponse()).toMatchObject({
      insight_type: null,
      topic_tags: [],
      insight_marked_at: null,
      insight_is_favorite: false,
    })
  })

  it('shows the default again after the answer was cleared and retyped', async () => {
    renderForm()
    type('First try')
    fireEvent.click(screen.getByRole('button', { name: 'Win' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove mark' }))
    expect(screen.getByRole('button', { name: 'Mark answer' })).toBeTruthy()

    type('')
    type('Second try')
    expect(screen.getByRole('button', { name: 'Win' })).toBeTruthy()
  })

  describe('an edited entry', () => {
    function stored(insightType: FieldValue['insight_type']) {
      return {
        'field-win': {
          field_id: 'field-win',
          value_text: 'Old answer',
          value_number: null,
          value_boolean: null,
          value_json: null,
          insight_type: insightType,
          topic_tags: [],
          insight_marked_at: insightType ? '2026-10-20T20:00:00Z' : null,
          insight_is_favorite: false,
        },
      } as Record<string, FieldValue>
    }

    it('does not apply the default to an unmarked stored answer', async () => {
      renderForm({ existingEntryId: 'entry-old', existingResponses: stored(null), entryDate: '2026-10-20' })
      expect(screen.getByRole('button', { name: 'Mark answer' })).toBeTruthy()

      await save()
      expect(await savedResponse()).toMatchObject({ value_text: 'Old answer', insight_type: null })
    })

    it('keeps a stored type that differs from the default', async () => {
      renderForm({ existingEntryId: 'entry-old', existingResponses: stored('idea'), entryDate: '2026-10-20' })
      expect(screen.getByRole('button', { name: 'Idea' })).toBeTruthy()

      await save()
      expect(await savedResponse()).toMatchObject({
        insight_type: 'idea',
        insight_marked_at: '2026-10-20T20:00:00Z',
      })
    })
  })
})
