import 'server-only'

import type { SupabaseClient, User } from '@supabase/supabase-js'
import { authenticatedAdminApi } from '@/lib/admin-api'
import { INTEGRATIONS_NOT_CONFIGURED, integrationsConfigured } from '@/lib/integrations/crypto'
import { createServiceClient } from '@/lib/supabase/service'
import { createNotionStore, type NotionStore } from './store'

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
