import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { EntryTimeline } from '@/components/journal/entry-timeline'
import { JournalSectionNav } from '@/components/journal/journal-section-nav'
import { RecommendedReflection } from '@/components/journal/recommended-reflection'
import { TemplatePicker } from '@/components/journal/template-picker'
import { PageHeader } from '@/components/ui/page-header'
import { JournalTemplate, JournalEntry } from '@/lib/types'
import { dateInTimezone, formatDateOnly, hourInTimezone } from '@/lib/dates'
import { PROMPT_TEMPLATE_ID } from '@/lib/prompts/categories'

type EntryTypeJoin = { entry_type: string } | { entry_type: string }[] | null

interface TodayEntryTypeRow {
  journal_templates: EntryTypeJoin
}

function entryTypeFromJoin(join: EntryTypeJoin) {
  if (Array.isArray(join)) return join[0]?.entry_type ?? null
  return join?.entry_type ?? null
}

function pickRecommendedTemplate(
  templates: JournalTemplate[],
  completedTypes: Set<string>,
  hour: number
) {
  const preferredTypes =
    hour < 12
      ? ['morning', 'free_write']
      : hour >= 17
        ? ['evening', 'free_write']
        : ['free_write']

  for (const type of preferredTypes) {
    const template = templates.find((item) => item.entry_type === type && !completedTypes.has(type))
    if (template) return { template, isRepeat: false }
  }

  for (const type of preferredTypes) {
    const template = templates.find((item) => item.entry_type === type)
    if (template) return { template, isRepeat: true }
  }

  return { template: templates[0] ?? null, isRepeat: false }
}

export default async function JournalPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  // The user's own day, not the server's and not a hard-coded zone: near
  // midnight these disagree, and picking the wrong one recommends yesterday's
  // template and counts today's entries against the wrong date.
  const { data: profileData } = await supabase
    .from('profiles')
    .select('timezone')
    .eq('id', user.id)
    .maybeSingle()
  const timezone = (profileData as { timezone?: string | null } | null)?.timezone ?? 'UTC'

  const now = new Date()
  const today = dateInTimezone(now, timezone)
  const todayLabel = formatDateOnly(today, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })

  const [{ data: templates }, { data: entries }, { data: todayEntries }] = await Promise.all([
    supabase
      .from('journal_templates')
      .select('*')
      .or(`user_id.eq.${user.id},is_system.eq.true`)
      .eq('is_active', true)
      .order('sort_order'),
    supabase
      .from('journal_entries')
      .select(
        `
        *,
        journal_templates(*),
        journal_responses(
          value_text,
          value_number,
          value_boolean,
          value_json,
          insight_type,
          topic_tags,
          insight_marked_at,
          insight_is_favorite,
          template_fields(label, field_type, sort_order)
        )
      `
      )
      .eq('user_id', user.id)
      .eq('is_complete', true)
      .order('entry_date', { ascending: false })
      .limit(5),
    supabase
      .from('journal_entries')
      .select('journal_templates(entry_type)')
      .eq('user_id', user.id)
      .eq('is_complete', true)
      .eq('entry_date', today),
  ])

  // Answers to a library prompt start from the Prompts tile, not from a template.
  const activeTemplates = ((templates as JournalTemplate[]) ?? []).filter(
    (template) => template.id !== PROMPT_TEMPLATE_ID
  )
  const completedTypes = new Set(
    ((todayEntries as unknown as TodayEntryTypeRow[] | null) ?? [])
      .map((entry) => entryTypeFromJoin(entry.journal_templates))
      .filter((entryType): entryType is string => Boolean(entryType))
  )
  const recommendation = pickRecommendedTemplate(
    activeTemplates,
    completedTypes,
    hourInTimezone(now, timezone)
  )
  const recommendedTemplate = recommendation.template
  const completedTodayCount = completedTypes.size

  return (
    <div className="min-h-svh bg-background px-4 pb-24 pt-5 sm:px-8 sm:pt-8">
      <div className="mx-auto max-w-4xl space-y-7">
        <PageHeader eyebrow={todayLabel} title="Journal" />

        <div className="space-y-3">
          {recommendedTemplate && (
            <RecommendedReflection
              template={recommendedTemplate}
              isRepeat={recommendation.isRepeat}
              completedToday={completedTodayCount}
            />
          )}
          <JournalSectionNav />
        </div>

        <section aria-labelledby="journal-templates" className="space-y-3">
          <h2 id="journal-templates" className="font-heading text-lg font-semibold tracking-tight">
            Templates
          </h2>
          <TemplatePicker
            templates={activeTemplates}
            recommendedTemplateId={recommendedTemplate?.id ?? null}
          />
        </section>

        <section aria-labelledby="journal-recent" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 id="journal-recent" className="font-heading text-lg font-semibold tracking-tight">
              Recent entries
            </h2>
            <Link
              href="/journal/entries"
              className="rounded-md py-1 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              View all
            </Link>
          </div>
          <EntryTimeline entries={(entries as JournalEntry[]) ?? []} />
        </section>
      </div>
    </div>
  )
}
