// src/app/journal/[entryId]/page.tsx

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/lib/supabase/database.types'
import { EntryForm } from '@/components/journal/entry-form'
import { JournalTemplate, TemplateField, FieldValue } from '@/lib/types'
import { fetchInsightTagSuggestions, isInsightType } from '@/lib/insights'
import { dateInTimezone } from '@/lib/dates'
import { fetchJournalMetrics } from '@/lib/metrics'
import {
  DAILY_REFLECTION_TEMPLATE_ID,
  reflectionPromptForDate,
} from '@/lib/daily-reflection'
import { DIARY_PATH, DIARY_TEMPLATE_ID } from '@/lib/diary'

interface PageProps {
  params: Promise<{ entryId: string }>
}

export default async function ViewEntryPage({ params }: PageProps) {
  const { entryId } = await params
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  // Fetch entry with template
  const { data } = await supabase
    .from('journal_entries')
    .select('*, journal_templates(*)')
    .eq('id', entryId)
    .eq('user_id', user.id)
    .single()

  const entry = data as
    | (Database['public']['Tables']['journal_entries']['Row'] & {
        journal_templates?: Database['public']['Tables']['journal_templates']['Row'] | null
      })
    | null

  if (!entry) redirect('/journal')

  const template = entry.journal_templates as unknown as JournalTemplate

  const [
    { data: fields },
    { data: responsesData },
    suggestedInsightTags,
    { data: profileData },
  ] = await Promise.all([
    supabase
      .from('template_fields')
      .select('*')
      .eq('template_id', template.id)
      .order('sort_order'),
    supabase
      .from('journal_responses')
      .select('*')
      .eq('entry_id', entryId),
    fetchInsightTagSuggestions(supabase, user.id),
    supabase.from('profiles').select('timezone').eq('id', user.id).maybeSingle(),
  ])
  const timezone = (profileData as { timezone?: string | null } | null)?.timezone ?? 'UTC'
  const templateFields = (fields as TemplateField[]) ?? []
  const responses = responsesData as Database['public']['Tables']['journal_responses']['Row'][] | null

  // Map responses to field values
  const existingResponses: Record<string, FieldValue> = {}
  for (const response of responses ?? []) {
    existingResponses[response.field_id] = {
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


  // The metrics this template asks for, with the value each has on the
  // entry's day. Editing must work without them, so a failed read shows none.
  const linkedMetrics = await fetchJournalMetrics(
    supabase,
    user.id,
    template.id,
    templateFields.map((field) => field.id),
    entry.entry_date
  ).catch((error) => {
    console.error('Failed to load linked metrics:', error)
    return []
  })

  // Derived from the entry's date rather than read back from a column: the
  // rotation is a pure function of the day, so a reflection opened months
  // later still shows the question it was written against.
  const prompt =
    entry.template_id === DAILY_REFLECTION_TEMPLATE_ID
      ? reflectionPromptForDate(entry.entry_date).text
      : null

  const isDiary = entry.template_id === DIARY_TEMPLATE_ID

  return (
    <EntryForm
      userId={user.id}
      template={template}
      fields={templateFields}
      existingEntryId={entry.id}
      existingResponses={existingResponses}
      suggestedInsightTags={suggestedInsightTags}
      timezone={timezone}
      prompt={prompt}
      question={entry.prompt_text ? { text: entry.prompt_text, topic: 'Journal prompt' } : null}
      entryDate={entry.entry_date}
      today={dateInTimezone(new Date(), timezone)}
      linkedMetrics={linkedMetrics}
      returnTo={isDiary ? { href: DIARY_PATH, label: 'Open your diary' } : null}
    />
  )
}
