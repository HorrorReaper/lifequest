import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { EntryForm } from '@/components/journal/entry-form'
import { fetchInsightTagSuggestions } from '@/lib/insights'
import { dateInTimezone } from '@/lib/dates'
import { entryEditReturn, fetchSavedEntry } from '@/lib/journal-entry'

interface PageProps {
  params: Promise<{ entryId: string }>
}

export default async function EditEntryPage({ params }: PageProps) {
  const { entryId } = await params
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const [saved, suggestedInsightTags, { data: profileData }] = await Promise.all([
    fetchSavedEntry(supabase, user.id, entryId),
    fetchInsightTagSuggestions(supabase, user.id),
    supabase.from('profiles').select('timezone').eq('id', user.id).maybeSingle(),
  ])
  if (!saved) redirect('/journal')

  const { entry, template, fields, values, prompt, metrics } = saved
  const timezone = (profileData as { timezone?: string | null } | null)?.timezone ?? 'UTC'

  return (
    <EntryForm
      userId={user.id}
      template={template}
      fields={fields}
      existingEntryId={entry.id}
      existingResponses={values}
      suggestedInsightTags={suggestedInsightTags}
      timezone={timezone}
      prompt={prompt}
      question={entry.prompt_text ? { text: entry.prompt_text, topic: 'Journal prompt' } : null}
      entryDate={entry.entry_date}
      today={dateInTimezone(new Date(), timezone)}
      linkedMetrics={metrics}
      returnTo={entryEditReturn(entry)}
    />
  )
}
