import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { DAILY_REFLECTION_TEMPLATE_ID, reflectionPromptForDate } from '@/lib/daily-reflection'
import { formatDateOnly } from '@/lib/dates'
import { DIARY_PATH, DIARY_TEMPLATE_ID } from '@/lib/diary'
import { isInsightType } from '@/lib/insights'
import { fetchJournalMetrics, type Metric } from '@/lib/metrics'
import type {
  ChecklistItem,
  DayPlanBlock,
  FieldValue,
  JournalTemplate,
  MoodOption,
  TemplateField,
} from '@/lib/types'

/**
 * A saved journal entry, for the page that shows it (`/journal/[entryId]`)
 * and the one that edits it (`/journal/[entryId]/edit`).
 */

type EntryRow = Database['public']['Tables']['journal_entries']['Row']
type ResponseRow = Database['public']['Tables']['journal_responses']['Row']

export interface SavedEntry {
  entry: EntryRow
  template: JournalTemplate
  fields: TemplateField[]
  /** The stored answers by field id; a field without an answer is missing. */
  values: Record<string, FieldValue>
  /** The Daily Reflection's question of that day; null for every other template. */
  prompt: string | null
  /** The metrics this template asks for, with the value each has on the entry's day. */
  metrics: { metric: Metric; value: number | null }[]
}

/** The user's entry with its questions and answers, or null when there is none. */
export async function fetchSavedEntry(
  supabase: SupabaseClient,
  userId: string,
  entryId: string
): Promise<SavedEntry | null> {
  const { data } = await supabase
    .from('journal_entries')
    .select('*, journal_templates(*)')
    .eq('id', entryId)
    .eq('user_id', userId)
    .maybeSingle()

  const entry = data as (EntryRow & { journal_templates?: JournalTemplate | null }) | null
  const template = entry?.journal_templates
  if (!entry || !template) return null

  const [{ data: fieldRows, error: fieldError }, { data: responseRows, error: responseError }] =
    await Promise.all([
      supabase.from('template_fields').select('*').eq('template_id', template.id).order('sort_order'),
      supabase.from('journal_responses').select('*').eq('entry_id', entryId),
    ])
  // An entry shown without its answers would look lost, and saving the form
  // over it would really lose them. The error page is the honest answer.
  if (fieldError) throw fieldError
  if (responseError) throw responseError

  const fields = (fieldRows as TemplateField[] | null) ?? []
  const values: Record<string, FieldValue> = {}
  for (const response of (responseRows as ResponseRow[] | null) ?? []) {
    values[response.field_id] = {
      field_id: response.field_id,
      value_text: response.value_text,
      value_number: response.value_number,
      value_boolean: response.value_boolean,
      value_json: response.value_json,
      insight_type: isInsightType(response.insight_type) ? response.insight_type : null,
      topic_tags: response.topic_tags ?? [],
      insight_marked_at: response.insight_marked_at,
      insight_is_favorite: response.insight_is_favorite,
    }
  }

  // Reading and editing must work without the metrics, so a failed read shows none.
  const metrics = await fetchJournalMetrics(
    supabase,
    userId,
    template.id,
    fields.map((field) => field.id),
    entry.entry_date
  ).catch((error) => {
    console.error('Failed to load linked metrics:', error)
    return []
  })

  return {
    entry,
    template,
    fields,
    values,
    // Derived from the entry's date rather than read back from a column: the
    // rotation is a pure function of the day, so a reflection opened months
    // later still shows the question it was written against.
    prompt:
      entry.template_id === DAILY_REFLECTION_TEMPLATE_ID
        ? reflectionPromptForDate(entry.entry_date).text
        : null,
    metrics,
  }
}

/** A heading field that only repeats the template's name, which the page already shows. */
export function isDuplicateTemplateHeading(
  field: Pick<TemplateField, 'field_type' | 'label'>,
  template: Pick<JournalTemplate, 'name' | 'icon'>
) {
  if (field.field_type !== 'heading') return false

  const heading = field.label.trim().toLocaleLowerCase()
  const templateName = template.name.trim().toLocaleLowerCase()

  if (heading === templateName) return true
  if (!heading.endsWith(templateName)) return false

  const prefix = heading.slice(0, -templateName.length).trim()
  return (
    prefix === template.icon.trim().toLocaleLowerCase() ||
    (prefix.length > 0 && [...prefix].length <= 3 && !/[\p{L}\p{N}]/u.test(prefix))
  )
}

