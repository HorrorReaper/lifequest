import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchOpenPriorities, tomorrowFocusField } from '@/lib/carry-over'
import { buildDashboardHabits, type HabitLogRow, type HabitRow } from '@/lib/dashboard-habits'
import { addDays } from '@/lib/dates'
import { dayBoundsUtc } from '@/lib/jarvis/day'
import { capOutcomeTitle, parseTodayPlanNotes } from '@/lib/today-plan'
import type { FieldValue, TemplateField } from '@/lib/types'

/**
 * The day as the Evening Review's completion page tells it back
 * (docs/features/journal.md, "Evening recap"). Rules, not AI: every line is
 * something the app has on record, and nothing leaves the app.
 */
export interface EveningRecap {
  /** What went well, most important first; never what did not. */
  title: string
  text: string | null
  facts: RecapFact[]
  /** The user's own words for tomorrow, from the review just written. */
  tomorrow: string | null
}

export interface RecapFact {
  /** `open` is a priority the planner suggests again for tomorrow. */
  kind: 'done' | 'open'
  title: string
  detail: string
}

export interface RecapDay {
  /** The plan's main focus, when it is a task; free text has no done state. */
  mainFocus: { id: string; title: string } | null
  /** Top-level tasks completed today, latest first. */
  tasksDone: { id: string; title: string }[]
  /** Habits checked off today in the user's order, with their run up to and including today. */
  habitsDone: { name: string; days: number }[]
  /** The priorities `/plan?day=tomorrow` will suggest again; empty when it will not. */
  openPriorities: { id: string; title: string }[]
  /** The streak including today's entry. */
  streak: number
  tomorrow: string | null
}

/** Days of habit history read before today: enough to name a run, few enough to stay under the 1000-row limit. */
const HABIT_RUN_WINDOW_DAYS = 60
/** From here a run is worth mentioning. */
const NOTABLE_RUN_DAYS = 3
/** Longest habit or task name that still fits the headline. */
const HEADLINE_NAME_LENGTH = 28
/** The user is waiting on the save button, so a slow read gives up. */
const RECAP_TIMEOUT_MS = 3000

/** "5 days", or "60+ days" once a run fills the whole window that was read. */
function runLength(days: number) {
  return days > HABIT_RUN_WINDOW_DAYS ? `${HABIT_RUN_WINDOW_DAYS}+ days` : `${days} days`
}

function fitsHeadline(name: string) {
  return name.length <= HEADLINE_NAME_LENGTH
}

export function buildEveningRecap(day: RecapDay): EveningRecap {
  const { mainFocus, habitsDone, openPriorities, streak, tomorrow } = day
  const focusDone = mainFocus !== null && day.tasksDone.some((task) => task.id === mainFocus.id)
  const focusOpen = mainFocus !== null && openPriorities.some((task) => task.id === mainFocus.id)
  const tasks = day.tasksDone.filter((task) => task.id !== mainFocus?.id)
  const [onlyHabit] = habitsDone.length === 1 ? habitsDone : []
  const [onlyTask] = tasks.length === 1 ? tasks : []

  const facts: RecapFact[] = []
  if (focusDone) facts.push({ kind: 'done', title: mainFocus.title, detail: 'Main focus' })
  if (onlyHabit) {
    facts.push({
      kind: 'done',
      title: onlyHabit.name,
      detail: onlyHabit.days >= NOTABLE_RUN_DAYS ? `${runLength(onlyHabit.days)} in a row` : 'Habit',
    })
  } else if (habitsDone.length > 1) {
    facts.push({
      kind: 'done',
      title: `${habitsDone.length} habits`,
      detail: habitsDone.map((habit) => habit.name).join(', '),
    })
  }
  if (onlyTask) {
    facts.push({ kind: 'done', title: onlyTask.title, detail: 'Task' })
  } else if (tasks.length > 1) {
    facts.push({ kind: 'done', title: `${tasks.length} tasks`, detail: `Including “${tasks[0].title}”` })
  }

  let title = 'You took a moment to look back.'
  /** What the headline names in full, so the lines below need not repeat it. */
  let named: string | null = null
  if (focusDone) {
    title = 'You finished your main focus.'
  } else if (onlyHabit) {
    named = fitsHeadline(onlyHabit.name) ? onlyHabit.name : null
    title = named ? `You checked off “${named}”.` : 'You checked off a habit today.'
  } else if (habitsDone.length > 1) {
    title = `You checked off ${habitsDone.length} habits today.`
  } else if (onlyTask) {
    named = fitsHeadline(onlyTask.title) ? onlyTask.title : null
    title = named ? `You finished “${named}”.` : 'You finished a task today.'
  } else if (tasks.length > 1) {
    title = `You finished ${tasks.length} tasks today.`
  }

  const longestRun = habitsDone.reduce<RecapDay['habitsDone'][number] | null>(
    (best, habit) => (habit.days >= NOTABLE_RUN_DAYS && habit.days > (best?.days ?? 0) ? habit : best),
    null
  )
  let text: string | null = null
  if (focusOpen) {
    text = 'Your main focus is still open. It will be there when you plan tomorrow.'
  } else if (longestRun) {
    text =
      longestRun.name === named
        ? `That makes ${runLength(longestRun.days)} in a row.`
        : `“${longestRun.name}” is at ${runLength(longestRun.days)} in a row.`
  } else if (streak > 1) {
    text = `Your streak is at ${streak} days.`
  } else if (facts.length === 0) {
    text = 'Your review is saved in your journal.'
  }

  if (openPriorities.length > 0) {
    facts.push({ kind: 'open', title: openPriorities[0].title, detail: 'Suggested for tomorrow' })
  }
  // A single line that only repeats the headline is no list.
  const repeatsHeadline = facts.length === 1 && facts[0].title === named

  return { title, text, facts: repeatsHeadline ? [] : facts, tomorrow }
}

