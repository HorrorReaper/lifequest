import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import type { ResponseInsightRow } from '@/lib/journal-insights'
import { INSIGHTS_PAGE_SIZE, insightTitle, loadNotionInsights, toNotionInsights } from './insights'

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

/** A query builder that answers each `.range()` read with the next page. */
function pagedClient(pages: { data?: ResponseInsightRow[]; error?: { message: string } }[]) {
  const calls: { order: unknown[]; range: [number, number] }[] = []
  const client = {
    from: () => {
      const call = { order: [] as unknown[], range: [0, 0] as [number, number] }
      const builder = {
        select: () => builder,
        eq: () => builder,
        in: () => builder,
        order: (...args: unknown[]) => {
          call.order.push(args)
          return builder
        },
        range: (from: number, to: number) => {
          call.range = [from, to]
          calls.push(call)
          const page = pages.shift() ?? { data: [] }
          return Promise.resolve({ data: page.data ?? null, error: page.error ?? null })
        },
      }
      return builder
    },
  }
  return { client: client as unknown as SupabaseClient, calls }
}

describe('loadNotionInsights', () => {
  const full = Array.from({ length: INSIGHTS_PAGE_SIZE }, (_, n) => row({ id: `r${n}`, entry_id: `e${n}` }))

  it('reads page after page, ordered by id, until a short page', async () => {
    const { client, calls } = pagedClient([{ data: full }, { data: [row({ id: 'last', entry_id: 'eLast' })] }])
    const insights = await loadNotionInsights(client, 'u1', 'https://uselifequest.com')
    expect(insights).toHaveLength(INSIGHTS_PAGE_SIZE + 1)
    expect(calls.map((call) => call.range)).toEqual([
      [0, INSIGHTS_PAGE_SIZE - 1],
      [INSIGHTS_PAGE_SIZE, 2 * INSIGHTS_PAGE_SIZE - 1],
    ])
    expect(calls[0].order).toEqual([['id', { ascending: true }]])
  })

  it('throws when any page fails, instead of returning what it has', async () => {
    const { client } = pagedClient([{ data: full }, { error: { message: 'timeout' } }])
    await expect(loadNotionInsights(client, 'u1', 'https://uselifequest.com')).rejects.toThrow(
      'Could not read your journal answers: timeout'
    )
  })

  it('throws on a failed first read', async () => {
    const { client } = pagedClient([{ error: { message: 'permission denied' } }])
    await expect(loadNotionInsights(client, 'u1', 'https://uselifequest.com')).rejects.toThrow(
      'Could not read your journal answers: permission denied'
    )
  })
})