export interface AnswerLine {
  text: string
  /** A time or a date shown next to the text. */
  detail?: string
  /** Set for checklists only. */
  checked?: boolean
}

export type AnswerContent =
  | { kind: 'text'; text: string }
  | { kind: 'markdown'; text: string }
  | { kind: 'scale'; value: number; max: number | null }
  | { kind: 'rating'; value: number; max: number }
  | { kind: 'list'; lines: AnswerLine[] }

function textContent(text: string | null | undefined): AnswerContent | null {
  return text?.trim() ? { kind: 'text', text: text.trim() } : null
}

function listContent(lines: AnswerLine[]): AnswerContent | null {
  return lines.length > 0 ? { kind: 'list', lines } : null
}

/** What a stored answer says, ready to show; null for a question left unanswered. */
export function answerContent(
  field: TemplateField,
  value: FieldValue | undefined,
  habitNames: Record<string, string> = {}
): AnswerContent | null {
  if (!value) return null
  const config = (field.config ?? {}) as Record<string, unknown>
  const json: unknown = value.value_json
  const items: unknown[] = Array.isArray(json) ? json : []
  const number = value.value_number ?? null

  switch (field.field_type) {
    case 'text':
    case 'textarea':
    case 'select':
      return textContent(value.value_text)
    case 'markdown':
      return value.value_text?.trim() ? { kind: 'markdown', text: value.value_text } : null
    case 'mood': {
      const mood = value.value_text?.trim()
      if (!mood) return null
      const options = (config.options as MoodOption[] | undefined) ?? []
      const emoji = options.find((option) => option.value === mood)?.emoji
      const name = mood.charAt(0).toUpperCase() + mood.slice(1)
      return { kind: 'text', text: emoji ? `${emoji} ${name}` : name }
    }
    case 'number':
      return number === null ? null : { kind: 'scale', value: number, max: null }
    case 'slider':
      return number === null ? null : { kind: 'scale', value: number, max: (config.max as number) ?? 10 }
    case 'rating':
      return number === null ? null : { kind: 'rating', value: number, max: (config.max as number) ?? 5 }
    case 'checkbox':
      return typeof value.value_boolean === 'boolean'
        ? { kind: 'text', text: value.value_boolean ? 'Yes' : 'No' }
        : null
    case 'checklist':
      return listContent(
        (items as ChecklistItem[])
          .filter((item) => item.label?.trim())
          .map((item) => ({ text: item.label, checked: item.checked === true }))
      )
    case 'tasks':
      return listContent(
        (items as { title?: string; due_date?: string | null }[]).flatMap((task) => {
          const text = task.title?.trim()
          if (!text) return []
          return task.due_date
            ? [{ text, detail: formatDateOnly(task.due_date, { month: 'short', day: 'numeric' }) }]
            : [{ text }]
        })
      )
    case 'habit_tracker':
      // A habit deleted since has no name left to show.
      return listContent(
        (items as string[]).flatMap((id) => (habitNames[id] ? [{ text: habitNames[id] }] : []))
      )
    case 'day_planner': {
      const blocks = (json as { blocks?: DayPlanBlock[] } | null)?.blocks ?? []
      return listContent(
        [...blocks]
          .sort((a, b) => a.start_time.localeCompare(b.start_time))
          .map((block) => ({ text: block.title, detail: `${block.start_time}–${block.end_time}` }))
      )
    }
    case 'learning': {
      const learning = json as { title?: string; note?: string; action_text?: string | null } | null
      return textContent(
        [learning?.title, learning?.note, learning?.action_text]
          .map((part) => part?.trim())
          .filter(Boolean)
          .join('\n\n')
      )
    }
    default:
      return null
  }
}

export type ReadingItem =
  | { kind: 'heading'; id: string; label: string }
  | { kind: 'answer'; id: string; question: string; content: AnswerContent; value: FieldValue }

const WRITTEN_FIELD_TYPES = new Set<TemplateField['field_type']>(['text', 'textarea', 'markdown'])

/**
 * The entry as something to read: every answered question in the template's
 * order. Unanswered questions are left out, and so are headings with nothing
 * answered below them.
 *
 * `question` is the one the entry was written for when it is not on a field
 * (a library prompt, the Daily Reflection); it stands over the first written
 * answer in place of the field's label.
 */
