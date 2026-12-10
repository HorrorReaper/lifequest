import 'server-only'

import { NotionApiError, type NotionClient } from './client'
import { planNotionSync } from './plan'
import { buildBodyBlocks, buildPageProperties } from './properties'
import type { NotionConnectionRow, NotionStore } from './store'
import { MAPPING_LABELS, type ConnectionStatus, type MappingField, type NotionInsight } from './types'

export const MAX_WRITES_PER_RUN = 25
export const LOCK_SECONDS = 120
/** Stop starting new operations after this long, so the run ends well inside the lock. */
export const MAX_RUN_MS = 40_000

export interface SyncResult {
  created: number
  updated: number
  trashed: number
  /** Planned operations not started (cap or time budget); -1 when another run held the lock. */
  remaining: number
  error: string | null
}

export const SECRET_REJECTED = 'Notion no longer accepts the saved secret. Reconnect to continue.'

/** Plain words for the card; never includes the secret. */
export function describeNotionError(error: unknown): string {
  if (error instanceof NotionApiError) {
    if (error.status === 401) return SECRET_REJECTED
    if (error.status === 404) return 'The database is no longer shared with your integration. Share it again in Notion.'
    return `Notion: ${error.message}`
  }
  return error instanceof Error ? error.message : 'Sending to Notion failed.'
}

/** The page is gone: deleted (404) or in the trash, which Notion reports as a 400 validation error. */
function isGone(error: unknown): boolean {
  if (!(error instanceof NotionApiError)) return false
  if (error.status === 404) return true
  return error.status === 400 && error.code === 'validation_error' && /archived|in trash|in_trash/i.test(error.message)
}

interface SyncDeps {
  userId: string
  connection: NotionConnectionRow
  store: NotionStore
  client: Pick<NotionClient, 'getDataSource' | 'createPage' | 'updatePage' | 'trashPage' | 'replaceBody'>
  loadInsights: () => Promise<NotionInsight[]>
  /** Clock in ms; injectable for tests. */
  now?: () => number
}

/** One reconcile run: see docs/features/notion-export.md#sync. */
export async function runNotionSync({ userId, connection, store, client, loadInsights, now = Date.now }: SyncDeps): Promise<SyncResult> {
  const result: SyncResult = { created: 0, updated: 0, trashed: 0, remaining: 0, error: null }
  const lockToken = await store.acquireLock(connection.id, LOCK_SECONDS)
  if (!lockToken) return { ...result, remaining: -1 }
  const startedAt = now()

  let status: ConnectionStatus | undefined
  const skipped = new Set<MappingField>()
  try {
    const { dataSourceId, mapping } = connection.settings
    if (!dataSourceId) throw new Error('Pick a Notion database first.')
    const [insights, rows, schema] = await Promise.all([loadInsights(), store.listSynced(userId), client.getDataSource(dataSourceId)])

    const operations = planNotionSync(insights, rows, mapping)
    const batch = operations.slice(0, MAX_WRITES_PER_RUN)
    result.remaining = operations.length - batch.length

    let started = 0
    for (const operation of batch) {
      if (now() - startedAt >= MAX_RUN_MS) break
      started++
      if (operation.kind === 'trash') {
        try {
          await client.trashPage(operation.pageId)
        } catch (error) {
          if (!isGone(error)) throw error
        }
        await store.deleteSynced(userId, operation.entryId, operation.fieldId)
        result.trashed++
        continue
      }

      const { insight, hash } = operation
      const { properties, skipped: missing } = buildPageProperties(insight, mapping, schema)
      missing.forEach((field) => skipped.add(field))
      const children = buildBodyBlocks(insight.body)

      if (operation.kind === 'update') {
        let gone = false
        try {
          await client.updatePage(operation.pageId, properties)
        } catch (error) {
          // Deleted or trashed by hand in Notion: create it again below.
          if (!isGone(error)) throw error
          gone = true
        }
        if (!gone) {
          await client.replaceBody(operation.pageId, children)
          await store.upsertSynced(userId, { entryId: insight.entryId, fieldId: insight.fieldId, notionPageId: operation.pageId, contentHash: hash })
          result.updated++
          continue
        }
      }

      const page = await client.createPage(dataSourceId, properties, children)
      await store.upsertSynced(userId, { entryId: insight.entryId, fieldId: insight.fieldId, notionPageId: page.id, contentHash: hash })
      result.created++
    }
    result.remaining += batch.length - started

    if (skipped.size > 0) {
      const names = [...skipped].map((field) => MAPPING_LABELS[field]).join(', ')
      result.error = `These mapped columns no longer exist or changed type: ${names}. Edit the mapping.`
    }
  } catch (error) {
    result.error = describeNotionError(error)
    if (error instanceof NotionApiError && error.status === 401) status = 'error'
  } finally {
    try {
      await store.finishRun(connection.id, lockToken, { error: result.error, status })
    } catch (error) {
      console.error('Notion sync: could not record the run', error instanceof Error ? error.message : 'unknown error')
    }
  }
  return result
}
