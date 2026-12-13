import 'server-only'

import type { User } from '@supabase/supabase-js'
import { integrationConnected } from '@/lib/integrations/enabled'

/** Whether this user's journal saves should trigger a Notion sync: a trusted admin with a connected Notion. */
export function notionSyncEnabled(user: User): Promise<boolean> {
  return integrationConnected(user, 'notion')
}
