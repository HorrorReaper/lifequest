
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { createClient } from '@/lib/supabase/client'
import { dateInTimezone, formatDateOnly } from '@/lib/dates'
import { DIARY_TEMPLATE_ID } from '@/lib/diary'
import { resolveStreak, streakCelebration, streakMilestoneBonus } from '@/lib/streak'
import { supabaseInsert, supabaseFrom, supabaseUpdateWhere } from '@/lib/supabase/helpers'
import type { Database, Json } from '@/lib/supabase/database.types'
import { useUserStore } from '@/lib/stores/user-store'
import { FieldRenderer } from '@/components/journal/field-renderer'
import { cn } from '@/lib/utils'
import { JournalMetricsBlock } from '@/components/journal/JournalMetricsBlock'
import { entryMetricWrites, logMetricValue, type Metric } from '@/lib/metrics'
import { parseDecimal } from '@/lib/decimal'
import { upsertDayPlan } from '@/lib/day-plans'
import { requestNotionSync } from '@/lib/integrations/notion/request-sync'
import { requestCalendarSync } from '@/lib/integrations/google-calendar/request-sync'
import { Button } from '@/components/ui/button'
import { StepFlowShell } from '@/components/ui/step-flow-shell'
import { logHabits } from "@/lib/habits";
import {
  JournalTemplate,
  TemplateField,
  XpRule,
  FieldValue,
  ChecklistItem,
  DayPlanBlock,
} from '@/lib/types'
import { cleanLearningDraft, type LearningFieldValue } from '@/lib/learnings'
import {
  fieldDefaultInsightType,
  isInsightDefaultFieldType,
  normalizeInsightTags,
} from '@/lib/insights'
import { calculateEntryBonusXp } from '@/lib/gamification'
import { fetchEveningRecap, tomorrowWords, type EveningRecap } from '@/lib/evening-recap'
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Sparkles,
} from 'lucide-react'
import { DraftTask } from './TasksInput'
import { PromptPicker } from '@/components/prompts/PromptPicker'
import { appendPrompt } from '@/lib/prompts/categories'
import { JournalDiscardDialog } from './journal-discard-dialog'
import { EveningRecapPage } from './EveningRecapPage'
import { JournalComplete } from './journal-complete'
import {
  advanceJournalStep,
  buildJournalSteps,
  isDisplayOnlyJournalField,
  isJournalFieldComplete,
  journalAnswerHint,
  journalDraftKey,
  journalFieldProblem,
  JournalStepPanel,
  removeStoredJournalDraft,
  restoreJournalDraft,
  serializeJournalDraft,
} from './journal-wizard'

/** Display-only fields that read as a section title, shown above a step's question. */
const LIFTED_FIELD_TYPES = new Set<TemplateField['field_type']>(['heading', 'divider'])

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
   * The prompt-library question this entry answers. It takes the place of
   * the answer field's label as the heading and is saved with a new entry,
   * so an old answer always shows the question it was written for.
   */
  question?: { text: string; topic: string } | null
  /**
   * Where the saved screen should lead first, e.g. back to the challenge
   * whose day opened this entry. Replaces the Dashboard button.
   */
  returnTo?: { href: string; label: string } | null
  /** Shown first on the completion page after a new entry; see JournalComplete. */
  nextAction?: { href: string; label: string } | null
  /**
   * Set for the Evening Review: a new entry ends on the recap of the day
   * (EveningRecapPage) instead of the plain completion page. `carriesOver`
   * says whether the planner will still suggest today's open priorities for
   * tomorrow, so the recap only promises what happens.
   */
  eveningRecap?: { carriesOver: boolean } | null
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

/** The habits checked in any habit field, each once and in a stable order. */
function completedHabitIds(fields: TemplateField[], values: Record<string, FieldValue>) {
  const ids = fields
    .filter((field) => field.field_type === 'habit_tracker')
    .flatMap((field) => (values[field.id]?.value_json ?? []) as string[])
  return [...new Set(ids)].sort()
}

