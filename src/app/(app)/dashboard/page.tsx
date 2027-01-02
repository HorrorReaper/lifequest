import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { addDays, dateInTimezone, tomorrowInTimezone, weekStart } from '@/lib/dates'
import type { Database } from '@/lib/supabase/database.types'
import { DashboardGreeting } from '@/components/dashboard/DashboardGreeting'
import { TrailPageSpine } from '@/components/dashboard/TrailPageSpine'
import { TodayPlanSection } from '@/components/dashboard/TodayPlanSection'
import { NextUpCard } from '@/components/dashboard/NextUpCard'
import { ReminderOfferCard } from '@/components/dashboard/ReminderOfferCard'
import { FeedbackDialog } from '@/components/feedback/FeedbackDialog'
import { isPlanDateStarted, plannedTaskIds } from '@/lib/day-plans'
import { HabitsSection } from '@/components/dashboard/HabitsSection'
import { TasksSection } from '@/components/dashboard/TasksSection'
import {
  buildDashboardHabits,
  completedHabitIdsFor,
  habitStreakWindowStart,
  type HabitLogRow,
  type HabitRow,
} from '@/lib/dashboard-habits'
import {
  DASHBOARD_TASK_FETCH_LIMIT,
  partitionDashboardTasks,
  type TaskRow,
} from '@/lib/dashboard-tasks'
import { QuestDashboardWidget } from '@/components/quests/QuestDashboardWidget'
import { fetchQuestPageData } from '@/lib/quests'
import { fetchChallengePrograms, syncChallengeProgress } from '@/lib/challenge-programs'
import {
  CHALLENGE_FALLBACK_TIMEZONE,
  challengeCelebrationsFrom,
  getChallengeView,
} from '@/lib/challenges'
import { ChallengeCompletionNotifier } from '@/components/challenges/ChallengeCompletionNotifier'
import { ChallengeDashboardCard } from '@/components/challenges/ChallengeDashboardCard'
import type { DayPlanBlock } from '@/lib/types'
import { calculateRoutineProgress, fetchRoutines } from '@/lib/routines'
import { RoutinesDashboardWidget } from '@/components/dashboard/RoutinesDashboardWidget'
import { GoalsDashboardWidget } from '@/components/dashboard/GoalsDashboardWidget'
import { fetchGoals } from '@/lib/goals'
import { fetchAvatarState } from '@/lib/avatar'
import { showAdminUi } from '@/lib/admin'
import { fetchDashboardLearnings } from '@/lib/dashboard-learnings'
import { AdminLearningWidget } from '@/components/dashboard/AdminLearningWidget'
import { parseTodayPlanNotes, PRIORITY_LABELS } from '@/lib/today-plan'
import { heroSceneFor } from '@/lib/hero-scene'
import { plannedTaskProgress, type PlannedReflection } from '@/lib/dashboard-plan'
import { dayProgress } from '@/lib/day-progress'
import { FirstRunWelcome } from '@/components/dashboard/FirstRunWelcome'
import { StreakGoalRow } from '@/components/streak/StreakGoalRow'
import { fetchStreakGoal } from '@/lib/personalization'
import { streakFromProfile } from '@/lib/streak'
import { DailyPlanPrompt } from '@/components/dashboard/DailyPlanPrompt'
import { EveningReviewPrompt } from '@/components/dashboard/EveningReviewPrompt'
import { WeeklyReviewPrompt } from '@/components/dashboard/WeeklyReviewPrompt'
import { WeeklyPlanPrompt } from '@/components/dashboard/WeeklyPlanPrompt'
import { ThisWeekSection } from '@/components/dashboard/ThisWeekSection'
import { WhenReadySection } from '@/components/dashboard/WhenReadySection'
import { fetchWeeklyPlan, weeklyPlanHref } from '@/lib/weekly-plan'
import { plannedWeekStart, weeklyEntryExists, weeklyPlanExists } from '@/lib/weekly-rituals'
import {
  fillName,
  isDailyPlanWindow,
  isRitualWindow,
  normalizeRitualSettings,
  ritualDismissKey,
  scheduledReminders,
  type RitualSetting,
} from '@/lib/rituals'
import { MetricDashboardWidget } from '@/components/dashboard/MetricDashboardWidget'
import { ScorecardSection } from '@/components/dashboard/ScorecardSection'
import { ReflectionSection } from '@/components/dashboard/ReflectionSection'
import {
  DAILY_REFLECTION_TEMPLATE_ID,
  reflectionPromptForDate,
} from '@/lib/daily-reflection'
import { buildScorecardRows, loadDashboardMetrics } from '@/lib/metrics'
import {
  isSectionVisible,
  normalizeDashboardSections,
  sectionsFor,
  visibleSectionCount,
} from '@/lib/dashboard-sections'

