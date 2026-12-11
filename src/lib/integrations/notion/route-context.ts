import 'server-only'

import type { SupabaseClient, User } from '@supabase/supabase-js'
import { authenticatedAdminApi } from '@/lib/admin-api'
import { INTEGRATIONS_NOT_CONFIGURED, decryptSecret, integrationsConfigured } from '@/lib/integrations/crypto'
import { createServiceClient } from '@/lib/supabase/service'
import { createNotionStore, type NotionConnectionRow, type NotionStore } from './store'

export const notionJson = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })

/** The trusted admin, their session client and the store, or the response to send. */
export async function notionRouteContext(): Promise<
  | { response: Response; user?: never; supabase?: never; store?: never }
  | { response?: never; user: User; supabase: SupabaseClient; store: NotionStore }
> {
  const auth = await authenticatedAdminApi()
  if (auth.response) return { response: auth.response }
  const db = integrationsConfigured() ? createServiceClient() : null
  if (!db) return { response: notionJson({ error: INTEGRATIONS_NOT_CONFIGURED }, 503) }
  return { user: auth.user, supabase: auth.supabase, store: createNotionStore(db) }
}

export const SECRET_UNREADABLE = "The saved secret can't be read. Reconnect to continue."

/**
 * The connection's decrypted secret. When it cannot be decrypted (the key
 * changed, or the value was altered), the connection is set to status 'error'
 * with that message, so the card offers Reconnect (which keeps the sync rows),
 * and the response is a 409 with the message.
 */
export async function readNotionSecret(
  store: NotionStore,
  connection: NotionConnectionRow
): Promise<{ secret: string; response?: never } | { secret?: never; response: Response }> {
  try {
    return { secret: decryptSecret(connection.secretCiphertext) }
  } catch {
    try {
      await store.markBroken(connection.userId, SECRET_UNREADABLE)
    } catch (error) {
      console.error('Notion: could not mark the connection broken', error instanceof Error ? error.message : 'unknown error')
    }
    return { response: notionJson({ error: SECRET_UNREADABLE }, 409) }
  }
}
