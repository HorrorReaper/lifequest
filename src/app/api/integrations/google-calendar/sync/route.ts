import { dateInTimezone } from '@/lib/dates'
import { createCalendarClient } from '@/lib/integrations/google-calendar/client'
import { refreshAccessToken } from '@/lib/integrations/google-calendar/oauth'
import { loadProfileTimeZone, loadUpcomingPlans } from '@/lib/integrations/google-calendar/plans'
import { calendarJson, calendarRouteContext, readCalendarToken } from '@/lib/integrations/google-calendar/route-context'
import { runCalendarSync } from '@/lib/integrations/google-calendar/sync'

/**
 * Seconds the platform lets this function run. A run starts no write after
 * 40 s (MAX_RUN_MS) and each Google request gives up after 15 s, so a write
 * started late can still be cut off; its row is then not saved and the next
 * run repeats it.
 */
export const maxDuration = 60

/** One reconcile run. 204 when there is nothing connected to sync to. */
export async function POST() {
  const context = await calendarRouteContext()
  if (context.response) return context.response
  const { store, user, supabase, config } = context

  const connection = await store.getConnection(user.id)
  if (!connection || connection.status !== 'connected') return new Response(null, { status: 204 })

  const token = await readCalendarToken(store, connection)
  if (token.response) return token.response

  const result = await runCalendarSync({
    userId: user.id,
    connection,
    store,
    getAccessToken: () => refreshAccessToken(config, token.secret),
    createClient: (accessToken) => createCalendarClient(accessToken),
    loadPlans: async () => {
      const timeZone = await loadProfileTimeZone(supabase, user.id)
      const today = dateInTimezone(new Date(), timeZone)
      return { timeZone, today, plans: await loadUpcomingPlans(supabase, user.id, today) }
    },
    appUrl: config.appUrl,
  })
  return calendarJson(result)
}
