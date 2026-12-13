import {
  CHOOSE_CALENDAR,
  NOT_CONNECTED,
  calendarClientFor,
  calendarFailure,
  calendarJson,
  calendarRouteContext,
  calendarSummaries,
} from '@/lib/integrations/google-calendar/route-context'

/** Saves the calendar the plan goes to, after checking the admin can write to it. The connection becomes `connected`. */
export async function PUT(request: Request) {
  const context = await calendarRouteContext()
  if (context.response) return context.response
  const { store, user } = context

  const body = (await request.json().catch(() => null)) as { calendarId?: unknown } | null
  const calendarId = typeof body?.calendarId === 'string' ? body.calendarId.trim() : ''

  const connection = await store.getConnection(user.id)
  if (!connection) return calendarJson({ error: NOT_CONNECTED }, 409)
  if (!calendarId) return calendarJson({ error: CHOOSE_CALENDAR }, 400)

  const access = await calendarClientFor(context, connection)
  if (access.response) return access.response
  let chosen
  try {
    chosen = calendarSummaries(await access.client.listCalendars('writer')).find((calendar) => calendar.id === calendarId)
  } catch (error) {
    return calendarFailure(store, user.id, error)
  }
  if (!chosen) return calendarJson({ error: CHOOSE_CALENDAR }, 400)

  await store.saveSettings(user.id, { calendarId: chosen.id, calendarTitle: chosen.title }, 'connected')
  return calendarJson({ ok: true, calendarId: chosen.id, calendarTitle: chosen.title })
}