type QuickActionTarget = 'task' | 'plan' | 'habit' | 'routine'

/**
 * Where a ?quick= link lands now that Today Focus -- which used to open these
 * as panels in place -- is off the dashboard. Kept so older links and
 * bookmarks still arrive somewhere useful rather than on a silent dashboard.
 */
const QUICK_ACTION_ROUTES: Record<QuickActionTarget, string> = {
  plan: '/plan',
  task: '/tasks?new=1',
  habit: '/habits?new=1',
  routine: '/routines',
}

interface DashboardPageProps {
  searchParams?: Promise<{
    quick?: string | string[]
    welcome?: string
    /** `new` opens the goal form; see GOAL_FORM_HREF. */
    goal?: string
  }>
}

function parseQuickAction(value: string | string[] | undefined): QuickActionTarget | null {
  const quick = Array.isArray(value) ? value[0] : value
  if (quick === 'task' || quick === 'plan' || quick === 'habit' || quick === 'routine') {
    return quick
  }
  return null
}

function minutesFromTime(time: string) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

function promptCopy(setting: RitualSetting, username: string | null) {
  return {
    title: fillName(setting.title, username),
    description: fillName(setting.description, username),
    ctaLabel: fillName(setting.ctaLabel, username),
  }
}

function currentMinutesInTimezone(timezone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())

  const hours = Number(parts.find((part) => part.type === 'hour')?.value ?? 0)
  const minutes = Number(parts.find((part) => part.type === 'minute')?.value ?? 0)
  return hours * 60 + minutes
}

