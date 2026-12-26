import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays, weekdayOf, weekStart } from '@/lib/dates'
import { capOutcomeTitle } from '@/lib/today-plan'

/**
 * The week's plan as the dashboard and the day planner show it: the theme and
 * the outcomes answered in the Weekly Plan. Read from the journal entry each
 * time, so an edited entry shows up without a copy to keep in step.
 */
export interface WeeklyPlan {
  entryId: string
  theme: string | null
  outcomes: string[]
}

export type WeeklyPlanResult =
  | { state: 'planned'; plan: WeeklyPlan }
  /** The week has no complete Weekly Plan yet. */
  | { state: 'open' }
  /** Nothing to show or offer: no template, no marked fields or answers, or a failed read. */
  | { state: 'unavailable' }

const UNAVAILABLE: WeeklyPlanResult = { state: 'unavailable' }

/** What a field's answer is in the week's plan (`config.weeklyRole`), for text and textarea fields. */
export function weeklyRole(field: { field_type: string; config: unknown }): 'theme' | 'outcome' | null {
  if (field.field_type !== 'text' && field.field_type !== 'textarea') return null
  if (typeof field.config !== 'object' || field.config === null) return null
  const role = (field.config as Record<string, unknown>).weeklyRole
  return role === 'theme' || role === 'outcome' ? role : null
}

/**
 * Where the dashboard sends someone whose week has no plan yet, or null when
 * it should not offer one: with the ritual off or without a template, and on
 * Sunday. A plan written then is for the coming week (`plannedWeekStart`), so
 * it would not fill the section about the week that ends that night.
 */
export function weeklyPlanHref(
  setting: { enabled: boolean; templateId: string | null },
  today: string
): string | null {
  if (!setting.enabled || !setting.templateId || weekdayOf(today) === 6) return null
  return `/journal/new/${setting.templateId}`
}

type FieldRow = { id: string; field_type: string; config: unknown; sort_order: number | null }

async function readWeeklyPlan(
  supabase: SupabaseClient,
  userId: string,
  day: string,
  templateId: string
): Promise<WeeklyPlanResult> {
  const { data: fieldRows, error: fieldsError } = await supabase
    .from('template_fields')
    .select('id,field_type,config,sort_order')
    .eq('template_id', templateId)
  if (fieldsError) throw fieldsError
  const fields = ((fieldRows ?? []) as FieldRow[])
    .filter((field) => weeklyRole(field) !== null)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  if (fields.length === 0) return UNAVAILABLE

  // A plan written on Sunday is for the coming week (`plannedWeekStart`), so
  // the week's plan is dated from the Sunday before it to its Saturday.
  const monday = weekStart(day)
  const { data: entry, error: entryError } = await supabase
    .from('journal_entries')
    .select('id')
    .eq('user_id', userId)
    .eq('template_id', templateId)
    .eq('is_complete', true)
    .gte('entry_date', addDays(monday, -1))
    .lte('entry_date', addDays(monday, 5))
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle<{ id: string }>()
  if (entryError) throw entryError
  if (!entry) return { state: 'open' }

  const { data: responses, error: responsesError } = await supabase
    .from('journal_responses')
    .select('field_id,value_text')
    .eq('entry_id', entry.id)
    .in('field_id', fields.map((field) => field.id))
  if (responsesError) throw responsesError
  const answers = new Map(
    ((responses ?? []) as { field_id: string; value_text: string | null }[]).map((row) => [row.field_id, row.value_text])
  )
  // One capped line, as a plan stores titles, so an outcome taken into a day
  // is still recognised as the same text afterwards.
  const answersFor = (role: 'theme' | 'outcome') =>
    fields
      .filter((field) => weeklyRole(field) === role)
      .map((field) => capOutcomeTitle((answers.get(field.id) ?? '').replace(/\s+/g, ' ').trim()))
      .filter(Boolean)

  const theme = answersFor('theme')[0] ?? null
  const outcomes = [...new Set(answersFor('outcome'))]
  if (!theme && outcomes.length === 0) return UNAVAILABLE
  return { state: 'planned', plan: { entryId: entry.id, theme, outcomes } }
}

/**
 * The plan of the week `day` falls in (Monday through Sunday), from the
 * user's latest complete entry of the Weekly Plan template. A plan written on
 * Sunday counts for the week that starts the next day. Never throws: a
 * failed read only hides the week's plan.
 */
export async function fetchWeeklyPlan(
  supabase: SupabaseClient,
  userId: string,
  { day, templateId }: { day: string; templateId: string | null }
): Promise<WeeklyPlanResult> {
  if (!templateId) return UNAVAILABLE
  try {
    return await readWeeklyPlan(supabase, userId, day, templateId)
  } catch {
    console.error('Weekly plan could not be loaded')
    return UNAVAILABLE
  }
}
