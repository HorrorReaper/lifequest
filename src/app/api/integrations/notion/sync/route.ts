import { createNotionClient } from '@/lib/integrations/notion/client'
import { loadNotionInsights } from '@/lib/integrations/notion/insights'
import { notionJson, notionRouteContext, readNotionSecret } from '@/lib/integrations/notion/route-context'
import { runNotionSync } from '@/lib/integrations/notion/sync'

/**
 * Seconds the platform lets this function run. A run stops starting new
 * operations after 40 s (MAX_RUN_MS) and each Notion request gives up after
 * 15 s (REQUEST_TIMEOUT_MS). An update is several requests, so one started
 * late can still be cut off; its hash is not saved and the next run redoes it.
 */
export const maxDuration = 60

/** One reconcile run. 204 when there is nothing connected to sync to. */
export async function POST(request: Request) {
  const context = await notionRouteContext()
  if (context.response) return context.response
  const { store, user, supabase } = context

  const connection = await store.getConnection(user.id)
  if (!connection || connection.status !== 'connected') return new Response(null, { status: 204 })

  const secret = await readNotionSecret(store, connection)
  if (secret.response) return secret.response

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin
  const result = await runNotionSync({
    userId: user.id,
    connection,
    store,
    client: createNotionClient(secret.secret),
    loadInsights: () => loadNotionInsights(supabase, user.id, appUrl),
  })
  return notionJson(result)
}