/** The answer that names tomorrow's focus, as one line the way the planner carries it over. */
export function tomorrowWords(
  fields: readonly TemplateField[],
  values: Readonly<Record<string, FieldValue>>
): string | null {
  const field = tomorrowFocusField(fields)
  const answer = field ? values[field.id]?.value_text : null
  return capOutcomeTitle((answer ?? '').replace(/\s+/g, ' ').trim()) || null
}

async function readDay(
  supabase: SupabaseClient,
  userId: string,
  { today, timezone, carriesOver }: { today: string; timezone: string; carriesOver: boolean }
): Promise<Omit<RecapDay, 'streak' | 'tomorrow'>> {
  const { start, end } = dayBoundsUtc(today, timezone)
  const [planRes, habitsRes, logsRes, tasksRes, openPriorities] = await Promise.all([
    supabase.from('day_plans').select('notes').eq('user_id', userId).eq('plan_date', today).maybeSingle(),
    supabase
      .from('habits')
      .select('id, name, emoji')
      .eq('user_id', userId)
      .eq('is_archived', false)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('habit_logs')
      .select('habit_id, log_date')
      .eq('user_id', userId)
      .eq('completed', true)
      .gte('log_date', addDays(today, -HABIT_RUN_WINDOW_DAYS))
      .lte('log_date', today)
      .order('log_date', { ascending: false }),
    // The dashboard's task filters: top-level, not cancelled.
    supabase
      .from('tasks')
      .select('id, title')
      .eq('user_id', userId)
      .is('parent_task_id', null)
      .neq('status', 'cancelled')
      .eq('is_completed', true)
      .gte('completed_at', start)
      .lt('completed_at', end)
      .order('completed_at', { ascending: false }),
    carriesOver ? fetchOpenPriorities(supabase, userId, today, addDays(today, 1)) : [],
  ])
  for (const res of [planRes, habitsRes, logsRes, tasksRes]) if (res.error) throw res.error

  const plan = parseTodayPlanNotes((planRes.data as { notes: string | null } | null)?.notes ?? null).metadata
  const focus = plan?.outcomes.find((outcome) => outcome.role === 'must_win' && outcome.title.trim())
  const habits = buildDashboardHabits(
    (habitsRes.data ?? []) as HabitRow[],
    (logsRes.data ?? []) as HabitLogRow[],
    today
  )

  return {
    mainFocus: focus?.task_id ? { id: focus.task_id, title: focus.title } : null,
    tasksDone: (tasksRes.data ?? []) as { id: string; title: string }[],
    habitsDone: habits
      .filter((habit) => habit.completed)
      .map((habit) => ({ name: habit.name, days: habit.streakThroughYesterday + 1 })),
    openPriorities,
  }
}

/**
 * Reads the day and builds its recap. Never throws and never takes long: the
 * entry is saved by now, so a failed or slow read answers null and the plain
 * completion page is shown.
 */
export async function fetchEveningRecap(
  supabase: SupabaseClient,
  userId: string,
  {
    streak,
    tomorrow,
    ...day
  }: {
    /** The entry's day, in the user's time zone. */
    today: string
    timezone: string
    /** Whether `/plan?day=tomorrow` will still suggest today's open priorities. */
    carriesOver: boolean
    streak: number
    tomorrow: string | null
  }
): Promise<EveningRecap | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const facts = await Promise.race([
      readDay(supabase, userId, day),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timed out')), RECAP_TIMEOUT_MS)
      }),
    ])
    return buildEveningRecap({ ...facts, streak, tomorrow })
  } catch (error) {
    console.error('Evening recap could not be loaded:', error)
    return null
  } finally {
    clearTimeout(timer)
  }
}
