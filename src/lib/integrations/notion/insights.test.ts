import { describe, expect, it } from 'vitest'
import type { ResponseInsightRow } from '@/lib/journal-insights'
import { insightTitle, toNotionInsights } from './insights'

function row(overrides: Partial<ResponseInsightRow> = {}): ResponseInsightRow {
  return {
    id: 'r1',
    entry_id: 'e1',
    field_id: 'f1',
    value_text: 'Shipped the login redesign\nIt took two evenings.',
    value_json: null,
    insight_type: 'win',
    topic_tags: ['work'],
    insight_marked_at: '2026-12-10T20:00:00Z',
    insight_is_favorite: false,
    created_at: '2026-12-10T20:00:00Z',
    template_fields: { label: 'What went well?' },
    journal_entries: { entry_date: '2026-12-10', journal_templates: null },
    ...overrides,
  }
}

describe('insightTitle', () => {
  it('uses the answer’s own title first', () => {
    expect(insightTitle('Spaced repetition', 'Long note', 'learning')).toBe('Spaced repetition')
  })

  it('falls back to the first non-empty line', () => {
    expect(insightTitle(null, '\n  First line  \nSecond', 'idea')).toBe('First line')
  })

  it('cuts at 100 characters with an ellipsis', () => {
    const title = insightTitle(null, 'x'.repeat(150), 'win')
    expect(title).toHaveLength(100)
    expect(title.endsWith('…')).toBe(true)
  })

  it('names an empty one by its type', () => {
    expect(insightTitle(null, '   ', 'learning')).toBe('Untitled learning')
  })
})

describe('toNotionInsights', () => {
  it('keeps wins, ideas and learnings with the entry date, tags and link', () => {
    const insights = toNotionInsights(
      [row(), row({ id: 'r2', field_id: 'f2', insight_type: 'problem' })],
      'https://uselifequest.com/'
    )
    expect(insights).toEqual([
      {
        entryId: 'e1',
        fieldId: 'f1',
        type: 'win',
        title: 'Shipped the login redesign',
        body: 'Shipped the login redesign\nIt took two evenings.',
        date: '2026-12-10',
        tags: ['work'],
        link: 'https://uselifequest.com/journal/e1',
      },
    ])
  })
})