function taskDraftIds(fields: TemplateField[], values?: Record<string, FieldValue>) {
  return fields
    .filter((field) => field.field_type === 'tasks')
    .flatMap((field) => (values?.[field.id]?.value_json ?? []) as DraftTask[])
    .map((task) => task.tempId)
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
      value_number: null,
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
      insight_type: fieldDefaultInsightType(field),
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
  question = null,
  returnTo = null,
  nextAction = null,
  eveningRecap = null,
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
  const [recap, setRecap] = useState<EveningRecap | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrorId, setFieldErrorId] = useState<string | null>(null)
  const [activeStep, setActiveStep] = useState(0)
  const [draftReady, setDraftReady] = useState(false)
  const [closeDialogOpen, setCloseDialogOpen] = useState(false)
  // Set once the entry row exists, so a retry after a later step failed
  // updates that entry rather than creating a second one, and files its
  // metrics under the day the entry was saved on even if midnight has passed.
  const savedEntry = useRef<{ id: string; date: string } | null>(null)
  // Drafts that already became tasks: those stored with an edited entry, and
  // those of an earlier attempt to save this form. They are not created again.
  const [createdTaskIds] = useState(
    () => new Set(existingEntryId ? taskDraftIds(fields, existingResponses) : [])
  )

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

  const visibleFields = fields.filter(
    (field) => !isDuplicateTemplateHeading(field, template)
  )
  const steps = useMemo(
    () => buildJournalSteps(visibleFields),
    [visibleFields]
  )
  const questionText = question?.text ?? null
  const draftStorageKey = useMemo(
    () =>
      journalDraftKey({
        userId,
        // Every library prompt has a draft of its own.
        templateId: questionText ? `${template.id}:${questionText}` : template.id,
        existingEntryId,
      }),
    [existingEntryId, questionText, template.id, userId]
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

  /** "Need a prompt?": adds the prompt under what is written, ready to be answered. */
  function insertPrompt(field: TemplateField, text: string) {
    const value = values[field.id]
    if (!value) return
    const next = appendPrompt(value.value_text ?? '', text, field.field_type === 'markdown')
    const maxLength = Number((field.config as Record<string, unknown> | null)?.maxLength) || Infinity
    if (next.length > maxLength) {
      setError('There is no room left for a prompt in this entry.')
      return
    }
    updateValue(field.id, { ...value, value_text: next })
  }

  function updateMetricInput(metricId: string, text: string) {
    setMetricInputs((prev) => ({ ...prev, [metricId]: text }))
    setError(null)
  }

  /** The first field that cannot be saved as it is: a missing required answer or an out-of-range number. */
  function firstProblemField() {
    return fields.find((field) => journalFieldProblem(field, values[field.id]) !== null) ?? null
  }

  // Not router.back(): a reflection opened straight from a push notification
  // has no history to go back to.
  function leave() {
    router.push(returnTo?.href ?? '/journal')
  }

  function requestClose() {
    if (dirty) {
      setCloseDialogOpen(true)
      return
    }

    leave()
  }

  function discardDraft() {
    clearDraft()
    setCloseDialogOpen(false)
    leave()
  }

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' })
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
    if (advance.nextStep !== activeStep) {
      setActiveStep(advance.nextStep)
      scrollToTop()
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const problemField = firstProblemField()
    if (problemField) {
      const problemStep = steps.findIndex((step) => step.answerField?.id === problemField.id)

      setFieldErrorId(problemField.id)
      if (problemStep >= 0 && problemStep !== activeStep) {
        setActiveStep(problemStep)
        scrollToTop()
      }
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
            ...(questionText ? { prompt_text: questionText } : {}),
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
        // An empty text answer is never stored as an insight, whether its
        // type came from the field's default or was set before the text
        // was cleared.
        const emptyTextAnswer =
          field !== undefined &&
          isInsightDefaultFieldType(field.field_type) &&
          !val.value_text?.trim()
        const insightType = emptyTextAnswer
          ? null
          : val.insight_type ?? (legacyLearning?.note.trim() ? 'learning' : null)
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

      // Habits belong to the day of the entry. All habit fields are logged
      // together: logHabits unchecks what this entry logged and no longer
      // lists, so one field at a time would undo the one before. An edit that
      // leaves the selection alone writes nothing, because a habit may have
      // been corrected on the habits page since.
      const habitIds = completedHabitIds(fields, values)
      const habitsChanged =
        !existingEntryId ||
        JSON.stringify(habitIds) !==
          JSON.stringify(completedHabitIds(fields, existingResponses ?? {}))
      // Without a selection there is only something to do for a stored entry.
      if (habitsChanged && (habitIds.length > 0 || updatingEntry)) {
        await logHabits(
          supabase,
          user.id,
          entryId!,
          entryDate ?? savedEntry.current?.date ?? today,
          habitIds
        )
      }

      // 2) Find tasks fields and persist their tasks
      const newTaskIds: string[] = []
      const taskInserts: Array<{
        user_id: string
        entry_id: string
        field_id: string
        title: string
        priority: 'low' | 'medium' | 'high'
        due_date: string | null
      }> = []

      for (const field of fields) {
        if (field.field_type !== 'tasks') continue

        const drafts = (values[field.id]?.value_json ?? []) as DraftTask[]
        for (const t of drafts) {
          if (!t.title?.trim() || createdTaskIds.has(t.tempId)) continue
          newTaskIds.push(t.tempId)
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

      if (taskInserts.length > 0) {
        const taskClient = supabase as unknown as TaskInsertClient
        const { error: tasksError } = await taskClient.from('tasks').insert(taskInserts)
        if (tasksError) console.error('Failed to insert tasks:', tasksError)
        else newTaskIds.forEach((id) => createdTaskIds.add(id))
      }

      // Persist any Day Planner fields
      let savedDayPlan = false
      for (const field of fields) {
        if (field.field_type !== 'day_planner') continue
        const planValue =
          (values[field.id]?.value_json as { plan_date: string; blocks: DayPlanBlock[] } | null) ??
          null
        if (!planValue || !planValue.plan_date || (planValue.blocks?.length ?? 0) === 0) continue
        // The day may have been replanned in the planner since this entry was
        // written: an edit that did not touch the plan must not put it back.
        if (
          existingEntryId &&
          JSON.stringify(planValue) ===
            JSON.stringify(existingResponses?.[field.id]?.value_json ?? null)
        ) {
          continue
        }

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

        // Read once everything this review checked off is stored, and before
        // the celebrations below open on top of the page it belongs to.
        // Onboarding's first entry keeps its own page.
        if (eveningRecap && !firstEntry) {
          setRecap(
            await fetchEveningRecap(supabase, user.id, {
              today: savedEntry.current?.date ?? today,
              timezone,
              carriesOver: eveningRecap.carriesOver,
              streak: newStreak,
              tomorrow: tomorrowWords(fields, values),
            })
          )
        }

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

  const stepCount = Math.max(steps.length, 1)
  const stepNumber = Math.min(activeStep + 1, stepCount)
  const isFinalStep = activeStep >= stepCount - 1
  // The Metrics block belongs to the final step; the error and the bonus note
  // show on every step. The area below the steps only takes space when one of
  // them is there.
  const showMetricsBlock = blockMetrics.length > 0 && activeStep >= steps.length - 1
  const showStepExtras = showMetricsBlock || Boolean(error) || previewBonusXp > 0
  const dateLabel = formatDateOnly(entryDate ?? serverToday, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })

  function goBack() {
    setFieldErrorId(null)
    if (activeStep > 0) {
      setActiveStep(activeStep - 1)
      scrollToTop()
    }
  }

  // Success screen
  if (submitted && recap) {
    return (
      <EveningRecapPage
        recap={recap}
        templateName={template.name}
        xpEarned={xpEarned}
        nextAction={nextAction}
        returnTo={returnTo}
      />
    )
  }
  if (submitted) {
    return (
      <StepFlowShell
        icon={template.icon}
        title={template.name}
        subtitle={dateLabel}
        closeLabel="Close reflection"
        onClose={() => router.push(returnTo?.href ?? '/journal')}
        stepCount={stepCount}
        activeStep={stepCount - 1}
        hideProgress
      >
        <JournalComplete
          icon={template.icon}
          templateName={template.name}
          xpEarned={xpEarned}
          mode={firstEntry ? 'first' : existingEntryId ? 'edit' : 'new'}
          returnTo={returnTo}
          nextAction={nextAction}
        />
      </StepFlowShell>
    )
  }

  return (
    <>
      <form onSubmit={handleSubmit}>
        <StepFlowShell
          icon={template.icon}
          title={template.name}
          // An edit earns no XP, so its header leaves the reward out.
          subtitle={
            existingEntryId
              ? `Reflection · ${dateLabel}`
              : `Reflection · +${template.xp_reward} XP · ${dateLabel}`
          }
          status={
            <span role="status" className="text-right text-sm font-medium text-muted-foreground">
              Step {stepNumber} of {stepCount}
            </span>
          }
          closeLabel="Close reflection"
          onClose={requestClose}
          stepCount={stepCount}
          activeStep={activeStep}
          footer={
            <>
              <Button
                type="button"
                variant="ghost"
                size="lg"
                onClick={activeStep === 0 ? requestClose : goBack}
                disabled={submitting}
              >
                <ArrowLeft className="mr-1.5 size-4" />
                {activeStep === 0 ? 'Journal' : 'Back'}
              </Button>
              {/* Separate keys, so these are two elements, never one <button> whose
                  type flips. With one, tapping Next on the second-to-last step
                  re-rendered it as type="submit" before the browser ran the tap's
                  default action, and that same tap saved the entry instead of
                  showing the last step. */}
              {isFinalStep ? (
                <Button key="save" type="submit" size="lg" className="h-12" disabled={submitting}>
                  <BookOpenCheck className="mr-1.5 size-4" />
                  {submitting ? 'Saving…' : 'Save Reflection'}
                </Button>
              ) : (
                <Button
                  key="next"
                  type="button"
                  size="lg"
                  className="h-12"
                  onClick={handleNextStep}
                  disabled={submitting}
                >
                  Next
                  <ArrowRight className="ml-1.5 size-4" />
                </Button>
              )}
            </>
          }
        >
          {steps.map((step, stepIndex) => {
            const headingId = `journal-step-${step.id}`
            const answer = step.answerField
            const hint = answer ? journalAnswerHint(answer) : null
            const answerIndex = answer ? step.fields.findIndex((field) => field.id === answer.id) : -1
            const liftedFields =
              answerIndex > 0
                ? step.fields.slice(0, answerIndex).filter((field) => LIFTED_FIELD_TYPES.has(field.field_type))
                : []
            // Offered where people write freely; every other journal asks its
            // own questions.
            const offersPrompts =
              answer !== null &&
              (answer.field_type === 'textarea' || answer.field_type === 'markdown') &&
              !prompt &&
              !question &&
              (template.id === DIARY_TEMPLATE_ID || template.entry_type === 'free_write')
            const columnFields = step.fields.filter((field) => !liftedFields.includes(field))
            const fieldValue = (fieldId: string): FieldValue =>
              values[fieldId] ?? {
                field_id: fieldId,
                value_text: null,
                value_number: null,
                value_boolean: null,
                value_json: null,
              }

            return (
              <JournalStepPanel key={step.id} active={stepIndex === activeStep}>
                <div
                  id={`${headingId}-group`}
                  aria-labelledby={answer ? headingId : undefined}
                  role="group"
                  className="space-y-4"
                >
                  {(liftedFields.length > 0 || prompt || answer) && (
                    <div className="mb-7 max-w-2xl">
                      {liftedFields.length > 0 && (
                        <div className="mb-4 space-y-3">
                          {liftedFields.map((field) => (
                            <FieldRenderer
                              key={field.id}
                              field={field}
                              value={fieldValue(field.id)}
                              onChange={(val) => updateValue(field.id, val)}
                              disabled={false}
                              suggestedInsightTags={suggestedInsightTags}
                            />
                          ))}
                        </div>
                      )}
                      {prompt && (
                        <p className="mb-2 text-sm leading-6 text-muted-foreground">
                          <span className="mr-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                            Today&apos;s question
                          </span>
                          {prompt}
                        </p>
                      )}
                      {answer && question && (
                        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                          {question.topic}
                        </p>
                      )}
                      {answer && (
                        <h1
                          id={headingId}
                          className="text-[1.75rem] leading-tight font-semibold tracking-tight sm:text-[2rem]"
                        >
                          {question?.text ?? answer.label}
                        </h1>
                      )}
                      {offersPrompts && (
                        <div className="mt-4">
                          <PromptPicker
                            onPick={(text) => insertPrompt(answer, text)}
                            writingField={() =>
                              document.getElementById(`${headingId}-group`)?.querySelector('textarea')
                            }
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mx-auto max-w-2xl space-y-4">
                    {columnFields.map((field, fieldIndex) => (
                      <motion.div
                        key={field.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: fieldIndex * 0.04 }}
                      >
                        <FieldRenderer
                          field={field}
                          value={fieldValue(field.id)}
                          onChange={(val) => updateValue(field.id, val)}
                          disabled={false}
                          suggestedInsightTags={suggestedInsightTags}
                          labelPlacement={field.id === answer?.id ? 'external' : 'inline'}
                        />
                        {field.id === answer?.id && hint && (
                          <p className="mt-3 text-sm text-muted-foreground">{hint}</p>
                        )}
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
                  </div>
                </div>
              </JournalStepPanel>
            )
          })}

          <div
            data-testid="journal-step-extras"
            className={cn('mx-auto max-w-2xl space-y-4', showStepExtras && 'mt-6')}
          >
            {/* The Metrics block belongs to the final step, below its fields. */}
            {blockMetrics.length > 0 && (
              <JournalStepPanel active={showMetricsBlock}>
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
                className="rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {error}
              </p>
            )}

            {previewBonusXp > 0 && (
              <div className="flex items-center gap-2 rounded-2xl border bg-primary/5 p-3 text-sm">
                <Sparkles className="size-4 text-primary" />
                <span className="font-medium text-primary">
                  +{previewBonusXp} bonus XP is ready when you save this reflection.
                </span>
              </div>
            )}
          </div>
        </StepFlowShell>
      </form>

      <JournalDiscardDialog
        open={closeDialogOpen}
        onOpenChange={setCloseDialogOpen}
        onDiscard={discardDraft}
      />
    </>
  )
}
