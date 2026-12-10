import { decryptSecret } from '@/lib/integrations/crypto'
import { createNotionClient } from '@/lib/integrations/notion/client'
import { loadNotionInsights } from '@/lib/integrations/notion/insights'
import { notionJson, notionRouteContext } from '@/lib/integrations/notion/route-context'
import { runNotionSync } from '@/lib/integrations/notion/sync'

/** One reconcile run. 204 when there is nothing connected to sync to. */
export async function POST(request: Request) {
  const context = await notionRouteContext()
  if (context.response) return context.response
  const { store, user, supabase } = context

  const connection = await store.getConnection(user.id)
  if (!connection || connection.status !== 'connected') return new Response(null, { status: 204 })

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin
  const result = await runNotionSync({
    userId: user.id,
    connection,
    store,
    client: createNotionClient(decryptSecret(connection.secretCiphertext)),
    loadInsights: () => loadNotionInsights(supabase, user.id, appUrl),
  })
  return notionJson(result)
}
