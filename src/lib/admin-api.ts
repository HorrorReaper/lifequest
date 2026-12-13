import 'server-only'

import type { SupabaseClient, User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { isAdminUser } from '@/lib/admin'

/**
 * The check for admin-only API routes: a signed-in user who is an admin
 * (`isAdminUser`) and carries the trusted `admin` role in the JWT. Returns
 * either the user with their session client, or the response to send.
 */
export async function authenticatedAdminApi(): Promise<
  { user: User; supabase: SupabaseClient; response?: never }
  | { user?: never; supabase?: never; response: Response }
> {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return { response: Response.json({ error: 'Authentication required.' }, { status: 401 }) }
  if (!isAdminUser(user) || user.app_metadata?.role !== 'admin') {
    return { response: Response.json({ error: 'Trusted admin access required.' }, { status: 403 }) }
  }
  return { user, supabase: supabase as unknown as SupabaseClient }
}
