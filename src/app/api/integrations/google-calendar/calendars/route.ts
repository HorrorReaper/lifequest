import {
  NOT_CONNECTED,
  calendarClientFor,
  calendarFailure,
  calendarJson,
  calendarRouteContext,
  calendarSummaries,
} from '@/lib/integrations/google-calendar/route-context'

/** The calendars the admin can write to, for the picker. */
export async function GET() {
  const context = await calendarRouteContext()
  if (context.response) return context.response
  const connection = await context.store.getConnection(context.user.id)
  if (!connection) return calendarJson({ error: NOT_CONNECTED }, 409)

  const access = await calendarClientFor(context, connection)
  if (access.response) return access.response
  try {
    return calendarJson({ calendars: calendarSummaries(await access.client.listCalendars('writer')) })
  } catch (error) {
    return calendarFailure(context.store, context.user.id, error)
  }
}
