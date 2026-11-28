import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays, dateInTimezone } from '@/lib/dates'
import { loadCalendarData } from '@/lib/calendar/calendar-data'
import { loadContactOccurrences } from '@/lib/contacts/data'
import type { ContactOccurrence } from '@/lib/contacts/types'
import { buildAgenda, type AgendaDay } from './agenda'
import { toPlanBlocks, type JarvisPlanBlock } from './plan'

export interface JarvisDay {
  today: string
  timezone: string
  /** Server time of the load; seeds the client clock. */
  serverNow: number
  plan: JarvisPlanBlock[]
  agenda: AgendaDay[]
  /** False when contact occasions could not be loaded; the rest of the agenda still shows. */
  occasionsAvailable: boolean
}

const AGENDA_DAYS = 7

export async function loadJarvisDay(
  supabase: SupabaseClient,
  userId: string,
  now: Date = new Date(),
): Promise<JarvisDay> {
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('timezone')
    .eq('id', userId)
    .maybeSingle()
  if (profileError) throw profileError

  const timezone = (profile as { timezone?: string } | null)?.timezone || 'UTC'
  const today = dateInTimezone(now, timezone)
  const end = addDays(today, AGENDA_DAYS - 1)

  const [planRes, calendar, occasions] = await Promise.all([
    supabase.from('day_plans').select('blocks').eq('user_id', userId).eq('plan_date', today).maybeSingle(),
    loadCalendarData(supabase, userId, today, end),
    loadContactOccurrences(supabase, today, end).then(
      (value) => ({ available: true, value }),
      // Occasions are a nice-to-have on the kiosk: a failure must not blank the agenda.
      () => ({ available: false, value: [] as ContactOccurrence[] }),
    ),
  ])
  if (planRes.error) throw planRes.error

  let plan = toPlanBlocks((planRes.data as { blocks?: unknown } | null)?.blocks)
  const taskIds = [...new Set(plan.map((block) => block.taskId).filter((id): id is string => Boolean(id)))]
  if (taskIds.length > 0) {
    const { data, error } = await supabase.from('tasks').select('id, is_completed').eq('user_id', userId).in('id', taskIds)
    if (error) throw error
    const done = new Map(((data ?? []) as { id: string; is_completed: boolean }[]).map((row) => [row.id, row.is_completed === true]))
    plan = plan.map((block) => (block.taskId && done.has(block.taskId) ? { ...block, taskCompleted: done.get(block.taskId) } : block))
  }

  return {
    today,
    timezone,
    serverNow: now.getTime(),
    plan,
    agenda: buildAgenda({ today, plans: calendar.plans, tasks: calendar.tasks, occasions: occasions.value }),
    occasionsAvailable: occasions.available,
  }
}
