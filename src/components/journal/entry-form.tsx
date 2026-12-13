
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { createClient } from '@/lib/supabase/client'
import { dateInTimezone } from '@/lib/dates'
import { DIARY_TEMPLATE_ID } from '@/lib/diary'
import { resolveStreak, streakCelebration, streakMilestoneBonus } from '@/lib/streak'
import { supabaseInsert, supabaseFrom, supabaseUpdateWhere } from '@/lib/supabase/helpers'
import type { Database, Json } from '@/lib/supabase/database.types'
import { useUserStore } from '@/lib/stores/user-store'
import { FieldRenderer } from '@/components/journal/field-renderer'
import { JournalMetricsBlock } from '@/components/journal/JournalMetricsBlock'
import { entryMetricWrites, logMetricValue, type Metric } from '@/lib/metrics'
import { parseDecimal } from '@/lib/decimal'
import { upsertDayPlan } from '@/lib/day-plans'
import { requestNotionSync } from '@/lib/integrations/notion/request-sync'
import { requestCalendarSync } from '@/lib/integrations/google-calendar/request-sync'
import { Button } from '@/components/ui/button'
import { logHabits } from "@/lib/habits";
import { format } from "date-fns";
import {
  JournalTemplate,
  TemplateField,
  XpRule,
  FieldValue,
  ChecklistItem,
  DayPlanBlock,
} from '@/lib/types'
import { cleanLearningDraft, type LearningFieldValue } from '@/lib/learnings'
import { normalizeInsightTags } from '@/lib/insights'
import { calculateEntryBonusXp } from '@/lib/gamification'
import {
  Building2,
  CheckCircle2,
  Flame,
  ListChecks,
  Sparkles,
  X,
} from 'lucide-react'
import { DraftTask } from './TasksInput'
import { JournalDiscardDialog } from './journal-discard-dialog'
import { JournalNavigation } from './journal-navigation'
import {
  advanceJournalStep,
  buildJournalSteps,
  JournalStepProgress,
  isDisplayOnlyJournalField,
  isJournalFieldComplete,
  journalDraftKey,
  journalFieldProblem,
  JournalStepPanel,
  removeStoredJournalDraft,
  restoreJournalDraft,
  serializeJournalDraft,
} from './journal-wizard'

interface EntryFormProps {
  userId: string
  template: JournalTemplate
  fields: TemplateField[]
  existingEntryId?: string
  existingResponses?: Record<string, FieldValue>
  suggestedInsightTags?: string[]
  /**
   * The profile's IANA timezone. Every date key this form writes — the entry
   * date, the same-day bonus lookup, the streak comparison — has to be the
   * user's calendar day. Deriving it from UTC or from the browser instead
   * files a late-evening entry under tomorrow and can break a live streak.
   */
  timezone: string
  /** True when this is the entry onboarding routed the user into. */
  firstEntry?: boolean
  /**
   * The question this entry answers, for templates whose prompt rotates
   * rather than living on a field -- the Daily Reflection. Shown above the
   * fields and kept on screen through every step of the wizard, so
   * the question stays visible while the answer is being written.
   */
  prompt?: string | null
  /**
   * Where the saved screen should lead first, e.g. back to the challenge
   * whose day opened this entry. Replaces the Dashboard button.
   */
  returnTo?: { href: string; label: string } | null
  /**
   * The day an existing entry belongs to (`entry_date`). Metric values are
   * written to this day, not to today, so an entry edited later still files
   * its numbers where it was written. A new entry has none and uses today.
   */
  entryDate?: string
  /**
   * The user's local day, computed on the server from the profile time zone.
   * Only labels the Metrics block; the submit resolves its own day.
   */
  today: string
  /**
   * The user's metrics this template feeds, each with the value it already
   * has on the entry's day. Metrics fed by one of the template's own fields
   * take that field's number; the others get an input in the "Metrics" block.
   */
  linkedMetrics?: { metric: Metric; value: number | null }[]
}

type JournalResponseInsert = Database['public']['Tables']['journal_responses']['Insert']

interface TodayEntryWithTemplate {
  id: string
  template_id: string
  journal_templates: { entry_type: string } | { entry_type: string }[] | null
}

interface ProfileSnapshot {
  total_xp: number
  current_streak: number
  best_streak: number
  last_journal_date: string | null
  streak_freezes: number
}

