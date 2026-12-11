import type { SupabaseClient } from '@supabase/supabase-js'
import { mapInsightRows, type ResponseInsightRow } from '@/lib/journal-insights'
import { NOTION_INSIGHT_TYPES, NOTION_TYPE_NAMES, type NotionInsight, type NotionInsightType } from './types'

const TITLE_MAX = 100

function isNotionInsightType(value: string): value is NotionInsightType {
  return (NOTION_INSIGHT_TYPES as readonly string[]).includes(value)
}

/** The answer's own title, else its first line; cut to 100 characters. */
export function insightTitle(explicit: string | null, body: string, type: NotionInsightType): string {
  const source = explicit?.trim() || body.split('\n').map((line) => line.trim()).find(Boolean) || ''
  if (!source) return `Untitled ${NOTION_TYPE_NAMES[type].toLowerCase()}`
  return source.length > TITLE_MAX ? `${source.slice(0, TITLE_MAX - 1).trimEnd()}…` : source
}

/** Labelled answers as the insights page reads them, limited to win, idea and learning. */
export function toNotionInsights(rows: ResponseInsightRow[], appUrl: string): NotionInsight[] {
  const base = appUrl.replace(/\/+$/, '')
  return mapInsightRows(rows, []).flatMap((item) => {
    if (!isNotionInsightType(item.type) || !item.fieldId) return []
    return [{
      entryId: item.entryId,
      fieldId: item.fieldId,
      type: item.type,
      title: insightTitle(item.title, item.answer, item.type),
      body: item.answer,
      date: item.entryDate,
      tags: item.tags,
      link: `${base}/journal/${item.entryId}`,
    }]
  })
}

/** Rows per read; PostgREST caps a response at its `max-rows` (1000 by default). */
export const INSIGHTS_PAGE_SIZE = 1000

const RESPONSE_COLUMNS = `
  id,
  entry_id,
  field_id,
  value_text,
  value_json,
  insight_type,
  topic_tags,
  insight_marked_at,
  insight_is_favorite,
  created_at,
  template_fields(label),
  journal_entries!inner(
    entry_date,
    journal_templates(id, name, icon)
  )
`

/**
 * The user's wins, ideas and learnings, read in pages ordered by id until a
 * short page. Throws on any failed read: a missing page would otherwise look
 * like deleted answers and trash their pages in Notion.
 */
export async function loadNotionInsights(
  supabase: SupabaseClient,
  userId: string,
  appUrl: string
): Promise<NotionInsight[]> {
  const rows: ResponseInsightRow[] = []
  for (let from = 0; ; from += INSIGHTS_PAGE_SIZE) {
    const { data, error } = await supabase
      .from('journal_responses')
      .select(RESPONSE_COLUMNS)
      .eq('journal_entries.user_id', userId)
      .in('insight_type', [...NOTION_INSIGHT_TYPES])
      .order('id', { ascending: true })
      .range(from, from + INSIGHTS_PAGE_SIZE - 1)

    if (error) throw new Error(`Could not read your journal answers: ${error.message}`)
    const page = (data ?? []) as unknown as ResponseInsightRow[]
    rows.push(...page)
    if (page.length < INSIGHTS_PAGE_SIZE) break
  }
  return toNotionInsights(rows, appUrl)
}
