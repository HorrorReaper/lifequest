import 'server-only'

import { NotionApiError, type NotionClient } from './client'
import { planNotionSync } from './plan'
import { buildBodyBlocks, buildPageProperties } from './properties'
import type { NotionConnectionRow, NotionStore } from './store'
import { MAPPING_LABELS, type ConnectionStatus, type MappingField, type NotionInsight } from './types'

export const MAX_WRITES_PER_RUN = 25
export const LOCK_SECONDS = 60

export interface SyncResult {
  created: number
  updated: number
  trashed: number
  /** Operations left for a later run; -1 when another run held the lock. */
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

const isNotFound = (error: unknown) => error instanceof NotionApiError && error.status === 404

interface SyncDeps {
  userId: string
  connection: NotionConnectionRow
  store: NotionStore
  client: Pick<NotionClient, 'getDataSource' | 'createPage' | 'updatePage' | 'trashPage' | 'replaceBody'>
  loadInsights: () => Promise<NotionInsight[]>
}

/** One reconcile run: see docs/features/notion-export.md#sync. */
export async function runNotionSync({ userId, connection, store, client, loadInsights }: SyncDeps): Promise<SyncResult> {
  const result: SyncResult = { created: 0, updated: 0, trashed: 0, remaining: 0, error: null }
  if (!(await store.acquireLock(connection.id, LOCK_SECONDS))) return { ...result, remaining: -1 }

  let status: ConnectionStatus | undefined
  const skipped = new Set<MappingField>()
  try {
    const { dataSourceId, mapping } = connection.settings
    if (!dataSourceId) throw new Error('Pick a Notion database first.')
    const [insights, rows, schema] = await Promise.all([loadInsights(), store.listSynced(userId), client.getDataSource(dataSourceId)])

    const operations = planNotionSync(insights, rows, mapping)
    const batch = operations.slice(0, MAX_WRITES_PER_RUN)
    result.remaining = operations.length - batch.length

    for (const operation of batch) {
      if (operation.kind === 'trash') {
        try {
          await client.trashPage(operation.pageId)
        } catch (error) {
          if (!isNotFound(error)) throw error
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
        try {
          await client.updatePage(operation.pageId, properties)
          await client.replaceBody(operation.pageId, children)
          await store.upsertSynced(userId, { entryId: insight.entryId, fieldId: insight.fieldId, notionPageId: operation.pageId, contentHash: hash })
          result.updated++
          continue
        } catch (error) {
          // Deleted by hand in Notion: create it again below.
          if (!isNotFound(error)) throw error
        }
      }

      const page = await client.createPage(dataSourceId, properties, children)
      await store.upsertSynced(userId, { entryId: insight.entryId, fieldId: insight.fieldId, notionPageId: page.id, contentHash: hash })
      result.created++
    }

    if (skipped.size > 0) {
      const names = [...skipped].map((field) => MAPPING_LABELS[field]).join(', ')
      result.error = `These mapped columns no longer exist or changed type: ${names}. Edit the mapping.`
    }
  } catch (error) {
    result.error = describeNotionError(error)
    if (error instanceof NotionApiError && error.status === 401) status = 'error'
  } finally {
    await store.finishRun(connection.id, { error: result.error, status })
  }
  return result
}
