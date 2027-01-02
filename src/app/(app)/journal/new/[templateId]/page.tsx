// src/app/journal/new/[templateId]/page.tsx

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { entryEditPath } from '@/lib/journal-entry'
import { EntryForm } from '@/components/journal/entry-form'
import { JournalTemplate, TemplateField } from '@/lib/types'
import type { Database } from '@/lib/supabase/database.types'
import { fetchInsightTagSuggestions } from '@/lib/insights'
import { findReflectionPrompt } from '@/lib/daily-reflection'
import { fetchChallengeContext } from '@/lib/challenge-context'
import { dateInTimezone, tomorrowInTimezone } from '@/lib/dates'
import { fetchJournalMetrics } from '@/lib/metrics'
import { normalizeRitualSettings } from '@/lib/rituals'
import { isPlanDateStarted } from '@/lib/day-plans'
import { CHALLENGE_REFLECTION_TEMPLATE_ID } from '@/lib/challenge-rules'
import type { SupabaseClient } from '@supabase/supabase-js'
import { DIARY_PATH, DIARY_TEMPLATE_ID, findDiaryEntryForDay } from '@/lib/diary'
import { promptCategory, promptCategoryPath, PROMPT_TEMPLATE_ID, PROMPTS_PATH } from '@/lib/prompts/categories'
import { findLibraryPrompt } from '@/lib/prompts/library'

interface PageProps {
  params: Promise<{ templateId: string }>
  searchParams: Promise<{ firstEntry?: string; prompt?: string; challenge?: string }>
}

export default async function NewEntryPage({ params, searchParams }: PageProps) {
  const { templateId } = await params
  const { firstEntry, prompt, challenge: challengeParam } = await searchParams
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  // The Journal Prompt template is only a frame for a question from the
  // prompt library; without one, choose it there.
  const libraryPrompt = templateId === PROMPT_TEMPLATE_ID ? findLibraryPrompt(prompt) : null
  if (templateId === PROMPT_TEMPLATE_ID && !libraryPrompt) redirect(PROMPTS_PATH)
  const libraryCategory = libraryPrompt ? promptCategory(libraryPrompt.category) : null

  // Fetch template
  const { data } = await supabase
    .from('journal_templates')
    .select('*')
    .eq('id', templateId)
    .single()
  const template = data as Database['public']['Tables']['journal_templates']['Row'] | null

  if (!template) redirect('/journal')

  // Verify access: system template or user's own
  if (!template.is_system && template.user_id !== user.id) {
    redirect('/journal')
  }

  const [{ data: fields }, suggestedInsightTags, { data: profileData }, challenge] = await Promise.all([
    supabase
      .from('template_fields')
      .select('*')
      .eq('template_id', templateId)
      .order('sort_order'),
    fetchInsightTagSuggestions(supabase, user.id),
    supabase.from('profiles').select('timezone').eq('id', user.id).maybeSingle(),
    // Opened from a challenge day: show that day's question on a reflection
    // day and lead back to the challenge once saved.
    fetchChallengeContext(supabase as unknown as SupabaseClient, user.id, challengeParam),
  ])
  const challengePrompt =
    challenge?.day?.completion_type === 'reflection' && templateId === CHALLENGE_REFLECTION_TEMPLATE_ID
      ? challenge.day.reflection_prompt
      : null
  const timezone = (profileData as { timezone?: string | null } | null)?.timezone ?? 'UTC'
  const templateFields = (fields as TemplateField[]) ?? []
  const today = dateInTimezone(new Date(), timezone)

  // A new Evening Review ends on the recap of the day, which leads to
  // planning tomorrow unless the Daily Plan ritual is switched off.
  const { data: ritualRows } = await supabase.from('ritual_settings').select('*')
  const rituals = normalizeRitualSettings(ritualRows)
  const isEveningReview = rituals.evening_review.templateId === templateId
  let nextAction: { href: string; label: string } | null = null
  // The planner suggests today's open priorities only for a day without a plan.
  let carriesOver = false
  if (isEveningReview && rituals.daily_plan.enabled) {
    const tomorrowPlanned = await isPlanDateStarted(
      supabase as unknown as SupabaseClient,
      user.id,
      tomorrowInTimezone(timezone)
    ).catch(() => null)
    carriesOver = tomorrowPlanned === false
    nextAction = {
      href: '/plan?day=tomorrow',
      label: tomorrowPlanned ? "Open tomorrow's plan" : 'Plan tomorrow',
    }
  }

  // One diary entry a day: opening the Diary again continues today's.
  const isDiary = templateId === DIARY_TEMPLATE_ID
  if (isDiary) {
    const existing = await findDiaryEntryForDay(supabase as unknown as SupabaseClient, user.id, today)
    if (existing) redirect(entryEditPath(existing))
  }

  // The metrics this template asks for, with today's value in the user's time
  // zone. Journaling must work without them, so a failed read shows none.
  const linkedMetrics = await fetchJournalMetrics(
    supabase,
    user.id,
    templateId,
    templateFields.map((field) => field.id),
    today
  ).catch((error) => {
    console.error('Failed to load linked metrics:', error)
    return []
  })

  return (
    <EntryForm
      userId={user.id}
      template={template as JournalTemplate}
      fields={templateFields}
      suggestedInsightTags={suggestedInsightTags}
      timezone={timezone}
      today={today}
      linkedMetrics={linkedMetrics}
      firstEntry={firstEntry === '1'}
      prompt={challengePrompt ?? findReflectionPrompt(prompt)?.text ?? null}
      question={
        libraryPrompt && libraryCategory
          ? { text: libraryPrompt.text, topic: libraryCategory.title }
          : null
      }
      nextAction={nextAction}
      eveningRecap={isEveningReview ? { carriesOver } : null}
      returnTo={
        challenge
          ? { href: `/challenges/${challenge.templateId}`, label: 'Back to the challenge' }
          : isDiary
            ? { href: DIARY_PATH, label: 'Open your diary' }
            : libraryCategory
              ? { href: promptCategoryPath(libraryCategory), label: 'More prompts' }
              : null
      }
    />
  )
}