export function readingItems(
  { fields, values, template }: Pick<SavedEntry, 'fields' | 'values' | 'template'>,
  {
    question = null,
    habitNames = {},
  }: { question?: string | null; habitNames?: Record<string, string> } = {}
): ReadingItem[] {
  const items: ReadingItem[] = []
  let heading: ReadingItem | null = null
  let openQuestion = question

  for (const field of fields) {
    if (field.field_type === 'heading') {
      heading = isDuplicateTemplateHeading(field, template)
        ? null
        : { kind: 'heading', id: field.id, label: field.label }
      continue
    }

    const content = answerContent(field, values[field.id], habitNames)
    if (!content) continue

    if (heading) items.push(heading)
    heading = null

    let label = field.label
    if (openQuestion !== null && WRITTEN_FIELD_TYPES.has(field.field_type)) {
      label = openQuestion
      openQuestion = null
    }
    items.push({ kind: 'answer', id: field.id, question: label, content, value: values[field.id] })
  }

  return items
}

/** The names behind the ids a habit field stores, archived habits included. */
export async function fetchHabitNames(
  supabase: SupabaseClient,
  userId: string,
  { fields, values }: Pick<SavedEntry, 'fields' | 'values'>
): Promise<Record<string, string>> {
  const ids = fields
    .filter((field) => field.field_type === 'habit_tracker')
    .flatMap((field) => {
      const json: unknown = values[field.id]?.value_json
      return Array.isArray(json) ? (json as string[]) : []
    })
  if (ids.length === 0) return {}

  const { data, error } = await supabase
    .from('habits')
    .select('id, name, emoji')
    .eq('user_id', userId)
    .in('id', ids)
  if (error) console.error('Failed to load habit names:', error)

  const habits = (data ?? []) as { id: string; name: string; emoji: string | null }[]
  return Object.fromEntries(
    habits.map(({ id, name, emoji }) => [id, emoji ? `${emoji} ${name}` : name])
  )
}

export interface NeighbourEntry {
  id: string
  entryDate: string
  name: string
}

/**
 * The entries written just before and just after this one. Diary days are
 * left out: they have pages and a previous/next day of their own.
 */
export async function fetchNeighbourEntries(
  supabase: SupabaseClient,
  userId: string,
  entry: Pick<EntryRow, 'entry_date' | 'created_at'>
): Promise<{ previous: NeighbourEntry | null; next: NeighbourEntry | null }> {
  async function find(side: 'lt' | 'gt'): Promise<NeighbourEntry | null> {
    const ascending = side === 'gt'
    const { data, error } = await supabase
      .from('journal_entries')
      .select('id, entry_date, prompt_text, journal_templates(name)')
      .eq('user_id', userId)
      .eq('is_complete', true)
      .eq('is_diary', false)
      // Several entries can share a day; the time they were written orders those.
      .or(
        `entry_date.${side}.${entry.entry_date},and(entry_date.eq.${entry.entry_date},created_at.${side}."${entry.created_at}")`
      )
      .order('entry_date', { ascending })
      .order('created_at', { ascending })
      .limit(1)
      .maybeSingle()
    // The page is for the entry itself; it still shows without its neighbours.
    if (error) console.error('Failed to load a neighbouring entry:', error)

    const row = data as unknown as {
      id: string
      entry_date: string
      prompt_text: string | null
      journal_templates: { name: string } | null
    } | null
    if (!row) return null
    return {
      id: row.id,
      entryDate: row.entry_date,
      name: row.prompt_text ?? row.journal_templates?.name ?? 'Journal entry',
    }
  }

  const [previous, next] = await Promise.all([find('lt'), find('gt')])
  return { previous, next }
}

/** Where an entry is edited. */
export function entryEditPath(entryId: string) {
  return `/journal/${entryId}/edit`
}

/** Where the edit form leads back to: the entry as it reads now, or the diary. */
export function entryEditReturn(entry: Pick<EntryRow, 'id' | 'template_id'>) {
  return entry.template_id === DIARY_TEMPLATE_ID
    ? { href: DIARY_PATH, label: 'Open your diary' }
    : { href: `/journal/${entry.id}`, label: 'Read entry' }
}
