import { addDays } from '@/lib/dates'
import type { CalendarPlan, CalendarTask } from '@/lib/calendar/calendar-data'
import type { ContactOccurrence } from '@/lib/contacts/types'
import { toPlanBlocks } from './plan'

export type AgendaEntry =
  | { kind: 'plan'; id: string; label: string }
  | { kind: 'occasion'; id: string; label: string }
  | { kind: 'task'; id: string; label: string; done: boolean }

export interface AgendaDay {
  date: string
  /** "Heute", "Morgen" or "Mo, 30.11.". */
  label: string
  /** "Sa, 28.11." for today and tomorrow; null otherwise. */
  secondary: string | null
  entries: AgendaEntry[]
}

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const
const OCCASION_KIND: Record<string, string> = {
  birthday: 'Geburtstag',
  anniversary: 'Jahrestag',
  memorial: 'Gedenktag',
  custom: 'Termin',
}
const DAYS = 7

export function shortDayLabel(date: string): string {
  const [year, month, day] = date.split('-').map(Number)
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return `${WEEKDAYS[weekday]}, ${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}.`
}

export function buildAgenda(input: {
  today: string
  plans: CalendarPlan[]
  tasks: CalendarTask[]
  occasions: ContactOccurrence[]
}): AgendaDay[] {
  const collator = new Intl.Collator('de', { sensitivity: 'base' })
  return Array.from({ length: DAYS }, (_, offset) => {
    const date = addDays(input.today, offset)
    const entries: AgendaEntry[] = []

    const blocks = input.plans.filter((plan) => plan.plan_date === date).flatMap((plan) => toPlanBlocks(plan.blocks))
    if (blocks.length > 0) {
      const starts = blocks.map((b) => b.startTime).sort()
      const ends = blocks.map((b) => b.endTime).sort()
      entries.push({
        kind: 'plan',
        id: `plan-${date}`,
        label: `Tagesplan · ${blocks.length} ${blocks.length === 1 ? 'Block' : 'Blöcke'} · ${starts[0]}–${ends[ends.length - 1]}`,
      })
    }

    input.occasions
      .filter((occasion) => occasion.occurrence_date === date)
      .sort((a, b) => collator.compare(a.title, b.title))
      .forEach((occasion) =>
        entries.push({
          kind: 'occasion',
          id: `occasion-${occasion.id}-${date}`,
          label: `${OCCASION_KIND[occasion.kind] ?? 'Termin'} · ${occasion.title}`,
        }),
      )

    input.tasks
      .filter((task) => task.due_date === date)
      .sort((a, b) => Number(a.is_completed) - Number(b.is_completed) || collator.compare(a.title, b.title))
      .forEach((task) => entries.push({ kind: 'task', id: `task-${task.id}`, label: task.title, done: task.is_completed }))

    return {
      date,
      label: offset === 0 ? 'Heute' : offset === 1 ? 'Morgen' : shortDayLabel(date),
      secondary: offset < 2 ? shortDayLabel(date) : null,
      entries,
    }
  })
}
