import { createNotionClient } from '@/lib/integrations/notion/client'
import { notionJson, notionRouteContext, readNotionSecret } from '@/lib/integrations/notion/route-context'
import { describeNotionError } from '@/lib/integrations/notion/sync'

/** The columns of one shared data source, for the mapping step. With id "list", the shared data sources. */
export async function GET(_request: Request, routeContext: { params: Promise<{ id: string }> }) {
  const context = await notionRouteContext()
  if (context.response) return context.response
  const { id } = await routeContext.params

  const connection = await context.store.getConnection(context.user.id)
  if (!connection) return notionJson({ error: 'Connect Notion first.' }, 409)

  const secret = await readNotionSecret(context.store, connection)
  if (secret.response) return secret.response

  const client = createNotionClient(secret.secret)
  try {
    if (id === 'list') return notionJson({ dataSources: await client.searchDataSources() })
    return notionJson({ properties: await client.getDataSource(id) })
  } catch (error) {
    return notionJson({ error: describeNotionError(error) }, 502)
  }
}
