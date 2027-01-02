import type { SupabaseClient } from '@supabase/supabase-js'
import type { PlannerFlow } from '@/components/planning/planner-steps'
import type { TodayPlannerTask } from '@/components/planning/TodayPlanner'
import { addDays } from '@/lib/dates'
import { capOutcomeTitle, parseTodayPlanNotes, type TodayPlanMetadata } from '@/lib/today-plan'

/**
 * Carry-over into a day's plan: the main focus the Evening Review named for
 * the next day, and the priorities whose task was left open. Read when the
 * planner opens; nothing is written before the user saves.
 */

/** The main focus default in the planner (OUTCOME_META.must_win). */
export const CARRIED_FOCUS_MINUTES = 90

export interface CarryOver {
  focus: string | null
  openTasks: TodayPlannerTask[]
}

/** Which day the carry-over came from, for the suggestions' label. */
export type CarryOverSource = 'today' | 'yesterday'

const EMPTY: CarryOver = { focus: null, openTasks: [] }

/**
 * The day to carry over from, or null when nothing is carried: the evening
 * flow carries today into tomorrow, the morning ritual without a plan made
 * the evening before carries yesterday into today. The editor and the
 * check-in already have a plan, so they get nothing.
 */
export function carryOverSourceDay({
  flow,
  startAt,
  planDate,
  calendarToday,
  plannedAhead,
}: {
  flow: PlannerFlow
  startAt: 'timeline' | undefined
  planDate: string
  calendarToday: string
  plannedAhead: boolean
}): string | null {
  if (startAt === 'timeline') return null
  if (flow === 'tomorrow') return calendarToday
  if ((flow === 'today' || flow === 'first') && !plannedAhead) return addDays(planDate, -1)
  return null
}

/** The field whose answer names the next day's main focus: the first text or textarea field with `config.tomorrowFocus === true`. */
export function tomorrowFocusField<T extends { id: string; field_type: string; config: unknown; sort_order?: number | null }>(
  fields: readonly T[]
): T | null {
  const flagged = fields.filter(
    (field) =>
      (field.field_type === 'text' || field.field_type === 'textarea') &&
      typeof field.config === 'object' &&
      field.config !== null &&
      (field.config as Record<string, unknown>).tomorrowFocus === true
  )
  flagged.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  return flagged[0] ?? null
}

/** Task ids of a plan's main focus and second task, in that order and once each. Text priorities have no done state, so they are not carried. */
export function openCarryOverTaskIds(metadata: TodayPlanMetadata | null): string[] {
  if (!metadata) return []
  const ids: string[] = []
  for (const role of ['must_win', 'progress'] as const) {
    for (const outcome of metadata.outcomes) {
      if (outcome.role !== role || !outcome.title.trim() || !outcome.task_id) continue
      if (!ids.includes(outcome.task_id)) ids.push(outcome.task_id)
    }
  }
  return ids
}

/** The plan with `focus` as its main focus when it has none yet; otherwise the same plan. */
export function withCarriedFocus(metadata: TodayPlanMetadata, focus: string | null): TodayPlanMetadata {
  const title = focus?.trim() ?? ''
  if (!title) return metadata
  if (metadata.outcomes.some((outcome) => outcome.role === 'must_win' && outcome.title.trim())) return metadata
  return {
    ...metadata,
    outcomes: [
      ...metadata.outcomes.filter((outcome) => outcome.role !== 'must_win'),
      { id: 'outcome-must_win', role: 'must_win', title, task_id: null, duration_minutes: CARRIED_FOCUS_MINUTES },
    ],
  }
}

type TaskRow = {
  id: string
  title: string
  due_date: string | null
  priority: 'low' | 'medium' | 'high' | null
  estimate_minutes: number | null
}

/** A task row as the planner lists it, overdue against the planned day. */
export function toPlannerTask(row: TaskRow, planDate: string): TodayPlannerTask {
  return {
    id: row.id,
    title: row.title,
    dueDate: row.due_date,
    priority: row.priority ?? 'medium',
    isOverdue: row.due_date !== null && row.due_date < planDate,
    estimateMinutes: row.estimate_minutes,
  }
}

async function readFocus(
  supabase: SupabaseClient,
  userId: string,
  sourceDay: string,
  templateId: string | null
): Promise<string | null> {
  if (!templateId) return null
  const { data: fields, error: fieldsError } = await supabase
    .from('template_fields')
    .select('id,field_type,config,sort_order')
    .eq('template_id', templateId)
  if (fieldsError) throw fieldsError
  const field = tomorrowFocusField((fields ?? []) as Array<{ id: string; field_type: string; config: unknown; sort_order: number | null }>)
  if (!field) return null

  const { data: entry, error: entryError } = await supabase
    .from('journal_entries')
    .select('id')
    .eq('user_id', userId)
    .eq('template_id', templateId)
    .eq('entry_date', sourceDay)
    .eq('is_complete', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (entryError) throw entryError
  if (!entry) return null

  const { data: response, error: responseError } = await supabase
    .from('journal_responses')
    .select('value_text')
    .eq('entry_id', (entry as { id: string }).id)
    .eq('field_id', field.id)
    .maybeSingle<{ value_text: string | null }>()
  if (responseError) throw responseError
  // One title for the stored focus, its timeline block and the hint: a plan
  // reads titles back as one trimmed line of at most the outcome limit.
  const text = capOutcomeTitle((response?.value_text ?? '').replace(/\s+/g, ' ').trim())
  return text || null
}

/** The priorities of `sourceDay` the planner suggests again for `planDate`: those whose task is still open. */
export async function fetchOpenPriorities(
  supabase: SupabaseClient,
  userId: string,
  sourceDay: string,
  planDate: string
): Promise<TodayPlannerTask[]> {
  const { data: plan, error: planError } = await supabase
    .from('day_plans')
    .select('notes')
    .eq('user_id', userId)
    .eq('plan_date', sourceDay)
    .maybeSingle()
  if (planError) throw planError
  const ids = openCarryOverTaskIds(parseTodayPlanNotes((plan as { notes: string | null } | null)?.notes ?? null).metadata)
  if (ids.length === 0) return []

  const { data: rows, error: tasksError } = await supabase
    .from('tasks')
    .select('id,title,due_date,priority,estimate_minutes')
    .eq('user_id', userId)
    .in('id', ids)
    .is('parent_task_id', null)
    .eq('is_completed', false)
    .neq('status', 'cancelled')
  if (tasksError) throw tasksError
  const byId = new Map(((rows ?? []) as TaskRow[]).map((row) => [row.id, row]))
  return ids.flatMap((id) => {
    const row = byId.get(id)
    return row ? [toPlannerTask(row, planDate)] : []
  })
}

/**
 * The carry-over from `sourceDay` into the plan for `planDate`. Never throws:
 * any failed read means no carry-over, and planning works as without it.
 */
export async function fetchCarryOver(
  supabase: SupabaseClient,
  userId: string,
  { sourceDay, planDate, eveningReviewTemplateId }: { sourceDay: string; planDate: string; eveningReviewTemplateId: string | null }
): Promise<CarryOver> {
  try {
    const [focus, openTasks] = await Promise.all([
      readFocus(supabase, userId, sourceDay, eveningReviewTemplateId),
      fetchOpenPriorities(supabase, userId, sourceDay, planDate),
    ])
    return { focus, openTasks }
  } catch {
    console.error('Carry-over could not be loaded')
    return EMPTY
  }
}
