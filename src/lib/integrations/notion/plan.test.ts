// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { hashInsight, planNotionSync } from './plan'
import type { NotionInsight, NotionMapping } from './types'

const mapping: NotionMapping = { type: 'k', date: null, tags: null, link: null }

function insight(overrides: Partial<NotionInsight> = {}): NotionInsight {
  return {
    entryId: 'e1',
    fieldId: 'f1',
    type: 'win',
    title: 'A win',
    body: 'A win',
    date: '2026-12-10',
    tags: [],
    link: 'https://x/journal/e1',
    ...overrides,
  }
}

describe('planNotionSync', () => {
  it('creates a page for an answer without a sync row', () => {
    const ops = planNotionSync([insight()], [], mapping)
    expect(ops).toEqual([{ kind: 'create', insight: insight(), hash: hashInsight(insight(), mapping) }])
  })

  it('does nothing when the hash is unchanged', () => {
    const row = { entryId: 'e1', fieldId: 'f1', notionPageId: 'p1', contentHash: hashInsight(insight(), mapping) }
    expect(planNotionSync([insight()], [row], mapping)).toEqual([])
  })

  it('updates when the answer or the mapping changed', () => {
    const row = { entryId: 'e1', fieldId: 'f1', notionPageId: 'p1', contentHash: hashInsight(insight(), mapping) }
    expect(planNotionSync([insight({ body: 'Changed' })], [row], mapping)[0]).toMatchObject({ kind: 'update', pageId: 'p1' })
    expect(planNotionSync([insight()], [row], { ...mapping, date: 'd' })[0]).toMatchObject({ kind: 'update', pageId: 'p1' })
  })

  it('trashes a page whose answer lost its label or entry', () => {
    const row = { entryId: 'e9', fieldId: 'f9', notionPageId: 'p9', contentHash: 'x' }
    expect(planNotionSync([], [row], mapping)).toEqual([{ kind: 'trash', entryId: 'e9', fieldId: 'f9', pageId: 'p9' }])
  })

  it('orders creates and updates oldest first, trashes last', () => {
    const row = { entryId: 'gone', fieldId: 'f', notionPageId: 'p', contentHash: 'x' }
    const ops = planNotionSync(
      [insight({ entryId: 'new', date: '2026-12-10' }), insight({ entryId: 'old', date: '2026-01-01' })],
      [row],
      mapping
    )
    expect(ops.map((op) => (op.kind === 'trash' ? 'trash' : op.insight.entryId))).toEqual(['old', 'new', 'trash'])
  })
})
