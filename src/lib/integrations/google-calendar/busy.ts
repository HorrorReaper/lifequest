import 'server-only'

import { GoogleApiError, isQuota403, isRateLimit403, type CalendarClient, type CalendarEventEntry } from './client'
import type { AllDayEvent, BusyEvent } from './types'

const DAY_MINUTES = 24 * 60
/** The title shown for an event without one. */
export const UNTITLED_EVENT = 'Busy'
const FALLBACK_CALENDAR_TITLE = 'Google Calendar'

export interface DayEvents {
  events: BusyEvent[]
  allDay: AllDayEvent[]
}

function shiftDate(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + days)
  return day.toISOString().slice(0, 10)
}

/**
 * What Google is asked for: a day either side of the plan date in UTC, wide
 * enough for any offset (UTC-12 to UTC+14). Events are cut to the plan day
 * afterwards, in the profile timezone.
 */
export function eventWindow(date: string): { timeMin: string; timeMax: string } {
  return { timeMin: `${shiftDate(date, -1)}T00:00:00Z`, timeMax: `${shiftDate(date, 2)}T00:00:00Z` }
}

/** Minutes from 00:00 of `date` in `timeZone`; before that day is 0, after it 1440. */
function minutesOnDay(instant: Date, date: string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? ''
  const wallDate = `${part('year')}-${part('month')}-${part('day')}`
  if (wallDate < date) return 0
  if (wallDate > date) return DAY_MINUTES
  return Number(part('hour')) * 60 + Number(part('minute'))
}

/**
 * Whether an event is worth showing at all. A free (transparent) timed event is left out;
 * a free all-day event is still shown as a chip, so that is decided per kind in `dayEvents`.
 */
function isShown(event: CalendarEventEntry): boolean {
  if (event.extendedProperties?.private?.lifequestBlockId) return false // LifeQuest's own synced event
  if (event.status === 'cancelled') return false
  if (event.attendees?.some((attendee) => attendee.self && attendee.responseStatus === 'declined')) return false
  return true
}

/** One calendar's events on the plan day, split into timed and all-day ones. */
export function dayEvents(items: CalendarEventEntry[], calendarTitle: string, date: string, timeZone: string): DayEvents {
  const events: BusyEvent[] = []
  const allDay: AllDayEvent[] = []
  for (const event of items) {
    if (!event.id || !isShown(event)) continue
    const title = event.summary?.trim() || UNTITLED_EVENT

    if (event.start?.date) {
      // `end.date` is the day after the last day of the event.
      const endDate = event.end?.date ?? shiftDate(event.start.date, 1)
      if (event.start.date <= date && date < endDate) allDay.push({ id: event.id, title })
      continue
    }

    if (event.transparency === 'transparent') continue
    if (!event.start?.dateTime || !event.end?.dateTime) continue
    const start = new Date(event.start.dateTime)
    const end = new Date(event.end.dateTime)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue
    const startMinutes = minutesOnDay(start, date, timeZone)
    const endMinutes = minutesOnDay(end, date, timeZone)
    if (endMinutes <= startMinutes) continue
    // Whole-day timed events (a multi-day trip) and Out-of-office say "away", not "busy at these
    // minutes": shown as chips, they do not pin a fixed span over the whole plan.
    const wholeDay = startMinutes === 0 && endMinutes === DAY_MINUTES
    if (wholeDay || event.eventType === 'outOfOffice') {
      allDay.push({ id: event.id, title })
      continue
    }
    events.push({ id: event.id, title, calendarTitle, startMinutes, endMinutes })
  }
  return { events, allDay }
}

/** An invitation appears in every calendar that holds it; keep the first. */
function uniqueById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>()
  return items.filter((item) => {
    if (seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

/** No access (a 403 that is neither a rate limit nor a used-up quota) or no such calendar (404). */
function isUnreadableCalendar(error: GoogleApiError): boolean {
  if (error.status === 404) return true
  return error.status === 403 && !isRateLimit403(error.status, error.reason) && !isQuota403(error.status, error.reason)
}

/**
 * The plan day's events from every calendar ticked as visible in Google.
 *
 * A calendar whose events cannot be read (404, or a 403 other than a rate
 * limit or quota) is left out. Any other failure, a rate-limited or over-quota 403 included, is thrown
 * for the route to answer, so the day is never shown partly empty without a
 * warning. Nothing is stored.
 */
export async function loadBusyEvents(
  client: Pick<CalendarClient, 'listCalendars' | 'listEvents'>,
  date: string,
  timeZone: string
): Promise<DayEvents> {
  const calendars = (await client.listCalendars()).filter((calendar) => calendar.selected === true)
  const window = eventWindow(date)
  const perCalendar = await Promise.all(
    calendars.map(async (calendar) => {
      try {
        const title = calendar.summaryOverride || calendar.summary || FALLBACK_CALENDAR_TITLE
        return dayEvents(await client.listEvents(calendar.id, window), title, date, timeZone)
      } catch (error) {
        if (error instanceof GoogleApiError && isUnreadableCalendar(error)) return { events: [], allDay: [] }
        throw error
      }
    })
  )
  const events = uniqueById(perCalendar.flatMap((result) => result.events)).sort(
    (a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes || a.title.localeCompare(b.title)
  )
  return { events, allDay: uniqueById(perCalendar.flatMap((result) => result.allDay)) }
}
