import { encryptSecret } from '@/lib/integrations/crypto'
import { NotionApiError, createNotionClient } from '@/lib/integrations/notion/client'
import { notionJson, notionRouteContext } from '@/lib/integrations/notion/route-context'
import { describeNotionError } from '@/lib/integrations/notion/sync'

/** Checks a pasted secret with Notion, stores it encrypted, lists the shared databases. */
export async function POST(request: Request) {
  const context = await notionRouteContext()
  if (context.response) return context.response

  const body = (await request.json().catch(() => null)) as { secret?: unknown } | null
  const secret = typeof body?.secret === 'string' ? body.secret.trim() : ''
  if (!secret) return notionJson({ error: 'Paste your integration secret.' }, 400)

  const client = createNotionClient(secret)
  let workspaceName: string | null
  try {
    const me = await client.me()
    workspaceName = me.bot?.workspace_name ?? null
  } catch (error) {
    if (error instanceof NotionApiError && (error.status === 401 || error.status === 403)) {
      return notionJson({ error: 'Notion did not accept that secret.' }, 400)
    }
    return notionJson({ error: describeNotionError(error) }, 502)
  }

  await context.store.saveSecret(context.user.id, encryptSecret(secret), workspaceName)
  try {
    return notionJson({ workspaceName, dataSources: await client.searchDataSources() })
  } catch (error) {
    return notionJson({ error: describeNotionError(error) }, 502)
  }
}
