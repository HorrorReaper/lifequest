import 'server-only'

import type { SupabaseClient, User } from '@supabase/supabase-js'
import { authenticatedAdminApi } from '@/lib/admin-api'
import { INTEGRATIONS_NOT_CONFIGURED, integrationsConfigured } from '@/lib/integrations/crypto'
import { integrationJson } from '@/lib/integrations/http'
import { readStoredSecret } from '@/lib/integrations/secret'
import { createServiceClient } from '@/lib/supabase/service'
import { createNotionStore, type NotionConnectionRow, type NotionStore } from './store'

export const notionJson = integrationJson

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

/** See readStoredSecret: decrypt, or mark the connection broken and answer 409. */
export function readNotionSecret(store: NotionStore, connection: NotionConnectionRow) {
  return readStoredSecret(connection, (userId, message) => store.markBroken(userId, message), SECRET_UNREADABLE, 'Notion')
}
