import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { EntryReadingPage } from '@/components/journal/EntryReadingPage'
import { DIARY_PATH, DIARY_TEMPLATE_ID } from '@/lib/diary'
import {
  fetchHabitNames,
  fetchNeighbourEntries,
  fetchSavedEntry,
  readingItems,
} from '@/lib/journal-entry'

interface PageProps {
  params: Promise<{ entryId: string }>
  /** `from=entries` comes from the archive and leads back there. */
  searchParams: Promise<{ from?: string }>
}

export default async function EntryPage({ params, searchParams }: PageProps) {
  const [{ entryId }, { from }] = await Promise.all([params, searchParams])
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const saved = await fetchSavedEntry(supabase, user.id, entryId)
  if (!saved) redirect('/journal')

  const { entry, template, fields, prompt, metrics } = saved
  // The diary has a reading page of its own.
  if (entry.template_id === DIARY_TEMPLATE_ID) redirect(`${DIARY_PATH}/${entry.id}`)

  const [habitNames, neighbours] = await Promise.all([
    fetchHabitNames(supabase, user.id, saved),
    fetchNeighbourEntries(supabase, user.id, entry),
  ])
  const fieldIds = new Set(fields.map((field) => field.id))

  return (
    <EntryReadingPage
      entryId={entry.id}
      entryDate={entry.entry_date}
      icon={template.icon}
      name={template.name}
      items={readingItems(saved, { question: entry.prompt_text ?? prompt, habitNames })}
      // A metric fed by one of the template's own fields already shows as
      // that field's answer.
      metrics={metrics.flatMap(({ metric, value }) =>
        value === null || (metric.sourceFieldId && fieldIds.has(metric.sourceFieldId))
          ? []
          : [{ id: metric.id, name: metric.name, unit: metric.unit, value }]
      )}
      previous={neighbours.previous}
      next={neighbours.next}
      fromEntries={from === 'entries'}
    />
  )
}