interface TaskInsertClient {
  from(table: 'tasks'): {
    insert(payload: Array<{
      user_id: string
      entry_id: string
      field_id: string
      title: string
      priority: 'low' | 'medium' | 'high'
      due_date: string | null
    }>): PromiseLike<{ error: unknown }>
  }
}

function isDuplicateTemplateHeading(field: TemplateField, template: JournalTemplate) {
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

function learningValueFromField(value: FieldValue | undefined): LearningFieldValue | null {
  if (!value?.value_json || typeof value.value_json !== 'object' || Array.isArray(value.value_json)) {
    return null
  }

  const candidate = value.value_json as Partial<LearningFieldValue>

  return {
    title: typeof candidate.title === 'string' ? candidate.title : '',
    note: typeof candidate.note === 'string' ? candidate.note : '',
    tags: Array.isArray(candidate.tags)
      ? candidate.tags.filter((tag): tag is string => typeof tag === 'string')
      : [],
    action_text: typeof candidate.action_text === 'string' ? candidate.action_text : null,
  }
}

function createInitialValues(
  fields: TemplateField[],
  existingResponses?: Record<string, FieldValue>
) {
  if (existingResponses) return existingResponses

  const initial: Record<string, FieldValue> = {}

  for (const field of fields) {
    if (isDisplayOnlyJournalField(field)) continue

    const config = field.config as Record<string, unknown>
    initial[field.id] = {
      field_id: field.id,
      value_text: null,
      value_number:
        field.field_type === 'slider'
          ? (config?.min as number) ?? 1
          : null,
      value_boolean: field.field_type === 'checkbox' ? false : null,
      value_json:
        field.field_type === 'checklist'
          ? ((config?.items as string[]) ?? []).map(
              (label: string) => ({ label, checked: false } as ChecklistItem)
            )
          : field.field_type === 'learning'
            ? {
                title: '',
                note: '',
                tags: (config?.defaultTags as string[]) ?? [],
                action_text: null,
              }
            : null,
      insight_type: null,
      topic_tags: [],
      insight_marked_at: null,
      insight_is_favorite: false,
    }
  }

  return initial
}

export function EntryForm({
  userId,
  template,
  fields,
  existingEntryId,
  existingResponses,
  suggestedInsightTags = [],
  timezone,
  firstEntry = false,
  prompt = null,
  returnTo = null,
  entryDate,
  today: serverToday,
  linkedMetrics = [],
}: EntryFormProps) {
  const router = useRouter()
  const supabase = createClient()
  const { addXp, updateStreak, notifyStreakExtended } = useUserStore()

  const initialValues = useMemo(
    () => createInitialValues(fields, existingResponses),
    [existingResponses, fields]
  )
  const initialValuesSnapshot = useRef(JSON.stringify(initialValues))
  const [values, setValues] = useState<Record<string, FieldValue>>(initialValues)
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [xpEarned, setXpEarned] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrorId, setFieldErrorId] = useState<string | null>(null)
  const [activeStep, setActiveStep] = useState(0)
  const [draftReady, setDraftReady] = useState(false)
  const [closeDialogOpen, setCloseDialogOpen] = useState(false)
  // Set once the entry row exists, so a retry after a later step failed
  // updates that entry rather than creating a second one, and files its
  // metrics under the day the entry was saved on even if midnight has passed.
  const savedEntry = useRef<{ id: string; date: string } | null>(null)

  const fieldIds = useMemo(() => new Set(fields.map((field) => field.id)), [fields])
  // A metric whose source field is one of this template's fields is fed by
  // that field; every other linked metric is asked for in the Metrics block.
  const blockMetrics = useMemo(
    () =>
      linkedMetrics.filter(
        ({ metric }) => !(metric.sourceFieldId && fieldIds.has(metric.sourceFieldId))
      ),
    [fieldIds, linkedMetrics]
  )
  const initialMetricInputs = useMemo(
    () =>
      Object.fromEntries(
        blockMetrics.map(({ metric, value }) => [metric.id, value === null ? '' : String(value)])
      ),
    [blockMetrics]
  )
  const initialMetricInputsSnapshot = useRef(JSON.stringify(initialMetricInputs))
  const [metricInputs, setMetricInputs] = useState<Record<string, string>>(initialMetricInputs)

  const previewBonusXp = useMemo(() => {
    try {
      return calculateEntryBonusXp(
        fields.map((f) => ({
          id: f.id,
          field_type: f.field_type,
          xp_rules: (f.xp_rules as XpRule[]) ?? [],
        })),
        values
      )
    } catch (e) {
      console.error('Failed to calculate preview bonus XP', e)
      return 0
    }
  }, [fields, values])

  const requiredFields = useMemo(
    () => fields.filter((field) => field.is_required && !isDisplayOnlyJournalField(field)),
    [fields]
  )
  const completedRequiredFields = requiredFields.filter((field) =>
    isJournalFieldComplete(field, values[field.id])
  ).length
  const visibleFields = fields.filter(
    (field) => !isDuplicateTemplateHeading(field, template)
  )
  const steps = useMemo(
    () => buildJournalSteps(visibleFields),
    [visibleFields]
  )
  const draftStorageKey = useMemo(
    () => journalDraftKey({ userId, templateId: template.id, existingEntryId }),
    [existingEntryId, template.id, userId]
  )
  const dirty =
    JSON.stringify(values) !== initialValuesSnapshot.current ||
    JSON.stringify(metricInputs) !== initialMetricInputsSnapshot.current

  useEffect(() => {
    try {
      const rawDraft = window.sessionStorage.getItem(draftStorageKey)
      const draft = restoreJournalDraft(rawDraft, fields, steps.length)

      if (draft) {
        setValues((currentValues) => ({ ...currentValues, ...draft.values }))
        if (draft.metricInputs) {
          const restored = draft.metricInputs
          setMetricInputs((current) => {
            const next = { ...current }
            for (const metricId of Object.keys(current)) {
              if (metricId in restored) next[metricId] = restored[metricId]
            }
            return next
          })
        }
        setActiveStep(draft.activeStep)
      } else if (rawDraft) {
        window.sessionStorage.removeItem(draftStorageKey)
      }
    } catch {
      // Storage can be unavailable in hardened/private browser contexts.
    } finally {
      setDraftReady(true)
    }
  }, [draftStorageKey, fields, steps.length])

  useEffect(() => {
    if (!draftReady) return

    try {
      if (dirty) {
        window.sessionStorage.setItem(
          draftStorageKey,
          serializeJournalDraft({ activeStep, values, metricInputs })
        )
      } else {
        window.sessionStorage.removeItem(draftStorageKey)
      }
    } catch {
      // Draft persistence is best-effort; the reflection remains in React state.
    }
  }, [activeStep, draftReady, draftStorageKey, dirty, values, metricInputs])

  function clearDraft() {
    try {
      removeStoredJournalDraft(window.sessionStorage, draftStorageKey)
    } catch {
      // Ignore storage access failures while still allowing navigation.
    }
  }

  function updateValue(fieldId: string, value: FieldValue) {
    setValues((prev) => ({ ...prev, [fieldId]: value }))
    if (fieldErrorId === fieldId) setFieldErrorId(null)
    setError(null)
  }

  function updateMetricInput(metricId: string, text: string) {
    setMetricInputs((prev) => ({ ...prev, [metricId]: text }))
    setError(null)
  }

  /** The first field that cannot be saved as it is: a missing required answer or an out-of-range number. */
  function firstProblemField() {
    return fields.find((field) => journalFieldProblem(field, values[field.id]) !== null) ?? null
  }

  function requestClose() {
    if (dirty) {
      setCloseDialogOpen(true)
      return
    }

    router.back()
  }

  function discardDraft() {
    clearDraft()
    setCloseDialogOpen(false)
    router.back()
  }

  function handleNextStep() {
    const advance = advanceJournalStep({
      activeStep,
      steps: steps,
      values,
    })

    if (advance.blockedFieldId) {
      setFieldErrorId(advance.blockedFieldId)
      return
    }

    setFieldErrorId(null)
    setActiveStep(advance.nextStep)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const problemField = firstProblemField()
    if (problemField) {
      const problemStep = steps.findIndex((step) => step.answerField?.id === problemField.id)

      setFieldErrorId(problemField.id)
      if (problemStep >= 0) setActiveStep(problemStep)
      setError(
        isJournalFieldComplete(problemField, values[problemField.id]) || !problemField.is_required
          ? 'Please fix the highlighted answer.'
          : 'Please fill in all required fields.'
      )
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) throw new Error('Not authenticated')

      const bonusXp = calculateEntryBonusXp(
        fields.map((f) => ({
          id: f.id,
          field_type: f.field_type,
          xp_rules: (f.xp_rules as XpRule[]) ?? [],
        })),
        values
      )
      const entryXp = template.xp_reward + bonusXp

      // Resolved once so every write below files under the same calendar day,
      // even if the submission straddles midnight.
      const today = dateInTimezone(new Date(), timezone)

      // 1. Create or update journal entry
      let entryId = existingEntryId ?? savedEntry.current?.id
      const updatingEntry = entryId !== undefined

      if (entryId) {
        // An edit keeps the XP the entry earned when it was first saved: the
        // rewards below are settled only once, for a new entry.
        await supabaseUpdateWhere(supabase, 'journal_entries', {
          is_complete: true,
          updated_at: new Date().toISOString(),
        }, 'id', entryId)
      } else {
        const { data: entry, error: entryError } = await supabaseFrom(supabase, 'journal_entries')
          .insert({
            user_id: user.id,
            template_id: template.id,
            entry_date: today,
            is_complete: true,
            xp_earned: entryXp,
          })
          .select('id')
          .single()

        if (entryError) throw entryError
        entryId = (entry as { id: string }).id
        savedEntry.current = { id: entryId, date: today }
      }

      // 2. Upsert responses
      const fieldById = new Map(fields.map((field) => [field.id, field]))
      const responses: JournalResponseInsert[] = Object.entries(values).map(([fieldId, val]) => {
        const field = fieldById.get(fieldId)
        const legacyLearning =
          field?.field_type === 'learning' ? learningValueFromField(val) : null
        const insightType =
          val.insight_type ?? (legacyLearning?.note.trim() ? 'learning' : null)
        const topicTags = insightType
          ? normalizeInsightTags(val.topic_tags ?? legacyLearning?.tags ?? [])
          : []

        return {
          entry_id: entryId!,
          field_id: fieldId,
          value_text: val.value_text ?? null,
          value_number: val.value_number ?? null,
          value_boolean: val.value_boolean ?? null,
          value_json: (val.value_json ?? null) as Json | null,
          insight_type: insightType,
          topic_tags: topicTags,
          insight_marked_at:
            insightType ? (val.insight_marked_at ?? new Date().toISOString()) : null,
          insight_is_favorite:
            insightType ? (val.insight_is_favorite ?? false) : false,
        }
      })

      // Delete existing responses if editing
      if (updatingEntry) {
        await supabase
          .from('journal_responses')
          .delete()
          .eq('entry_id', entryId!)
      }

      const { error: responseError } = await supabaseInsert(supabase, 'journal_responses', responses)

      if (responseError) throw responseError

      // Sync Learning fields into the Learning Library.
      for (const field of fields) {
        if (field.field_type !== 'learning') continue

        const { error: deleteLearningError } = await supabaseFrom(supabase, 'journal_learnings')
          .delete()
          .eq('user_id', user.id)
          .eq('entry_id', entryId!)
          .eq('field_id', field.id)

        if (deleteLearningError) throw deleteLearningError

        const learningValue = learningValueFromField(values[field.id])
        if (!learningValue) continue

        const cleaned = cleanLearningDraft(learningValue)
        if (!cleaned.title || !cleaned.note) continue

        const { error: learningError } = await supabaseFrom(supabase, 'journal_learnings')
          .insert({
            user_id: user.id,
            entry_id: entryId!,
            field_id: field.id,
            title: cleaned.title,
            note: cleaned.note,
            tags: cleaned.tags,
            source_response_ids: [],
            action_text: cleaned.action_text,
          })

        if (learningError) throw learningError
      }

      // Write the entry's numbers to the metrics it is linked to. The entry
      // and its responses are saved by now, so a failure here stops before the
      // XP and keeps the form: saving again updates this entry and retries.
      const metricFieldValues: Record<string, number | null> = {}
      for (const field of fields) {
        const number = values[field.id]?.value_number ?? null
        // Editing an entry writes a field-fed value only when the number
        // differs from the one loaded with the entry: the day's value may
        // have been corrected on the metric page since, and re-saving the
        // entry must not put the old number back. A new entry, and a retry
        // after a failed write, always write.
        const unchanged =
          existingEntryId !== undefined &&
          number === (existingResponses?.[field.id]?.value_number ?? null)
        metricFieldValues[field.id] = unchanged ? null : number
      }

      // A block input that still holds what it was prefilled with is not a
      // new answer: writing it back would relabel a value logged elsewhere
      // and could overwrite a newer one with the stale prefill. Only inputs
      // whose number changed are written (so 81.6 and 81,6 are equal).
      const changedInputs: Record<string, string> = {}
      for (const [metricId, text] of Object.entries(metricInputs)) {
        if (parseDecimal(text) !== parseDecimal(initialMetricInputs[metricId] ?? '')) {
          changedInputs[metricId] = text
        }
      }

      const metricWrites = entryMetricWrites({
        // A stale source field (not in this template) must not shadow the input.
        linked: linkedMetrics.map(({ metric }) =>
          blockMetrics.some((block) => block.metric.id === metric.id)
            ? { ...metric, sourceFieldId: null }
            : metric
        ),
        fieldValues: metricFieldValues,
        blockValues: changedInputs,
      })

      try {
        await Promise.all(
          metricWrites.map((write) =>
            logMetricValue(supabase, user.id, {
              ...write,
              date: entryDate ?? savedEntry.current?.date ?? today,
              sourceEntryId: entryId!,
            })
          )
        )
      } catch (metricError) {
        console.error('Failed to write metric values:', metricError)
        setError(
          'Your reflection is saved, but a metric value could not be saved. Please try again.'
        )
        // The entry itself is saved, so Notion can already have it.
        requestNotionSync()
        return
      }

      // 2) Find tasks fields and persist their tasks
      const taskInserts: Array<{
        user_id: string
        entry_id: string
        field_id: string
        title: string
        priority: 'low' | 'medium' | 'high'
        due_date: string | null
      }> = []

      for (const field of fields) {
        if (field.field_type !== 'tasks' && field.field_type !== 'habit_tracker') continue

        if (field.field_type === 'habit_tracker') {
          const completedIds = (values[field.id]?.value_json ?? []) as string[]
          if (completedIds.length === 0) continue

          await logHabits(
            supabase,
            user.id,
            entryId!,
            format(new Date(), 'yyyy-MM-dd'),
            completedIds
          )

          continue
        }

        if (field.field_type === 'tasks') {
          const drafts = (values[field.id]?.value_json ?? []) as DraftTask[]
          for (const t of drafts) {
            if (!t.title?.trim()) continue
            taskInserts.push({
              user_id: user.id,
              entry_id: entryId!,
              field_id: field.id,
              title: t.title,
              priority: t.priority,
              due_date: t.due_date,
            })
          }
        }
      }

      if (taskInserts.length > 0) {
        const taskClient = supabase as unknown as TaskInsertClient
        const { error: tasksError } = await taskClient.from('tasks').insert(taskInserts)
        if (tasksError) console.error('Failed to insert tasks:', tasksError)
      }

      // Persist any Day Planner fields
      let savedDayPlan = false
      for (const field of fields) {
        if (field.field_type !== 'day_planner') continue
        const planValue =
          (values[field.id]?.value_json as { plan_date: string; blocks: DayPlanBlock[] } | null) ??
          null
        if (!planValue || !planValue.plan_date || (planValue.blocks?.length ?? 0) === 0) continue

        await upsertDayPlan(supabase, user.id, {
          plan_date: planValue.plan_date,
          blocks: planValue.blocks,
          entry_id: entryId!,
          field_id: field.id,
        })
        savedDayPlan = true
      }
      // The plan is stored now, whatever happens to the rest of the save;
      // Google Calendar follows for an admin who connected it. Never awaited.
      if (savedDayPlan) requestCalendarSync()

      // Every entry is complete from its first save (drafts live in local
      // storage), so an edit has already earned its XP and counted towards
      // the streak. Settling again would pay the XP a second time and count
      // the edit as journaling today, keeping a streak alive without a new
      // entry.
      if (existingEntryId) {
        requestNotionSync()
        clearDraft()
        setSubmitted(true)
        return
      }

      // 3. Record XP event
      let totalXpEarned = entryXp

      // Check for morning+evening same-day bonus
      const { data: todayEntriesData } = await supabase
        .from('journal_entries')
        .select('id, template_id, journal_templates!inner(entry_type)')
        .eq('user_id', user.id)
        .eq('entry_date', today)
        .eq('is_complete', true)

      const todayEntries = (todayEntriesData as unknown as TodayEntryWithTemplate[] | null) ?? []

      if (todayEntries.length > 0) {
        const entryTypes = todayEntries
          .map((entry) => {
            const templateForEntry = Array.isArray(entry.journal_templates)
              ? entry.journal_templates[0]
              : entry.journal_templates

            return templateForEntry?.entry_type
          })
          .filter((entryType): entryType is string => Boolean(entryType))
        const hasMorning = entryTypes.includes('morning')
        const hasEvening = entryTypes.includes('evening')

        if (hasMorning && hasEvening && (template.entry_type === 'morning' || template.entry_type === 'evening')) {
          totalXpEarned += 5
        }
      }

      await supabaseInsert(supabase, 'xp_events', {
        user_id: user.id,
        source_type: 'journal',
        source_id: entryId!,
        xp_amount: totalXpEarned,
        description: `Completed ${template.name}`,
      })

      // 4. Update profile XP
      const { data: profileData } = await supabase
        .from('profiles')
        .select('total_xp, current_streak, best_streak, last_journal_date, streak_freezes')
        .eq('id', user.id)
        .single()

      const profile = profileData as ProfileSnapshot | null

      if (profile) {
        const newTotalXp = profile.total_xp + totalXpEarned

        const transition = resolveStreak({
          today,
          lastJournalDate: profile.last_journal_date,
          currentStreak: profile.current_streak,
          streakFreezes: profile.streak_freezes,
        })
        const newStreak = transition.streak

        if (transition.usedFreeze) {
          await supabaseUpdateWhere(supabase, 'profiles', { streak_freezes: profile.streak_freezes - 1 }, 'id', user.id)
        }

        if (transition.brokenStreak) {
          await supabaseInsert(supabase, 'streak_history', {
            user_id: user.id,
            streak_length: transition.brokenStreak.length,
            started_on: transition.brokenStreak.startedOn,
            ended_on: transition.brokenStreak.endedOn,
            used_freeze: false,
          })
        }

        const streakBonus = streakMilestoneBonus(transition)
        if (streakBonus > 0) {
          await supabaseInsert(supabase, 'xp_events', {
            user_id: user.id,
            source_type: 'streak_bonus',
            source_id: entryId!,
            xp_amount: streakBonus,
            description: `${newStreak}-day streak bonus!`,
          })
        }

        const finalXp = newTotalXp + streakBonus

        await supabaseUpdateWhere(supabase, 'profiles', {
          total_xp: finalXp,
          current_streak: newStreak,
          best_streak: Math.max(profile.best_streak, newStreak),
          last_journal_date: today,
          updated_at: new Date().toISOString(),
        }, 'id', user.id)

        // Update Zustand store
        addXp(totalXpEarned + streakBonus, profile.total_xp)
        updateStreak(newStreak)
        const celebration = streakCelebration(transition, profile.current_streak)
        if (celebration) notifyStreakExtended(celebration)
        setXpEarned(totalXpEarned + streakBonus)
      }

      // Labelled answers go to Notion for an admin who connected it
      // (docs/features/notion-export.md); never awaited.
      requestNotionSync()
      clearDraft()
      setSubmitted(true)
    } catch (err) {
      console.error('Submit error:', err)
      // The database allows one diary entry a day (journal_entries_one_diary_per_day).
      setError(
        (err as { code?: string } | null)?.code === '23505' && template.id === DIARY_TEMPLATE_ID
          ? 'There is already a diary entry for today. Open it from your diary to keep writing.'
          : 'Something went wrong. Please try again.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  // Success screen
  if (submitted) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="mx-auto flex max-w-xl flex-col items-center gap-6 rounded-[2rem] border bg-card p-8 text-center shadow-sm max-md:min-h-svh max-md:justify-center max-md:rounded-none max-md:border-0 sm:p-10"
      >
        <motion.div
          initial={{ scale: 0.92, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', delay: 0.15 }}
          className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary"
        >
          <CheckCircle2 className="size-8" />
        </motion.div>
        <div>
          <h2 className="font-heading text-2xl font-semibold tracking-tight">
            {firstEntry
              ? 'Your first reflection is saved'
              : existingEntryId
                ? 'Changes saved'
                : 'Reflection saved'}
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {firstEntry
              ? "That's the loop: reflect, act, grow. Here's where the rest of it lives."
              : existingEntryId
                ? 'Your journal entry is updated. The XP it earned stays as it was.'
                : "Your journal entry is stored. Take the next useful action when you're ready."}
          </p>
        </div>
        {!existingEntryId && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
            className="rounded-full border bg-background px-4 py-2"
          >
            <span className="text-sm font-semibold text-primary">
              +{xpEarned} XP
            </span>
          </motion.div>
        )}

        {firstEntry && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5 }}
            className="grid w-full gap-2 text-left sm:grid-cols-3"
          >
            {[
              {
                icon: ListChecks,
                title: 'Tasks & habits',
                description: 'Add what you want to keep showing up for.',
              },
              {
                icon: Flame,
                title: 'Come back tomorrow',
                description: 'Journaling daily is what builds your streak.',
              },
              {
                icon: Building2,
                title: 'Your city',
                description: 'XP and coins from today are already waiting there.',
              },
            ].map(({ icon: Icon, title, description }) => (
              <div key={title} className="rounded-xl border bg-muted/30 p-3">
                <Icon className="size-4 text-primary" />
                <p className="mt-2 text-xs font-semibold">{title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {description}
                </p>
              </div>
            ))}
          </motion.div>
        )}

        <div className="flex w-full flex-col gap-3 pt-2 sm:flex-row">
          {firstEntry ? (
            <Button className="w-full" onClick={() => router.push('/dashboard?welcome=1')}>
              See your dashboard
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => router.push('/journal')}>
                Back to Journal
              </Button>
              {returnTo ? (
                <Button onClick={() => router.push(returnTo.href)}>
                  {returnTo.label}
                </Button>
              ) : (
                <Button onClick={() => router.push('/dashboard')}>
                  Dashboard
                </Button>
              )}
            </>
          )}
        </div>
      </motion.div>
    )
  }

  return (
    <>
      <form
        onSubmit={handleSubmit}
        className="space-y-5 max-md:flex max-md:min-h-svh max-md:flex-col max-md:space-y-0"
      >
        <header className="sticky top-0 z-40 border-b bg-background/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur md:hidden">
          <div className="flex items-center justify-between gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={requestClose}
              aria-label="Close reflection"
              className="-ml-2 rounded-full"
            >
              <X className="size-5" />
            </Button>
            <div className="min-w-0 text-center">
              <p className="truncate text-sm font-semibold">{template.name}</p>
              <p className="text-xs text-muted-foreground">
                Step {Math.min(activeStep + 1, Math.max(steps.length, 1))} of{' '}
                {Math.max(steps.length, 1)}
              </p>
            </div>
            <span className="min-w-11 text-right text-xs font-semibold text-primary">
              +{template.xp_reward} XP
            </span>
          </div>
          <JournalStepProgress activeStep={activeStep} stepCount={steps.length} />
        </header>

        <section className="hidden overflow-hidden rounded-[2rem] border bg-card shadow-sm md:block">
          <div className="relative p-5 sm:p-7">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-primary/8 to-transparent" />
            <div className="relative space-y-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-3xl">
                  {template.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                    Reflection ritual
                  </p>
                  <h1 className="mt-1 font-heading text-2xl font-semibold tracking-tight">
                    {template.name}
                  </h1>
                  {template.description && (
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                      {template.description}
                    </p>
                  )}
                </div>
                <span className="w-fit rounded-full border bg-background/80 px-3 py-1 text-xs font-medium text-muted-foreground">
                  +{template.xp_reward} XP
                </span>
              </div>

              {/* The step counter the phone header carries, in the shape of
                  this card. The required-field meter it replaces counted
                  fields that are no longer all on screen at once. */}
              <div className="rounded-2xl border bg-background/70 p-3">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-medium text-muted-foreground">
                    Step {Math.min(activeStep + 1, Math.max(steps.length, 1))} of{' '}
                    {Math.max(steps.length, 1)}
                  </span>
                  <span className="font-semibold text-primary">
                    {requiredFields.length > 0
                      ? `${completedRequiredFields}/${requiredFields.length} required`
                      : 'Optional reflection'}
                  </span>
                </div>
                <JournalStepProgress activeStep={activeStep} stepCount={steps.length} />
              </div>
            </div>
          </div>
        </section>

        <main className="flex-1 overflow-y-auto px-5 pb-8 pt-6 md:space-y-4 md:overflow-visible md:p-0">
          {prompt && (
            <div className="mb-4 rounded-[1.5rem] border border-primary/20 bg-primary/5 p-4 sm:p-5 md:mb-0">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                Today&apos;s question
              </p>
              <p className="mt-2 text-balance text-base leading-7 sm:text-[0.95rem] sm:leading-6">
                {prompt}
              </p>
            </div>
          )}

          {steps.map((step, stepIndex) => (
            <JournalStepPanel
              key={step.id}
              active={stepIndex === activeStep}
            >
              {step.fields.map((field, fieldIndex) => (
                <motion.div
                  key={field.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: fieldIndex * 0.04 }}
                >
                  <FieldRenderer
                    field={field}
                    value={
                      values[field.id] ?? {
                        field_id: field.id,
                        value_text: null,
                        value_number: null,
                        value_boolean: null,
                        value_json: null,
                      }
                    }
                    onChange={(val) => updateValue(field.id, val)}
                    disabled={false}
                    suggestedInsightTags={suggestedInsightTags}
                  />
                  {fieldErrorId === field.id && (
                    <p
                      role="alert"
                      className="mt-3 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive"
                    >
                      {journalFieldProblem(field, values[field.id]) ??
                        'This prompt is required before you continue.'}
                    </p>
                  )}
                </motion.div>
              ))}
            </JournalStepPanel>
          ))}

          {/* The Metrics block belongs to the final step, below its fields. */}
          {blockMetrics.length > 0 && (
            <JournalStepPanel active={activeStep >= steps.length - 1}>
              <JournalMetricsBlock
                metrics={blockMetrics}
                values={metricInputs}
                onChange={updateMetricInput}
                entryDate={entryDate ?? serverToday}
                today={serverToday}
              />
            </JournalStepPanel>
          )}

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive md:mt-0"
            >
              {error}
            </p>
          )}

          {previewBonusXp > 0 && (
            <div className="hidden items-center gap-2 rounded-2xl border bg-primary/5 p-3 text-sm md:flex">
              <Sparkles className="size-4 text-primary" />
              <span className="font-medium text-primary">
                +{previewBonusXp} bonus XP is ready when you save this reflection.
              </span>
            </div>
          )}
        </main>

        <div className="sticky bottom-0 z-40 border-t bg-background/95 p-3 pb-[calc(var(--safe-area-bottom)+0.75rem)] shadow-[0_-12px_32px_-24px_rgba(0,0,0,0.45)] backdrop-blur md:hidden">
          <JournalNavigation
            activeStep={activeStep}
            stepCount={steps.length}
            submitting={submitting}
            onBack={() => {
                setFieldErrorId(null)
                setActiveStep((current) => Math.max(current - 1, 0))
            }}
            onNext={handleNextStep}
          />
        </div>

        <div className="sticky bottom-[calc(var(--safe-area-bottom)+0.75rem)] z-40 hidden rounded-2xl border bg-background/95 p-3 shadow-lg backdrop-blur md:block">
          <div className="flex items-stretch gap-3">
            <Button
              type="button"
              variant="ghost"
              onClick={() => router.back()}
              className="h-auto min-h-14 rounded-xl px-4 py-3.5 text-[0.95rem] sm:min-h-12 sm:py-2.5"
            >
              Cancel
            </Button>
            {/* The same Back/Next/Save the phone gets: one step is on screen
                here too, so the page needs a way through them. */}
            <div className="min-w-0 flex-1">
              <JournalNavigation
                activeStep={activeStep}
                stepCount={steps.length}
                submitting={submitting}
                onBack={() => {
                  setFieldErrorId(null)
                  setActiveStep((current) => Math.max(current - 1, 0))
                }}
                onNext={handleNextStep}
              />
            </div>
          </div>
        </div>
      </form>

      <JournalDiscardDialog
        open={closeDialogOpen}
        onOpenChange={setCloseDialogOpen}
        onDiscard={discardDraft}
      />
    </>
  )
}
