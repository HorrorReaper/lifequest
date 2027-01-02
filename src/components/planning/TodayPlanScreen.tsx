import { redirect } from "next/navigation";
import { TodayPlanner } from "@/components/planning/TodayPlanner";
import { showAdminUi } from "@/lib/admin";
import { calendarSyncEnabled } from "@/lib/integrations/google-calendar/enabled";
import { createClient } from "@/lib/supabase/server";
import { dateInTimezone, tomorrowInTimezone } from "@/lib/dates";
import { plannerEntryFor, type PlanDay } from "@/components/planning/planner-steps";
import { parseTodayPlanNotes } from "@/lib/today-plan";
import type { DayPlanBlock } from "@/lib/types";
import { carryOverSourceDay, fetchCarryOver, toPlannerTask, type CarryOver, type CarryOverSource } from "@/lib/carry-over";
import { normalizeRitualSettings } from "@/lib/rituals";
import { fetchWeeklyPlan } from "@/lib/weekly-plan";

/** "Sunday, December 20" for a date key, read as that calendar day. */
function formatPlanDate(planDate: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date(`${planDate}T12:00:00Z`));
}

const priorityRank = { high: 0, medium: 1, low: 2 };

export async function TodayPlanScreen({
  requestedStep, day = "today", embedded = false, returnHref = "/dashboard",
}: {
  requestedStep?: string; day?: PlanDay; embedded?: boolean; returnHref?: string;
}) {

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profileData, error: profileError } = await supabase
    .from("profiles")
    .select("timezone,onboarding_complete")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) throw new Error('Your planner settings could not be loaded.');
  const profile = profileData as {
    timezone?: string | null;
    onboarding_complete?: boolean;
  } | null;
  if (!profile?.onboarding_complete) redirect("/onboarding");

  const timezone = profile.timezone ?? "UTC";
  // The day being planned: today, or tomorrow from the evening flow. Every
  // date-bound read below uses it.
  const calendarToday = dateInTimezone(new Date(), timezone);
  const planDate = day === "tomorrow" ? tomorrowInTimezone(timezone) : calendarToday;

  const [
    tasksResult,
    habitsResult,
    habitLogsResult,
    templatesResult,
    entriesResult,
    planResult,
    otherPlansResult,
  ] = await Promise.all([
    supabase
      .from("tasks")
      .select(
        "id,title,due_date,priority,estimate_minutes,created_at,is_completed"
      )
      .eq("user_id", user.id)
      .is("parent_task_id", null)
      .neq("status", "cancelled")
      .eq("is_completed", false)
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(40),
    supabase
      .from("habits")
      .select("id,name,emoji")
      .eq("user_id", user.id)
      .eq("is_archived", false)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("habit_logs")
      .select("habit_id")
      .eq("user_id", user.id)
      .eq("log_date", planDate)
      .eq("completed", true),
    supabase
      .from("journal_templates")
      .select("id,name,icon,is_system")
      .or(`user_id.eq.${user.id},is_system.eq.true`)
      .eq("is_active", true)
      .order("sort_order")
      .limit(12),
    supabase
      .from("journal_entries")
      .select("template_id")
      .eq("user_id", user.id)
      .eq("entry_date", planDate)
      .eq("is_complete", true),
    supabase
      .from("day_plans")
      .select("blocks,notes")
      .eq("user_id", user.id)
      .eq("plan_date", planDate)
      .maybeSingle(),
    supabase
      .from("day_plans")
      .select("plan_date")
      .eq("user_id", user.id)
      .neq("plan_date", planDate)
      .limit(1),
  ]);

  // A failed read must not become an empty plan that can overwrite saved work.
  if ([tasksResult, habitsResult, habitLogsResult, templatesResult, entriesResult, planResult].some((result) => result.error)) {
    throw new Error('Your daily plan could not be loaded. Please try again.');
  }

  const completedHabitIds = new Set(
    ((habitLogsResult.data ?? []) as { habit_id: string }[]).map(
      (log) => log.habit_id
    )
  );
  const completedTemplateIds = new Set(
    ((entriesResult.data ?? []) as { template_id: string }[]).map(
      (entry) => entry.template_id
    )
  );
  const tasks = (
    (tasksResult.data ?? []) as Array<{
      id: string;
      title: string;
      due_date: string | null;
      priority: "low" | "medium" | "high" | null;
      estimate_minutes: number | null;
      created_at: string;
    }>
  )
    .map((task) => toPlannerTask(task, planDate))
    .sort((a, b) => {
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      // Planning tomorrow: what falls due that day comes next.
      if (day === "tomorrow") {
        const aDue = a.dueDate === planDate;
        const bDue = b.dueDate === planDate;
        if (aDue !== bDue) return aDue ? -1 : 1;
      }
      return priorityRank[a.priority] - priorityRank[b.priority];
    });
  const habits = (
    (habitsResult.data ?? []) as Array<{
      id: string;
      name: string;
      emoji: string | null;
    }>
  ).map((habit) => ({
    id: habit.id,
    name: habit.name,
    emoji: habit.emoji ?? "🌱",
    completedToday: completedHabitIds.has(habit.id),
  }));
  const journals = (
    (templatesResult.data ?? []) as Array<{
      id: string;
      name: string;
      icon: string | null;
      is_system: boolean | null;
    }>
  ).map((template) => ({
    id: template.id,
    name: template.name,
    icon: template.icon ?? "📓",
    completedToday: completedTemplateIds.has(template.id),
    isSystem: Boolean(template.is_system),
  }));
  const plan = planResult.data as {
    blocks?: DayPlanBlock[];
    notes?: string | null;
  } | null;

  const blocks: DayPlanBlock[] = Array.isArray(plan?.blocks) ? plan.blocks : [];
  const storedMetadata = parseTodayPlanNotes(plan?.notes ?? null).metadata;
  const entry = plannerEntryFor({
    day,
    metadata: storedMetadata,
    blocks,
    requestedStep,
    // A failed read counts as planned before: the full ritual is the safe one.
    plannedBefore: Boolean(otherPlansResult.error) || (otherPlansResult.data ?? []).length > 0,
  });

  // Carry-over: the evening flow takes today's Evening Review focus and the
  // priorities left open; the morning ritual without a plan made ahead takes
  // yesterday's. Never fails the page; see fetchCarryOver.
  const sourceDay = carryOverSourceDay({
    flow: entry.flow,
    startAt: entry.startAt,
    planDate,
    calendarToday,
    plannedAhead: Boolean(storedMetadata?.planned_ahead_at),
  });
  let carryOver: (CarryOver & { source: CarryOverSource }) | undefined;
  let weeklyOutcomes: string[] = [];
  let plannerTasks = tasks;
  // The editor has no priorities step, so it has no use for either.
  if (entry.startAt !== "timeline") {
    const { data: ritualRows, error: ritualError } = await supabase.from("ritual_settings").select("*");
    // Without the settings the defaults apply: no Evening Review template and
    // so no focus, but the open tasks are still worth carrying, and the seeded
    // Weekly Plan. No error details are logged.
    if (ritualError) console.error("Planner settings could not be loaded");
    const rituals = normalizeRitualSettings(ritualRows);
    const [carried, week] = await Promise.all([
      sourceDay
        ? fetchCarryOver(supabase, user.id, {
            sourceDay,
            planDate,
            eveningReviewTemplateId: rituals.evening_review.templateId,
          })
        : null,
      // The planned day's week, whatever the flow: its outcomes hold all week.
      fetchWeeklyPlan(supabase, user.id, { day: planDate, templateId: rituals.weekly_plan.templateId }),
    ]);
    if (carried) {
      carryOver = { ...carried, source: day === "tomorrow" ? "today" : "yesterday" };
      const listed = new Set(tasks.map((task) => task.id));
      plannerTasks = [...tasks, ...carried.openTasks.filter((task) => !listed.has(task.id))];
    }
    if (week.state === "planned") weeklyOutcomes = week.plan.outcomes;
  }

  // The same switch as the after-save sync: a trusted admin with a
  // connected Google Calendar. Never fails; any doubt is false.
  const [workoutsEnabled, calendarEventsEnabled] = await Promise.all([
    showAdminUi(user),
    calendarSyncEnabled(user),
  ]);

  return (
    <TodayPlanner
      embedded={embedded}
      returnHref={returnHref}
      userId={user.id}
      date={planDate}
      calendarToday={calendarToday}
      timezone={timezone}
      dateLabel={day === "tomorrow" ? `Tomorrow · ${formatPlanDate(planDate)}` : formatPlanDate(planDate)}
      initialBlocks={blocks}
      initialNotes={plan?.notes ?? null}
      tasks={plannerTasks}
      habits={habits}
      journals={journals}
      workoutsEnabled={workoutsEnabled}
      calendarEventsEnabled={calendarEventsEnabled}
      flow={entry.flow}
      carryOver={carryOver}
      weeklyOutcomes={weeklyOutcomes}
      // Tomorrow: the evening flow, on the timeline once it has a plan.
      // Today: the check-in for a plan made the evening before, the editor
      // for a day with blocks (the full ritual is `?step=ritual`), otherwise
      // the ritual from the start, or its short form for a first plan. See
      // plannerEntryFor.
      startAt={entry.startAt}

    />
  );
}
