import type { DayPlanBlock } from '@/lib/types'
import { buildEvent, hashEvent, type CalendarEventBody } from './events'
import type { CalendarSyncedRow, PlanForSync } from './types'

export type CalendarOperation =
  | { kind: 'create'; planDate: string; blockId: string; event: CalendarEventBody; hash: string }
  | { kind: 'update'; planDate: string; blockId: string; eventId: string; event: CalendarEventBody; hash: string }
  | {
      kind: 'move'
      planDate: string
      blockId: string
      fromCalendarId: string
      eventId: string
      event: CalendarEventBody
      hash: string
    }
  | { kind: 'delete'; planDate: string; blockId: string; calendarId: string; eventId: string }

interface PlanInput {
  plans: PlanForSync[]
  rows: CalendarSyncedRow[]
  calendarId: string
  /** YYYY-MM-DD in the profile timezone; earlier plans and rows are not touched. */
  today: string
  timeZone: string
  appUrl: string
}

const keyOf = (planDate: string, blockId: string) => `${planDate}|${blockId}`

/**
 * What to change in Google so the calendar matches the plans: creates,
 * updates and moves by date and start time, deletes last. Pure.
 */
export function planCalendarSync({ plans, rows, calendarId, today, timeZone, appUrl }: PlanInput): CalendarOperation[] {
  const byKey = new Map(rows.map((row) => [keyOf(row.planDate, row.blockId), row]))
  const wanted = new Set<string>()
  const writes: CalendarOperation[] = []

  const upcoming = plans.filter((plan) => plan.planDate >= today).sort((a, b) => a.planDate.localeCompare(b.planDate))
  for (const plan of upcoming) {
    const blocks = (Array.isArray(plan.blocks) ? plan.blocks : [])
      .filter((block): block is DayPlanBlock => Boolean(block) && typeof block.id === 'string' && block.id.length > 0)
      .slice()
      .sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)))

    for (const block of blocks) {
      const key = keyOf(plan.planDate, block.id)
      if (wanted.has(key)) continue // a second block with the same id
      const event = buildEvent(block, plan.planDate, timeZone, appUrl)
      if (!event) continue
      wanted.add(key)
      const hash = hashEvent(event)
      const row = byKey.get(key)
      const base = { planDate: plan.planDate, blockId: block.id }
      if (!row) {
        writes.push({ kind: 'create', ...base, event, hash })
      } else if (row.calendarId !== calendarId) {
        writes.push({ kind: 'move', ...base, fromCalendarId: row.calendarId, eventId: row.eventId, event, hash })
      } else if (row.contentHash !== hash) {
        writes.push({ kind: 'update', ...base, eventId: row.eventId, event, hash })
      }
    }
  }

  const deletes: CalendarOperation[] = rows
    .filter((row) => row.planDate >= today && !wanted.has(keyOf(row.planDate, row.blockId)))
    .sort((a, b) => a.planDate.localeCompare(b.planDate) || a.blockId.localeCompare(b.blockId))
    .map((row) => ({ kind: 'delete', planDate: row.planDate, blockId: row.blockId, calendarId: row.calendarId, eventId: row.eventId }))

  return [...writes, ...deletes]
}
