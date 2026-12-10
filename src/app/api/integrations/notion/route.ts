import { notionJson, notionRouteContext } from '@/lib/integrations/notion/route-context'
import { EMPTY_MAPPING, type NotionConnectionView } from '@/lib/integrations/notion/types'

/** The admin's Notion connection, never its secret. */
export async function GET() {
  const context = await notionRouteContext()
  if (context.response) return context.response
  const { store, user } = context

  const connection = await store.getConnection(user.id)
  if (!connection) {
    const none: NotionConnectionView = {
      status: 'none',
      workspaceName: null,
      dataSourceId: null,
      dataSourceTitle: null,
      mapping: EMPTY_MAPPING,
      lastSyncedAt: null,
      lastError: null,
      syncedCount: 0,
    }
    return notionJson(none)
  }

  const view: NotionConnectionView = {
    status: connection.status,
    workspaceName: connection.settings.workspaceName,
    dataSourceId: connection.settings.dataSourceId,
    dataSourceTitle: connection.settings.dataSourceTitle,
    mapping: connection.settings.mapping,
    lastSyncedAt: connection.lastSyncedAt,
    lastError: connection.lastError,
    syncedCount: await store.countSynced(user.id),
  }
  return notionJson(view)
}

/** Disconnect: the secret and the sync records go; Notion pages stay. */
export async function DELETE() {
  const context = await notionRouteContext()
  if (context.response) return context.response
  await context.store.deleteConnection(context.user.id)
  return notionJson({ ok: true })
}
