import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { DIARY_TEMPLATE_ID } from '@/lib/diary'
import {
  answerContent,
  entryEditReturn,
  fetchNeighbourEntries,
  readingItems,
} from '@/lib/journal-entry'
import type { FieldType, FieldValue, JournalTemplate, TemplateField } from '@/lib/types'

const template = { id: 't', name: 'Evening Review', icon: '🌙' } as JournalTemplate

function field(id: string, field_type: FieldType, label = id, config: Record<string, unknown> = {}) {
  return { id, field_type, label, config } as TemplateField
}
const value = (field_id: string, rest: Partial<FieldValue>): FieldValue => ({ field_id, ...rest })
const content = (type: FieldType, rest: Partial<FieldValue>, config = {}, habits = {}) =>
  answerContent(field('f', type, 'f', config), value('f', rest), habits)

describe('answerContent', () => {
  it('reads every kind of answer', () => {
    expect(content('textarea', { value_text: ' Shipped it \n' })).toEqual({ kind: 'text', text: 'Shipped it' })
    expect(content('markdown', { value_text: '**Hi**' })).toEqual({ kind: 'markdown', text: '**Hi**' })
    expect(content('select', { value_text: 'Work' })).toEqual({ kind: 'text', text: 'Work' })
    expect(content('mood', { value_text: 'calm' }, { options: [{ value: 'calm', emoji: '😌' }] })).toEqual({
      kind: 'text',
      text: '😌 Calm',
    })
    expect(content('number', { value_number: 72.5 })).toEqual({ kind: 'scale', value: 72.5, max: null })
    expect(content('slider', { value_number: 0 }, { min: 0, max: 5 })).toEqual({ kind: 'scale', value: 0, max: 5 })
    expect(content('rating', { value_number: 4 })).toEqual({ kind: 'rating', value: 4, max: 5 })
    expect(content('checkbox', { value_boolean: false })).toEqual({ kind: 'text', text: 'No' })
    expect(content('checklist', { value_json: [{ label: 'Water', checked: true }, { label: 'Walk', checked: false }] })).toEqual({
      kind: 'list',
      lines: [{ text: 'Water', checked: true }, { text: 'Walk', checked: false }],
    })
    expect(content('tasks', { value_json: [{ title: 'Call Ana', due_date: '2027-01-04' }, { title: ' ' }] })).toEqual({
      kind: 'list',
      lines: [{ text: 'Call Ana', detail: 'Jan 4' }],
    })
    expect(content('habit_tracker', { value_json: ['h1', 'gone'] }, {}, { h1: '📖 Read' })).toEqual({
      kind: 'list',
      lines: [{ text: '📖 Read' }],
    })
    expect(
      content('day_planner', {
        value_json: {
          plan_date: '2027-01-03',
          blocks: [
            { title: 'Lunch', start_time: '12:00', end_time: '13:00' },
            { title: 'Write', start_time: '09:00', end_time: '10:30' },
          ],
        },
      })
    ).toEqual({
      kind: 'list',
      lines: [{ text: 'Write', detail: '09:00–10:30' }, { text: 'Lunch', detail: '12:00–13:00' }],
    })
    expect(content('learning', { value_json: { title: 'Plan first', note: 'It helps.', tags: [], action_text: null } })).toEqual({
      kind: 'text',
      text: 'Plan first\n\nIt helps.',
    })
  })

  it('has nothing to show for a question left unanswered', () => {
    expect(answerContent(field('f', 'text'), undefined)).toBeNull()
    expect(content('text', { value_text: '  ' })).toBeNull()
    expect(content('markdown', { value_text: '' })).toBeNull()
    expect(content('mood', { value_text: null })).toBeNull()
    expect(content('slider', { value_number: null })).toBeNull()
    expect(content('rating', {})).toBeNull()
    expect(content('checkbox', { value_boolean: null })).toBeNull()
    for (const type of ['checklist', 'tasks', 'habit_tracker', 'day_planner', 'learning'] as const) {
      expect(content(type, { value_json: null })).toBeNull()
    }
    expect(content('prompt', { value_text: 'x' })).toBeNull()
  })
})

describe('readingItems', () => {
  const fields = [
    field('h0', 'heading', '🌙 Evening Review'),
    field('win', 'textarea', 'Biggest win?'),
    field('challenge', 'textarea', 'What challenge?'),
    field('line', 'divider', ''),
    field('h1', 'heading', 'Tomorrow'),
    field('focus', 'text', 'I will focus on...'),
    field('h2', 'heading', 'Body'),
    field('weight', 'number', 'Weight'),
  ]
  const labels = (values: Record<string, FieldValue>, options = {}) =>
    readingItems({ fields, values, template }, options).map((item) =>
      item.kind === 'heading' ? `# ${item.label}` : item.question
    )

  it('keeps the answered questions in order, with the headings that lead to one', () => {
    expect(
      labels({
        win: value('win', { value_text: 'Shipped it' }),
        challenge: value('challenge', { value_text: '' }),
        focus: value('focus', { value_text: 'Rest' }),
      })
    ).toEqual(['Biggest win?', '# Tomorrow', 'I will focus on...'])
    expect(labels({})).toEqual([])
  })

  it('puts the question the entry was written for over the first written answer only', () => {
    const values = {
      win: value('win', { value_text: 'Shipped it' }),
      focus: value('focus', { value_text: 'Rest' }),
    }
    expect(labels(values, { question: 'What gave you energy?' })).toEqual([
      'What gave you energy?',
      '# Tomorrow',
      'I will focus on...',
    ])
  })
})

describe('fetchNeighbourEntries', () => {
  it('looks for the entry before and after, by day and then by time', async () => {
    const calls: { or: string; ascending: boolean }[] = []
    const from = vi.fn(() => {
      const call = { or: '', ascending: false }
      calls.push(call)
      const query = {
        select: () => query,
        eq: () => query,
        or: (filter: string) => ((call.or = filter), query),
        order: (_: string, { ascending }: { ascending: boolean }) => ((call.ascending = ascending), query),
        limit: () => query,
        maybeSingle: async () => ({
          data: call.ascending
            ? null
            : { id: 'e0', entry_date: '2027-01-01', prompt_text: null, journal_templates: { name: 'Free Write' } },
          error: null,
        }),
      }
      return query
    })

    const found = await fetchNeighbourEntries({ from } as unknown as SupabaseClient, 'u', {
      entry_date: '2027-01-02',
      created_at: '2027-01-02T19:00:00+00:00',
    })
    expect(found).toEqual({
      previous: { id: 'e0', entryDate: '2027-01-01', name: 'Free Write' },
      next: null,
    })
    expect(calls).toEqual([
      {
        or: 'entry_date.lt.2027-01-02,and(entry_date.eq.2027-01-02,created_at.lt."2027-01-02T19:00:00+00:00")',
        ascending: false,
      },
      {
        or: 'entry_date.gt.2027-01-02,and(entry_date.eq.2027-01-02,created_at.gt."2027-01-02T19:00:00+00:00")',
        ascending: true,
      },
    ])
  })
})

describe('entryEditReturn', () => {
  it('leads from the form back to the entry, and from a diary day to the diary', () => {
    expect(entryEditReturn({ id: 'e1', template_id: 't' })).toEqual({ href: '/journal/e1', label: 'Read entry' })
    expect(entryEditReturn({ id: 'e1', template_id: DIARY_TEMPLATE_ID }).href).toBe('/journal/diary')
  })
})
