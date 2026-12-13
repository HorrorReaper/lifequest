import { createHash } from 'node:crypto'
import type { NotionInsight, NotionMapping, SyncedRow } from './types'

export type SyncOperation =
  | { kind: 'create'; insight: NotionInsight; hash: string }
  | { kind: 'update'; insight: NotionInsight; hash: string; pageId: string }
  | { kind: 'trash'; entryId: string; fieldId: string; pageId: string }

/** Everything that ends up in Notion: a change to any of it updates the page. */
export function hashInsight(insight: NotionInsight, mapping: NotionMapping): string {
  const content = [
    insight.title,
    insight.body,
    insight.type,
    insight.date,
    insight.tags,
    insight.link,
    mapping.type,
    mapping.date,
    mapping.tags,
    mapping.link,
  ]
  return createHash('sha256').update(JSON.stringify(content)).digest('hex')
}

const keyOf = (entryId: string, fieldId: string) => `${entryId}:${fieldId}`

/**
 * What it takes to make Notion match LifeQuest: create, update (oldest
 * first) and trash (last). Pure; `runNotionSync` applies it.
 */
export function planNotionSync(insights: NotionInsight[], rows: SyncedRow[], mapping: NotionMapping): SyncOperation[] {
  const synced = new Map(rows.map((row) => [keyOf(row.entryId, row.fieldId), row]))
  const current = new Set<string>()
  const writes: Extract<SyncOperation, { insight: NotionInsight }>[] = []

  for (const insight of insights) {
    const key = keyOf(insight.entryId, insight.fieldId)
    current.add(key)
    const hash = hashInsight(insight, mapping)
    const row = synced.get(key)
    if (!row) writes.push({ kind: 'create', insight, hash })
    else if (row.contentHash !== hash) writes.push({ kind: 'update', insight, hash, pageId: row.notionPageId })
  }

  writes.sort(
    (a, b) =>
      a.insight.date.localeCompare(b.insight.date) ||
      keyOf(a.insight.entryId, a.insight.fieldId).localeCompare(keyOf(b.insight.entryId, b.insight.fieldId))
  )

  const trashes: SyncOperation[] = rows
    .filter((row) => !current.has(keyOf(row.entryId, row.fieldId)))
    .map((row) => ({ kind: 'trash', entryId: row.entryId, fieldId: row.fieldId, pageId: row.notionPageId }))

  return [...writes, ...trashes]
}
