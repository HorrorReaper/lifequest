import 'server-only'

import type { User } from '@supabase/supabase-js'
import { isAdminUser } from '@/lib/admin'
import { createServiceClient } from '@/lib/supabase/service'
import type { IntegrationProvider } from './types'

/**
 * Whether a trusted admin has a `connected` connection of this provider. Any
 * failure (the table not migrated yet, no service key) means no, so the
 * layout never breaks over it.
 */
export async function integrationConnected(user: User, provider: IntegrationProvider): Promise<boolean> {
  if (!isAdminUser(user) || user.app_metadata?.role !== 'admin') return false
  const db = createServiceClient()
  if (!db) return false
  try {
    const { data, error } = await db
      .from('integration_connections')
      .select('status')
      .eq('user_id', user.id)
      .eq('provider', provider)
      .maybeSingle()
    if (error) return false
    return (data as { status?: string } | null)?.status === 'connected'
  } catch {
    return false
  }
}
