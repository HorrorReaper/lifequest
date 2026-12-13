import 'server-only'

import type { User } from '@supabase/supabase-js'
import { integrationConnected } from '@/lib/integrations/enabled'

/** A trusted admin with a connected Google Calendar: plan saves trigger a sync and /plan shows calendar events. */
export function calendarSyncEnabled(user: User): Promise<boolean> {
  return integrationConnected(user, 'google_calendar')
}
