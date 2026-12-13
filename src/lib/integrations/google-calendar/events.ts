import { createHash } from 'node:crypto'
import { addDays } from '@/lib/dates'
import type { DayPlanBlock, DayPlanOutcomeRole, DayPlanSourceType } from '@/lib/types'

export interface EventTime {
  dateTime: string
  timeZone: string
}

/** What LifeQuest sends for one plan block; the same body is used to create and to update. */
export interface CalendarEventBody {
  summary: string
  description: string
  start: EventTime
  end: EventTime
  reminders: { useDefault: true }
  extendedProperties: { private: { lifequestBlockId: string; lifequestPlanDate: string } }
  /** Restores an event that was deleted in Google but still exists as cancelled. */
  status: 'confirmed'
}

const PRIORITY: Record<DayPlanOutcomeRole, string> = { must_win: 'Main focus', progress: 'Second task', health: 'Recharge' }
const SOURCE: Partial<Record<DayPlanSourceType, string>> = {
  task: 'Task',
  habit: 'Habit',
  journal: 'Reflection',
  workout: 'Training',
}

/** The first line of the event's description. */
export function blockKind(block: DayPlanBlock): string {
  // Own keys only: the stored values are not trusted, and "toString" must not find Object.prototype.
  if (block.outcome_role && Object.hasOwn(PRIORITY, block.outcome_role)) return PRIORITY[block.outcome_role]
  if (block.source_type && Object.hasOwn(SOURCE, block.source_type)) return SOURCE[block.source_type] as string
  return 'Plan block'
}

/** Minutes of a valid "HH:mm"; "24:00" only where `allowMidnight`. */
function clock(value: unknown, allowMidnight: boolean): number | null {
  if (typeof value !== 'string' || !/^\d{2}:\d{2}$/.test(value)) return null
  const [hours, minutes] = value.split(':').map(Number)
  if (allowMidnight && hours === 24 && minutes === 0) return 24 * 60
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

const pad = (n: number) => String(n).padStart(2, '0')
const hhmm = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`

/** The event for one block, or null when its times cannot be read. */
export function buildEvent(block: DayPlanBlock, planDate: string, timeZone: string, appUrl: string): CalendarEventBody | null {
  const start = clock(block.start_time, false)
  const end = clock(block.end_time, true)
  if (start === null || end === null) return null
  // "24:00", or an end not after the start, is the next day.
  const nextDay = end === 24 * 60 || end <= start
  const endDate = nextDay ? addDays(planDate, 1) : planDate
  const endClock = end === 24 * 60 ? '00:00' : hhmm(end)
  return {
    // The title comes from stored JSON; a non-string must not throw and stop every run.
    summary: (typeof block.title === 'string' ? block.title.trim() : '') || 'Untitled block',
    description: `${blockKind(block)}\n\nPlanned in LifeQuest: ${appUrl}/plan`,
    start: { dateTime: `${planDate}T${hhmm(start)}:00`, timeZone },
    end: { dateTime: `${endDate}T${endClock}:00`, timeZone },
    reminders: { useDefault: true },
    extendedProperties: { private: { lifequestBlockId: block.id, lifequestPlanDate: planDate } },
    status: 'confirmed',
  }
}

/** SHA-256 over what the event shows; a different hash means the event needs an update. */
export function hashEvent(event: CalendarEventBody): string {
  return createHash('sha256')
    .update(JSON.stringify([event.summary, event.description, event.start, event.end]))
    .digest('hex')
}
