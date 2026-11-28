import type { SupabaseClient } from '@supabase/supabase-js'
import { dateInTimezone, hourInTimezone } from '@/lib/dates'
import type { TaskPriority } from '@/lib/tasks'
import type { FocusSessionRow } from '@/lib/supabase/database.types'
import { dayBoundsUtc } from './day'
import { toPlanBlocks, type JarvisPlanBlock } from './plan'
import { dailyProgress, type DailyProgress } from './progress'

export interface JarvisTask {
  id: string
  title: string
  due_date: string | null
  priority: TaskPriority
}

export interface JarvisSnapshot {
  userId: string
  displayName: string | null
  timezone: string
  today: string
  localHour: number
  /** Server time when the snapshot was taken; clients derive their clock offset from it. */
  serverNow: number
  /** Open tasks due today or overdue, earliest first. */
  dueTasks: JarvisTask[]
  /** Every open top-level task, earliest due first, undated last. */
  openTasks: JarvisTask[]
  progress: DailyProgress
  xpToday: number
  activeFocus: FocusSessionRow | null
  /** Today's day-plan blocks (profile timezone), for the Home "Jetzt im Plan" panel. */
  todayPlan: JarvisPlanBlock[]
}

const OPEN_TASK_LIMIT = 50

function toTask(value: unknown): JarvisTask {
  const row = value as Partial<JarvisTask>
  return {
    id: String(row.id ?? ''),
    title: String(row.title ?? ''),
    due_date: typeof row.due_date === 'string' ? row.due_date : null,
    priority: row.priority === 'high' || row.priority === 'low' ? row.priority : 'medium',
  }
}

export async function loadJarvisSnapshot(
  supabase: SupabaseClient,
  userId: string,
  now: Date = new Date(),
): Promise<JarvisSnapshot> {
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('username, timezone')
    .eq('id', userId)
    .maybeSingle()
  if (profileError) throw profileError

  const timezone = (profile as { timezone?: string } | null)?.timezone || 'UTC'
  const today = dateInTimezone(now, timezone)
  const { start, end } = dayBoundsUtc(today, timezone)

  // The same task filters as the LifeQuest dashboard: top-level, not cancelled.
  const [openRes, completedRes, xpRes, focusRes, planRes] = await Promise.all([
    supabase
      .from('tasks')
      .select('id, title, due_date, priority')
      .eq('user_id', userId)
      .is('parent_task_id', null)
      .neq('status', 'cancelled')
      .eq('is_completed', false)
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(OPEN_TASK_LIMIT),
    supabase
      .from('tasks')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('parent_task_id', null)
      .neq('status', 'cancelled')
      .eq('is_completed', true)
      .gte('completed_at', start)
      .lt('completed_at', end),
    supabase
      .from('xp_events')
      .select('xp_amount')
      .eq('user_id', userId)
      .gte('created_at', start)
      .lt('created_at', end),
    // Filtered by owner explicitly: an older admin policy can expose other users' sessions.
    supabase
      .from('focus_sessions')
      .select('*')
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle(),
    supabase
      .from('day_plans')
      .select('blocks')
      .eq('user_id', userId)
      .eq('plan_date', today)
      .maybeSingle(),
  ])
  for (const res of [openRes, completedRes, xpRes, focusRes, planRes]) if (res.error) throw res.error

  const openTasks = ((openRes.data ?? []) as unknown[]).map(toTask)
  const dueTasks = openTasks.filter((task) => task.due_date !== null && task.due_date <= today)
  const xpToday = ((xpRes.data ?? []) as { xp_amount: number }[]).reduce(
    (sum, row) => sum + (Number(row.xp_amount) || 0),
    0,
  )

  return {
    userId,
    displayName: (profile as { username?: string | null } | null)?.username ?? null,
    timezone,
    today,
    localHour: hourInTimezone(now, timezone),
    serverNow: now.getTime(),
    dueTasks,
    openTasks,
    progress: dailyProgress(completedRes.count ?? 0, dueTasks.length),
    xpToday,
    activeFocus: (focusRes.data as FocusSessionRow | null) ?? null,
    todayPlan: toPlanBlocks((planRes.data as { blocks?: unknown } | null)?.blocks),
  }
}
