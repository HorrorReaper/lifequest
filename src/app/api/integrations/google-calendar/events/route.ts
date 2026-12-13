import type { NextRequest } from 'next/server'
import { loadBusyEvents } from '@/lib/integrations/google-calendar/busy'
import { loadProfileTimeZone } from '@/lib/integrations/google-calendar/plans'
import {
  calendarClientFor,
  calendarFailure,
  calendarJson,
  calendarRouteContext,
} from '@/lib/integrations/google-calendar/route-context'

const BAD_DATE = 'Give the date as YYYY-MM-DD.'

function validDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

/**
 * The plan day's events from the admin's visible Google calendars, for /plan
 * to show as fixed blocks. Read on each request and never stored.
 */
export async function GET(request: NextRequest) {
  const context = await calendarRouteContext()
  if (context.response) return context.response

  const date = request.nextUrl.searchParams.get('date')
  if (!validDate(date)) return calendarJson({ error: BAD_DATE }, 400)

  const connection = await context.store.getConnection(context.user.id)
  if (!connection || connection.status !== 'connected') return new Response(null, { status: 204 })

  const access = await calendarClientFor(context, connection)
  if (access.response) return access.response
  try {
    const timeZone = await loadProfileTimeZone(context.supabase, context.user.id)
    return calendarJson(await loadBusyEvents(access.client, date, timeZone))
  } catch (error) {
    return calendarFailure(context.store, context.user.id, error)
  }
}