export default async function DashboardPage({ searchParams }: DashboardPageProps) {
  const params = searchParams ? await searchParams : {}
  const quickAction = parseQuickAction(params.quick)
  const showWelcome = params.welcome === '1'
  const openGoalForm = params.goal === 'new'
  if (quickAction) redirect(QUICK_ACTION_ROUTES[quickAction])
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  const profile = data as Database['public']['Tables']['profiles']['Row'] | null

  if (!profile?.onboarding_complete) redirect('/onboarding')

  const isAdmin = await showAdminUi(user)

  const sectionPrefs = normalizeDashboardSections(profile.dashboard_sections)
  // A link that asks for the goal form (GOAL_FORM_HREF, e.g. a challenge's
  // goals day) shows the goals section even when the user has hidden it;
  // otherwise the link would land on a page with nothing to open.
  const shows = (id: string) =>
    (id === 'goals' && openGoalForm) || isSectionVisible(sectionPrefs, id)

  const [avatarState, { data: ritualRows }, streakGoal, { count: reminderDevices }] = await Promise.all([
    fetchAvatarState(supabase, user.id),
    // Which prompts run, when, and where they lead. Read on every load so an
    // admin's change at /admin/rituals is live on the next dashboard visit;
    // a missing or malformed row falls back to the code's defaults.
    supabase.from('ritual_settings').select('*'),
    fetchStreakGoal(supabase, user.id),
    // A device row exists only while it has a reminder on.
    supabase
      .from('push_subscriptions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id),
  ])
  const rituals = normalizeRitualSettings(ritualRows)
  // Reminders are offered once the first plan or entry is made, to someone
  // who has none on any device. A failed count (null) offers nothing.
  const offeredReminders =
    profile.last_journal_date !== null && reminderDevices === 0 ? scheduledReminders(rituals) : []

  // Its own sequential await, so skipping it shortens the page load rather
  // than only the page.
  const { annotated, customQuests } = shows('quests')
    ? await fetchQuestPageData(supabase, user.id)
    : { annotated: [], customQuests: [] }
  const claimableQuests = annotated.filter((q) => q.status === 'claimable')

  // The sync is one cheap call that also says whether anything is running;
  // programs are only read when it reports an active challenge.
  const challengeSync = shows('challenge') ? await syncChallengeProgress(supabase) : []
  const challengeToday = dateInTimezone(new Date(), profile.timezone ?? CHALLENGE_FALLBACK_TIMEZONE)
  const activeChallenges =
    challengeSync.length > 0
      ? (await fetchChallengePrograms(supabase, user.id))
          // A challenge the sync just finished stays for this one load, so
          // its last day ends on a "complete" card rather than vanishing.
          .filter(
            (program) =>
              program.enrollment?.status === 'active' ||
              challengeSync.some((row) => row.enrollment_id === program.enrollment?.id && row.challenge_completed)
          )
          .map((program) => ({
            program,
            view: getChallengeView(
              program,
              challengeToday,
              challengeSync.find((row) => row.enrollment_id === program.enrollment?.id) ?? null
            ),
          }))
      : []
  const activeCustomQuests = customQuests.filter((q) => !q.is_completed)
  const today = dateInTimezone(new Date(), profile.timezone ?? 'UTC')
  const thisWeekStart = weekStart(today)

  // Both the scorecard and the chart read the user's metrics; the chart
  // also needs each metric's recent values to pick one that has data.
  // 180 days is the longest range the metric page charts, and keeps each
  // series well under PostgREST's 1000-row response cap. A failed read
  // leaves both sections empty instead of failing the dashboard.
  const needsMetrics = shows('scorecard') || shows('metric')
  const {
    metrics,
    latest: latestValues,
    series: metricSeries,
  } = needsMetrics
    ? await loadDashboardMetrics(supabase, user.id, {
        withSeries: shows('metric'),
        sinceDate: addDays(today, -180),
      })
    : { metrics: [], latest: {}, series: [] }
  // Prefer a metric that actually has data over the first one by creation
  // order, so a brand-new, still-empty metric doesn't bump one the user is
  // already filling in off the dashboard.
  const primaryMetricIndex = metricSeries.findIndex((series) => series.length > 0)
  const primaryMetric =
    primaryMetricIndex >= 0 ? metrics[primaryMetricIndex] : (metrics[0] ?? null)
  const primaryMetricSeries = primaryMetricIndex >= 0 ? metricSeries[primaryMetricIndex] : []

  const scorecardRows = shows('scorecard') ? buildScorecardRows(metrics, latestValues) : []

  const [
    briefingHabitsRes,
    briefingHabitLogsRes,
    briefingTasksRes,
    todayEntriesRes,
    dayPlanRes,
    routines,
    dashboardLearnings,
    openTasksRes,
    tasksCompletedTodayRes,
    tasksCompletedThisWeekRes,
    weeklyEntriesRes,
    activeGoals,
    weekPlan,
  ] = await Promise.all([
    supabase
      .from('habits')
      .select('id, name, emoji, skill_category')
      .eq('user_id', user.id)
      .eq('is_archived', false)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    // Widened from today-only because the Habits section pays streak-scaled
    // XP, so it needs the streak as well as today's state. 400 days is the
    // ceiling: a longer streak is under-reported rather than paged for.
    supabase
      .from('habit_logs')
      .select('habit_id, log_date')
      .eq('user_id', user.id)
      .eq('completed', true)
      .gte('log_date', habitStreakWindowStart(today))
      .lte('log_date', today),
    supabase
      .from('tasks')
      .select('id, title, due_date, priority')
      .eq('user_id', user.id).is('parent_task_id', null).neq('status', 'cancelled')
      .eq('is_completed', false)
      .or(`due_date.lte.${today},due_date.is.null`)
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(DASHBOARD_TASK_FETCH_LIMIT),
    supabase
      .from('journal_entries')
      .select('id, template_id')
      .eq('user_id', user.id)
      .eq('entry_date', today)
      .eq('is_complete', true),
    supabase
      .from('day_plans')
      .select('blocks,notes')
      .eq('user_id', user.id)
      .eq('plan_date', today)
      .maybeSingle(),
    isAdmin && shows('routines')
      ? fetchRoutines(supabase, user.id, false)
      : Promise.resolve([]),
    isAdmin ? fetchDashboardLearnings(supabase, user.id) : Promise.resolve([]),
    supabase
      .from('tasks')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id).is('parent_task_id', null).neq('status', 'cancelled')
      .eq('is_completed', false),
    supabase
      .from('tasks')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id).is('parent_task_id', null).neq('status', 'cancelled')
      .eq('is_completed', true)
      .gte('completed_at', `${today}T00:00:00`)
      .lt('completed_at', `${addDays(today, 1)}T00:00:00`),
    supabase
      .from('tasks')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id).is('parent_task_id', null).neq('status', 'cancelled')
      .eq('is_completed', true)
      .gte('completed_at', `${thisWeekStart}T00:00:00`)
      .lt('completed_at', `${addDays(today, 1)}T00:00:00`),
    // Both weekly rituals at once: the review closes the week that is
    // ending, the plan opens the one that is starting. From the Sunday before
    // the week, because a plan written then is for this week.
    supabase
      .from('journal_entries')
      .select('template_id, entry_date')
      .eq('user_id', user.id)
      .eq('is_complete', true)
      .in(
        'template_id',
        [rituals.weekly_review.templateId, rituals.weekly_plan.templateId].filter(
          (id): id is string => id !== null
        )
      )
      .gte('entry_date', addDays(thisWeekStart, -1))
      .lte('entry_date', addDays(thisWeekStart, 6)),
    // A failed read leaves the section empty rather than taking the whole
    // dashboard down with it; the widget can still add a goal.
    shows('goals')
      ? fetchGoals(supabase, user.id, { status: 'active' }).catch((error) => {
          console.error('Failed to load goals:', error)
          return []
        })
      : Promise.resolve([]),
    // Never fails: any doubt hides the section.
    shows('this_week')
      ? fetchWeeklyPlan(supabase, user.id, { day: today, templateId: rituals.weekly_plan.templateId })
      : Promise.resolve({ state: 'unavailable' as const }),
  ])

  const habitLogRows = (briefingHabitLogsRes.data ?? []) as HabitLogRow[]
  const completedHabitIds = completedHabitIdsFor(habitLogRows, today)
  const dashboardHabits = buildDashboardHabits(
    (briefingHabitsRes.data ?? []) as HabitRow[],
    habitLogRows,
    today
  )
  const briefingHabits = dashboardHabits.map(({ id, name, emoji, completed }) => ({
    id,
    name,
    emoji,
    completed,
  }))
  const { dueTasks, undatedTasks } = partitionDashboardTasks(
    (briefingTasksRes.data ?? []) as TaskRow[],
    today
  )
  const todayEntries = (todayEntriesRes.data ?? []) as {
    id: string
    template_id: string
  }[]
  const completedTemplateIds = new Set(
    todayEntries.map((entry) => entry.template_id)
  )
  // Today's reflection is just one of today's entries, so no query of its own.
  const reflectionEntryId =
    todayEntries.find((entry) => entry.template_id === DAILY_REFLECTION_TEMPLATE_ID)?.id ?? null
  const nowMinutes = currentMinutesInTimezone(profile.timezone ?? 'UTC')
  const eveningReviewTemplateId = rituals.evening_review.templateId
  const eveningReviewDone =
    eveningReviewTemplateId !== null && completedTemplateIds.has(eveningReviewTemplateId)
  const habitsCompletedToday = briefingHabits.filter((habit) => habit.completed).length
  const tasksCompletedToday = tasksCompletedTodayRes.count ?? 0
  // The streak window already holds every completed log back to well before
  // Monday, so the week's check-ins are a filter rather than another query.
  const habitsCompletedThisWeek = habitLogRows.filter(
    (log) => log.log_date >= thisWeekStart && log.log_date <= today
  ).length
  const tasksCompletedThisWeek = tasksCompletedThisWeekRes.count ?? 0
  const weeklyEntries = (weeklyEntriesRes.data ?? []) as {
    template_id: string
    entry_date: string
  }[]
  const weeklyReviewDone = weeklyEntryExists(weeklyEntries, rituals.weekly_review.templateId, today)
  // The week a plan written today would be for: the coming one on Sunday.
  const planWeekStart = plannedWeekStart(today)
  const weeklyPlanDone = weeklyPlanExists(weeklyEntries, rituals.weekly_plan.templateId, today)
  // Ends where the evening review begins, so an evening visit gets only the
  // evening review; see isDailyPlanWindow.
  const dailyPlanWindow = isDailyPlanWindow(rituals, today, nowMinutes)
  const eveningReviewWindow = isRitualWindow(rituals.evening_review, today, nowMinutes)
  const weeklyReviewWindow = isRitualWindow(rituals.weekly_review, today, nowMinutes)
  const weeklyPlanWindow = isRitualWindow(rituals.weekly_plan, today, nowMinutes)
  // While a weekly prompt is live, the daily one of the same kind waits for
  // it; see usePromptHeldBack. Null once the weekly entry exists or the
  // window is closed, so the daily prompt is not held by a prompt that will
  // never show. With admin-set windows the pair can meet on any day, not
  // only Sunday and Monday; the rule is the same.
  const eveningReviewHeldBackBy =
    weeklyReviewWindow && !weeklyReviewDone && rituals.weekly_review.templateId !== null
      ? ritualDismissKey('weekly_review', thisWeekStart)
      : null
  const dailyPlanHeldBackBy =
    weeklyPlanWindow && !weeklyPlanDone && rituals.weekly_plan.templateId !== null
      ? ritualDismissKey('weekly_plan', planWeekStart)
      : null
  const dayPlan = dayPlanRes.data as {
    blocks?: DayPlanBlock[]
    notes?: string | null
  } | null
  const planMetadata = parseTodayPlanNotes(dayPlan?.notes).metadata
  const planCommitted = Boolean(planMetadata?.ritual_completed_at)
  // In the evening, once the evening review is not due, Next up suggests
  // planning tomorrow while tomorrow has no plan. The evening review's start
  // time marks the evening even when that ritual is off. Read only then; a
  // failed read hides the suggestion.
  const eveningReviewDue =
    eveningReviewWindow && !eveningReviewDone && eveningReviewTemplateId !== null
  const planTomorrow =
    rituals.daily_plan.enabled &&
    nowMinutes >= rituals.evening_review.fromMinutes &&
    !eveningReviewDue &&
    !(await isPlanDateStarted(
      supabase,
      user.id,
      tomorrowInTimezone(profile.timezone ?? 'UTC')
    ).catch(() => true))
  // Whether each planned task is done, so a block that is merely over is not
  // shown as finished. Read separately: the dashboard's task query only has
  // open tasks due by today, and a planned task may be due later or done.
  const planTaskIds = plannedTaskIds(dayPlan?.blocks)
  const planTaskRows =
    planTaskIds.length > 0
      ? (((
          await supabase
            .from('tasks')
            .select('id, is_completed, due_date')
            .eq('user_id', user.id)
            .in('id', planTaskIds)
        ).data ?? []) as { id: string; is_completed: boolean; due_date: string | null }[])
      : []
  const planTaskDone = new Map(planTaskRows.map((row) => [row.id, row.is_completed]))
  const planTaskDue = new Map(planTaskRows.map((row) => [row.id, row.due_date]))
  // Counted on their own: the task list above stops at a display limit, and
  // "16 tasks due today" must not be a quiet cap on a longer list.
  const openTaskBase = () =>
    supabase
      .from('tasks')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .is('parent_task_id', null)
      .neq('status', 'cancelled')
      .eq('is_completed', false)
  const [dueTodayRes, overdueRes] = await Promise.all([
    openTaskBase().lte('due_date', today),
    openTaskBase().lt('due_date', today),
  ])
  const dueTodayCount = dueTodayRes.count ?? 0
  const overdueCount = overdueRes.count ?? 0
  // The reflections chosen for today in the planner, kept flexible or given
  // a block, and whether each is written yet.
  const plannedReflections: PlannedReflection[] = (planMetadata?.anchors ?? [])
    .filter((anchor) => anchor.source_type === 'journal' && anchor.source_id)
    .map((anchor) => ({
      templateId: anchor.source_id as string,
      title: anchor.title,
      written: completedTemplateIds.has(anchor.source_id as string),
    }))
  const planBlocks = ((dayPlan?.blocks ?? [])
    .slice()
    .sort((a, b) => a.start_time.localeCompare(b.start_time))
    .map((block) => {
      const start = minutesFromTime(block.start_time)
      const end = minutesFromTime(block.end_time)
      return {
        id: block.id,
        startTime: block.start_time,
        endTime: block.end_time,
        title: block.title,
        category: block.category,
        missionType: block.mission_type ?? null,
        isCurrent: start <= nowMinutes && end > nowMinutes,
        isPast: end <= nowMinutes,
        taskId: block.source_type === 'task' ? block.source_id ?? null : null,
        taskDueDate:
          block.source_type === 'task' && block.source_id
            ? planTaskDue.get(block.source_id) ?? null
            : null,
        source:
          block.source_type === 'task' ||
          block.source_type === 'habit' ||
          block.source_type === 'journal'
            ? block.source_type
            : ('other' as const),
        templateId: block.source_type === 'journal' ? block.source_id ?? null : null,
        priorityLabel: block.outcome_role ? PRIORITY_LABELS[block.outcome_role] : null,
        // A linked task that no longer exists (deleted) counts as no task.
        taskCompleted:
          block.source_type === 'task' && block.source_id && planTaskDone.has(block.source_id)
            ? planTaskDone.get(block.source_id)
            : undefined,
      }
    }))
  // What the hero scene grows with: every step the day was given and how
  // many are done. The evening review counts only when it is switched on.
  const plannedTasks = plannedTaskProgress(planBlocks)
  const heroProgress = dayProgress({
    habitsDone: habitsCompletedToday,
    habitsTotal: briefingHabits.length,
    plannedTasksDone: plannedTasks.done,
    plannedTasks: plannedTasks.planned,
    reflectionsWritten: plannedReflections.filter((reflection) => reflection.written).length,
    reflectionsPlanned: plannedReflections.length,
    eveningReviewDone:
      rituals.evening_review.enabled && eveningReviewTemplateId !== null
        ? eveningReviewDone
        : null,
  })
  const dateLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: profile.timezone ?? 'UTC',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date())
  const dashboardRoutines = routines
    .filter((routine) => routine.items.length > 0)
    .map((routine) => {
      const progress = calculateRoutineProgress(routine, completedHabitIds)

      return {
        id: routine.id,
        name: routine.name,
        emoji: routine.emoji,
        description: routine.description,
        completed: progress.completed,
        total: progress.total,
      }
    })

  return (
    <div className="min-h-svh bg-background p-4 pb-20 sm:p-8">
      <TrailPageSpine />
      {/* A day the load's sync just completed, e.g. a reflection day finished
          by a journal entry, is celebrated here. */}
      <ChallengeCompletionNotifier
        celebrations={challengeCelebrationsFrom(
          activeChallenges.map(({ program }) => program),
          challengeSync
        )}
      />
      <div className="relative max-w-2xl mx-auto space-y-5">
        <DashboardGreeting
          equippedItems={avatarState.equippedItems}
          username={profile.username}
          dateLabel={dateLabel}
          nowMinutes={nowMinutes}
          progress={heroProgress}
          scene={heroSceneFor(planBlocks)}
        />

        <FirstRunWelcome show={showWelcome} />

        <StreakGoalRow streak={streakFromProfile(profile, new Date())} goal={streakGoal} />

        {/* The order is the order of the day's work: what to do next, the
            week's outcomes, the day's plan, the daily habits, the open tasks --
            and only then reflection, challenges and everything else. */}
        <NextUpCard
          userId={user.id}
          blocks={planBlocks}
          nowMinutes={nowMinutes}
          openTaskCount={dueTasks.length + undatedTasks.length}
          dueTodayCount={dueTodayCount}
          overdueCount={overdueCount}
          firstDueTitle={dueTasks[0]?.title ?? null}
          habits={briefingHabits}
          reflections={plannedReflections}
          eveningReview={
            eveningReviewDue && eveningReviewTemplateId
              ? { href: `/journal/new/${eveningReviewTemplateId}` }
              : null
          }
          briefingOpen={dailyPlanWindow && !planCommitted}
          planTomorrow={planTomorrow}
          today={today}
        />
        <ReminderOfferCard userId={user.id} reminders={offeredReminders} />
        <DailyPlanPrompt
          today={today}
          planCommitted={planCommitted || !dailyPlanWindow}
          copy={promptCopy(rituals.daily_plan, profile.username)}
          equippedItems={avatarState.equippedItems}
          heldBackBy={dailyPlanHeldBackBy}
        />
        <EveningReviewPrompt
          today={today}
          isEvening={eveningReviewWindow}
          reviewDone={eveningReviewDone}
          href={eveningReviewTemplateId ? `/journal/new/${eveningReviewTemplateId}` : null}
          copy={promptCopy(rituals.evening_review, profile.username)}
          habitsCompleted={habitsCompletedToday}
          habitsTotal={briefingHabits.length}
          tasksCompletedToday={tasksCompletedToday}
          equippedItems={avatarState.equippedItems}
          heldBackBy={eveningReviewHeldBackBy}
        />
        <WeeklyPlanPrompt
          weekStart={planWeekStart}
          isWindow={weeklyPlanWindow}
          planDone={weeklyPlanDone}
          href={rituals.weekly_plan.templateId ? `/journal/new/${rituals.weekly_plan.templateId}` : null}
          copy={promptCopy(rituals.weekly_plan, profile.username)}
          openTaskCount={openTasksRes.count ?? 0}
        />
        <WeeklyReviewPrompt
          weekStart={thisWeekStart}
          isWindow={weeklyReviewWindow}
          reviewDone={weeklyReviewDone}
          href={rituals.weekly_review.templateId ? `/journal/new/${rituals.weekly_review.templateId}` : null}
          copy={promptCopy(rituals.weekly_review, profile.username)}
          habitsCompletedThisWeek={habitsCompletedThisWeek}
          tasksCompletedThisWeek={tasksCompletedThisWeek}
        />

        {shows('this_week') && (
          <ThisWeekSection week={weekPlan} />
        )}

        {shows('today_plan') && (
          <TodayPlanSection blocks={planBlocks} nowMinutes={nowMinutes} />
        )}

        {shows('habits') && (
          // scroll-mt clears the sticky top bar when #habits is the target.
          <div id="habits" className="scroll-mt-20">
            <HabitsSection
              userId={user.id}
              today={today}
              habits={dashboardHabits}
            />
          </div>
        )}

        {shows('tasks') && (
          <TasksSection
            userId={user.id}
            today={today}
            dueTasks={dueTasks}
            undatedTasks={undatedTasks}
            plannedTaskIds={planTaskIds}
          />
        )}

        {activeChallenges.map(({ program, view }) => (
          <ChallengeDashboardCard key={program.template.id} program={program} view={view} />
        ))}


        {shows('goals') && activeGoals.length > 0 && (
          // scroll-mt clears the sticky top bar when #goals is the target.
          <div id="goals" className="scroll-mt-20">
            <GoalsDashboardWidget
              // Keyed on the form flag so a link to GOAL_FORM_HREF from the
              // dashboard itself remounts the widget: its open state is only
              // read from initiallyOpen on mount.
              key={openGoalForm ? 'goal-form' : 'goals'}
              userId={user.id}
              initialGoals={activeGoals}
              initiallyOpen={openGoalForm}
              // AI suggestions stay admin-only (the route enforces it); an
              // admin previewing as a user sees the section without them.
              canSuggestQuests={isAdmin}
            />
          </div>
        )}

        {shows('scorecard') && (
          <ScorecardSection rows={scorecardRows} userId={user.id} today={today} />
        )}

        {shows('metric') && primaryMetric && (
          <MetricDashboardWidget
            metricId={primaryMetric.id}
            name={primaryMetric.name}
            unit={primaryMetric.unit}
            data={primaryMetricSeries}
          />
        )}

        {isAdmin && (
          <AdminLearningWidget
            learnings={dashboardLearnings}
            dailyKey={today}
          />
        )}

        {isAdmin && shows('routines') && (
          <RoutinesDashboardWidget routines={dashboardRoutines} />
        )}

        {shows('reflection') && (
          <ReflectionSection
            prompt={reflectionPromptForDate(today)}
            writtenToday={reflectionEntryId !== null}
            entryId={reflectionEntryId}
            timezone={profile.timezone ?? 'UTC'}
            userId={user.id}
          />
        )}

        {shows('quests') && (
          <QuestDashboardWidget
            claimable={claimableQuests}
            activeCustom={activeCustomQuests}
          />
        )}

        {/* Sections with nothing in them yet, as one short list instead of
            an empty card each. Hidden sections are not offered here either. */}
        <WhenReadySection
          userId={user.id}
          weekPlanHref={
            shows('this_week') && weekPlan.state === 'open'
              ? weeklyPlanHref(rituals.weekly_plan, today)
              : null
          }
          offerGoal={shows('goals') && activeGoals.length === 0}
          offerMetric={shows('scorecard') && metrics.length === 0}
          goalFormRequested={openGoalForm}
        />

        <p className="flex flex-wrap items-center justify-center gap-x-2 pt-2 text-sm text-muted-foreground">
          Something unclear or not working?
          <FeedbackDialog variant="link" />
        </p>

        {/* Without this, someone who turned everything off sees a hero and

            some prompts and cannot tell that from a broken page. */}
        {visibleSectionCount(sectionPrefs, { isAdmin }) === 0 && (
          <p className="rounded-2xl border border-dashed p-4 text-center text-sm text-muted-foreground">
            All {sectionsFor({ isAdmin }).length} dashboard sections are
            hidden.{' '}
            <Link
              href="/settings"
              className="font-medium text-foreground underline underline-offset-4"
            >
              Turn some back on
            </Link>
            .
          </p>
        )}
      </div>
    </div>
  )
}
