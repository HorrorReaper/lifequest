"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Plus,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { StepFlowShell } from "@/components/ui/step-flow-shell";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";
import { withCarriedFocus, type CarryOverSource } from "@/lib/carry-over";
import { upsertDayPlan } from "@/lib/day-plans";
import { createTask } from "@/lib/tasks";
import { MoodSelector } from "@/components/journal/mood-selector";
import { DEFAULT_MOOD_OPTIONS } from "@/lib/mood";
import {
  MOOD_REASON_NOTE_MAX,
  MOOD_REASONS,
} from "@/lib/mood-reasons";
import { TodayPriorities } from "@/components/planning/TodayPriorities";
import { PlanGratitude } from "@/components/planning/PlanGratitude";
import { dateInTimezone } from "@/lib/dates";
import { minutesNowInTimezone } from "@/lib/jarvis/plan";
import { recordPlannedDay } from "@/lib/plan-xp";
import { useUserStore } from "@/lib/stores/user-store";
import { PlanTimeline } from "@/components/planning/PlanTimeline";
import {
  AddToDayDialog,
  type AddEntry,
  type AddRequest,
} from "@/components/planning/AddToDayDialog";
import { BlockEditorDialog } from "@/components/planning/BlockEditorDialog";
import { useCalendarEvents } from "@/components/planning/useCalendarEvents";
import {
  earlierStep,
  furthestStepFor,
  isPlannerFlow,
  plannerStepsFor,
  resolvePlannerStep,
  type PlannerFlow,
  type PlannerStepId,
} from "@/components/planning/planner-steps";
import { PlanOverview } from "@/components/planning/PlanOverview";
import type {
  DayPlanBlock,
  DayPlanCategory,
  DayPlanOutcomeRole,
} from "@/lib/types";
import {
  buildTodayPlanSchedule,
  DAILY_PLAN_XP,
  createDefaultTodayPlanMetadata,
  findTodayPlanBlockProblems,
  gratitudeToSave,
  keepAnchorFlexible,
  occupiedSpans,
  parseTodayPlanNotes,
  planBlockId,
  removeAnchorFromPlan,
  reserveAnchorBlock,
  resolveOverlaps,
  serializeTodayPlanNotes,
  timeToMinutes,
  type TodayPlanAnchor,
  type TodayPlanMetadata,
  type TodayPlanOutcome,
} from "@/lib/today-plan";
import { cn } from "@/lib/utils";
import { requestCalendarSync } from "@/lib/integrations/google-calendar/request-sync";

export interface TodayPlannerTask {
  id: string;
  title: string;
  dueDate: string | null;
  priority: "low" | "medium" | "high";
  isOverdue: boolean;
  estimateMinutes: number | null;
}

export interface TodayPlannerHabit {
  id: string;
  name: string;
  emoji: string;
  completedToday: boolean;
}

export interface TodayPlannerJournal {
  id: string;
  name: string;
  icon: string;
  completedToday: boolean;
  /** A built-in template rather than one the user made or copied. */
  isSystem?: boolean;
}

interface TodayPlannerProps {
  userId: string;
  date: string;
  /**
   * Today's date in the user's timezone; due labels are described against
   * it. Defaults to `date`.
   */
  calendarToday?: string;
  /** The user's IANA timezone; with it the timeline marks the current time. */
  timezone?: string;
  dateLabel: string;
  initialBlocks: DayPlanBlock[];
  initialNotes: string | null;
  tasks: TodayPlannerTask[];
  habits: TodayPlannerHabit[];
  journals: TodayPlannerJournal[];
  workoutsEnabled: boolean;
  /**
   * Load the plan day's Google Calendar events and treat them as fixed
   * time. Set by the route for a trusted admin whose Google Calendar is
   * `connected` (`calendarSyncEnabled`).
   */
  calendarEventsEnabled?: boolean;
  /**
   * Opens the plan editor on the timeline instead of the six-step ritual.
   *
   * Set by the route when there is already a plan to edit; walking someone
   * through mood and priorities again to move one block is the reason this
   * exists. In this mode the footer saves the plan directly, and the full
   * ritual stays one link away.
   */
  startAt?: PlannerEntryPoint;
  /**
   * Which steps run: the full ritual for today (default), the evening's
   * planning of tomorrow, or the morning check-in confirming a plan made
   * the evening before. Chosen by the route (plannerEntryFor).
   */
  flow?: PlannerFlow;
  /**
   * What the day carried over from (`src/lib/carry-over.ts`): the Evening
   * Review's focus pre-fills an empty main focus, and tasks left open are
   * offered as priorities. Set by the route for the evening flow and the
   * morning ritual only.
   */
  carryOver?: {
    focus: string | null;
    openTasks: TodayPlannerTask[];
    source: CarryOverSource;
  };
  /**
   * The outcomes of the planned day's week, from the Weekly Plan
   * (`src/lib/weekly-plan.ts`), offered as text priorities in
   * every flow. Empty in the editor, which has no priorities step.
   */
  weeklyOutcomes?: string[];
  /** Embed the same planner inside Work without a second main landmark. */
  embedded?: boolean;
  returnHref?: string;
}

interface PlannerDraft {
  metadata: TodayPlanMetadata;
  blocks: DayPlanBlock[];
}

/** What sessionStorage holds: the plan, and the step it was left on. */
interface StoredDraft extends PlannerDraft {
  step: PlannerStepId | null;
  /** The flow the draft was left in; drafts from before flows existed have none. */
  flow: PlannerFlow | null;
}

const STEP_COPY: Record<
  PlannerStepId,
  { label: string; title: string; description: string }
> = {
  mood: {
    label: "Mood",
    title: "How are you feeling right now?",
    description: "",
  },
  gratitude: {
    label: "Gratitude",
    title: "What are you grateful for?",
    description: "",
  },
  intention: {
    label: "Intention",
    title: "What should guide today?",
    description: "",
  },
  priorities: {
    label: "Priorities",
    title: "Set your priorities",
    description: "",
  },
  timeline: {
    label: "Shape your day",
    title: "Schedule your day",
    description: "",
  },
  overview: {
    label: "Your day",
    title: "Your day",
    description: "Planned last night. Start your day with it, or adjust it first.",
  },
};

/** Titles the evening's planning of tomorrow asks instead of today's. */
const TOMORROW_TITLES: Partial<Record<PlannerStepId, string>> = {
  intention: "What should guide tomorrow?",
  priorities: "What matters most tomorrow?",
  timeline: "Shape tomorrow",
};

/** The first plan opens on its priorities, so they ask rather than instruct. */
const FIRST_TITLES: Partial<Record<PlannerStepId, string>> = {
  priorities: "What matters most today?",
};

function stepCopy(flow: PlannerFlow, id: PlannerStepId) {
  const copy = STEP_COPY[id];
  const titles =
    flow === "tomorrow" ? TOMORROW_TITLES : flow === "first" ? FIRST_TITLES : {};
  return { ...copy, title: titles[id] ?? copy.title };
}

/**
 * The timeline always shows the whole day. The planner used to ask for day
 * hours first; the plan's stored day_start and day_end are left as they
 * are and no longer read here.
 */
const FULL_DAY_START = "00:00";
const FULL_DAY_END = "23:59";

/** Where the planner may be asked to open, via ?step= on the route. */
export type PlannerEntryPoint = "timeline";

/**
 * How long a priority's block runs before anyone sets a length.
 *
 * The roles are named once, in PRIORITY_LABELS ("Main focus", "Second
 * task", "Recharge"), so the timeline, the block editor and the review step
 * call them the same thing.
 */
const OUTCOME_META: Record<DayPlanOutcomeRole, { defaultDuration: number }> = {
  must_win: { defaultDuration: 90 },
  progress: { defaultDuration: 60 },
  health: { defaultDuration: 45 },
};

/**
 * Journal names as the anchor list shows them.
 *
 * A copied template keeps its original's name, so two "Weekly Review" rows
 * could not be told apart. Only names that occur more than once get a note,
 * saying which one is the built-in template and which is the user's own.
 */
export function journalAnchorTitles(
  journals: readonly Pick<TodayPlannerJournal, "id" | "name" | "isSystem">[]
): Map<string, string> {
  const counts = new Map<string, number>();
  for (const journal of journals) {
    const key = journal.name.trim().toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const titles = new Map<string, string>();
  const seen = new Map<string, number>();
  for (const journal of journals) {
    const key = journal.name.trim().toLowerCase();
    if ((counts.get(key) ?? 0) < 2) {
      titles.set(journal.id, journal.name);
      continue;
    }
    if (journal.isSystem) {
      titles.set(journal.id, `${journal.name} (standard)`);
      continue;
    }
    const index = (seen.get(key) ?? 0) + 1;
    seen.set(key, index);
    const ownCount = journals.filter(
      (item) => !item.isSystem && item.name.trim().toLowerCase() === key
    ).length;
    titles.set(
      journal.id,
      ownCount > 1 ? `${journal.name} (your copy ${index})` : `${journal.name} (your copy)`
    );
  }
  return titles;
}

function fingerprint(value: PlannerDraft) {
  return JSON.stringify(value);
}

function draftKey(userId: string, date: string) {
  return `lifequest:today-plan:${userId}:${date}`;
}

/**
 * Reads a draft back from sessionStorage.
 *
 * Drafts from before the anchors step was folded into the timeline carry no
 * step, or an index into the old six steps; resolvePlannerStep maps both.
 */
export function normalizeDraft(value: unknown): StoredDraft | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Partial<PlannerDraft> & { step?: unknown; flow?: unknown };
  if (!Array.isArray(candidate.blocks) || !candidate.metadata) return null;

  const metadata = parseTodayPlanNotes(
    serializeTodayPlanNotes(candidate.metadata)
  ).metadata;
  const blocks = candidate.blocks.filter((block): block is DayPlanBlock => {
    if (typeof block !== "object" || block === null) return false;
    const item = block as Partial<DayPlanBlock>;
    return (
      typeof item.id === "string" &&
      typeof item.title === "string" &&
      typeof item.start_time === "string" &&
      typeof item.end_time === "string" &&
      typeof item.category === "string"
    );
  });

  return metadata
    ? {
        metadata,
        blocks,
        step: resolvePlannerStep(candidate.step),
        flow: isPlannerFlow(candidate.flow) ? candidate.flow : null,
      }
    : null;
}

function roleOutcome(
  metadata: TodayPlanMetadata,
  role: DayPlanOutcomeRole
) {
  return metadata.outcomes.find((outcome) => outcome.role === role) ?? null;
}

/** The block for a task added from "Add to your day", or a plain-text one. */
function taskBlock(
  entry: Extract<AddEntry, { kind: "task" }>
): DayPlanBlock {
  return {
    id: planBlockId(),
    start_time: entry.startTime,
    end_time: entry.endTime,
    title: entry.title,
    category: "deep_work" as DayPlanCategory,
    mission_type: "side_quest",
    source_type: entry.task ? "task" : "manual",
    source_id: entry.task?.id ?? null,
  };
}

export function TodayPlanner({
  userId,
  date,
  calendarToday,
  timezone,
  dateLabel,
  initialBlocks,
  initialNotes,
  tasks,
  habits,
  journals,
  workoutsEnabled,
  calendarEventsEnabled = false,
  startAt,
  flow: initialFlow = "today",
  carryOver,
  weeklyOutcomes,
  embedded = false,
  returnHref = "/dashboard",
}: TodayPlannerProps) {
  const router = useRouter();
  const addXp = useUserStore((state) => state.addXp);
  const updateStreak = useUserStore((state) => state.updateStreak);
  const notifyStreakExtended = useUserStore(
    (state) => state.notifyStreakExtended
  );
  const supabase = useMemo(() => createClient(), []);
  const parsedNotes = useMemo(
    () => parseTodayPlanNotes(initialNotes),
    [initialNotes]
  );
  // The review's focus is part of the starting state, so opening and
  // closing without a change is not an unsaved edit. A stored main focus
  // and a restored draft both win over it.
  const carriedFocus = carryOver?.focus ?? null;
  const initialMetadata = useMemo(
    () =>
      withCarriedFocus(
        parsedNotes.metadata ?? createDefaultTodayPlanMetadata(),
        carriedFocus
      ),
    [parsedNotes.metadata, carriedFocus]
  );
  const initialFingerprint = useRef(
    fingerprint({ metadata: initialMetadata, blocks: initialBlocks })
  );
  const [metadata, setMetadata] =
    useState<TodayPlanMetadata>(initialMetadata);
  const [blocks, setBlocks] = useState<DayPlanBlock[]>(initialBlocks);
  const [flow, setFlow] = useState<PlannerFlow>(initialFlow);
  const steps = plannerStepsFor(flow);
  const [step, setStep] = useState(() =>
    startAt === "timeline" ? plannerStepsFor(initialFlow).indexOf("timeline") : 0
  );
  const stepId = steps[step];
  const copy = stepCopy(flow, stepId);
  // Editing an existing plan: the timeline with a Save button, no steps.
  const editMode = startAt === "timeline";
  const [savedAt, setSavedAt] = useState<string | null>(null);
  // Seeded from the server-loaded prop, then grown locally so a task created
  // inline from any outcome's combobox shows up immediately in the other
  // two comboboxes without a round trip back to the server.
  const [taskList, setTaskList] = useState<TodayPlannerTask[]>(tasks);
  const [creatingRole, setCreatingRole] = useState<DayPlanOutcomeRole | null>(
    null
  );
  const [createTaskError, setCreateTaskError] = useState<{
    role: DayPlanOutcomeRole;
    message: string;
  } | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // State lags a render behind a second tap on Save; the ref does not, so a
  // double tap cannot send the plan twice.
  const savingRef = useRef(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addRequest, setAddRequest] = useState<AddRequest>({});
  const [creatingTask, setCreatingTask] = useState(false);
  const [addTaskError, setAddTaskError] = useState<string | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState(false);

  const currentDraft = useMemo(
    () => ({ metadata, blocks }),
    [blocks, metadata]
  );
  const isDirty = fingerprint(currentDraft) !== initialFingerprint.current;
  const mainOutcome = roleOutcome(metadata, "must_win");
  // The main focus is still the text the Evening Review named.
  const focusFromReview =
    Boolean(carriedFocus?.trim()) &&
    mainOutcome?.task_id === null &&
    mainOutcome.title.trim() === carriedFocus?.trim();
  const calendar = useCalendarEvents(date, calendarEventsEnabled);
  const fixedEvents = calendar.events;
  const problems = findTodayPlanBlockProblems(blocks, fixedEvents);
  const canCommit =
    Boolean(mainOutcome?.title.trim()) &&
    problems.invalidBlockIds.length === 0 &&
    problems.overlappingBlockIds.length === 0 &&
    problems.fixedOverlapBlockIds.length === 0 &&
    !saving;

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(draftKey(userId, date));
      if (stored) {
        const recovered = normalizeDraft(JSON.parse(stored));
        if (recovered) {
          setMetadata(recovered.metadata);
          setBlocks(recovered.blocks);
          setRestoredDraft(true);
          // Back where it was left, but never past a step whose answer
          // the draft is missing. The editor has no steps to return to.
          if (!editMode) {
            const mountSteps = plannerStepsFor(initialFlow);
            // A draft left in another flow keeps its answers but starts this
            // flow from the top; drafts from before flows count as today's.
            const sameFlow = (recovered.flow ?? "today") === initialFlow;
            const resumeAt = earlierStep(
              (sameFlow ? recovered.step : null) ?? mountSteps[0],
              furthestStepFor(recovered.metadata, initialFlow),
              initialFlow
            );
            setStep(mountSteps.indexOf(resumeAt));
          }
        } else {
          sessionStorage.removeItem(draftKey(userId, date));
        }
      }
    } catch {
      sessionStorage.removeItem(draftKey(userId, date));
    } finally {
      setDraftReady(true);
    }
    // Restores once per user and day; editMode and initialFlow are fixed for the mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, userId]);

  useEffect(() => {
    if (!draftReady) return;
    if (!isDirty) {
      sessionStorage.removeItem(draftKey(userId, date));
      return;
    }
    const stored: StoredDraft = { ...currentDraft, step: stepId, flow };
    sessionStorage.setItem(draftKey(userId, date), JSON.stringify(stored));
  }, [currentDraft, date, draftReady, flow, isDirty, stepId, userId]);

  useEffect(() => {
    if (!isDirty) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [isDirty]);

  function updateMetadata(patch: Partial<TodayPlanMetadata>) {
    setMetadata((current) => ({ ...current, ...patch }));
    setStepError(null);
  }

  function toggleMoodReason(id: string) {
    setMetadata((current) => ({
      ...current,
      mood_reasons: current.mood_reasons.includes(id)
        ? current.mood_reasons.filter((item) => item !== id)
        : [...current.mood_reasons, id],
    }));
    setStepError(null);
  }

  function updateOutcome(
    role: DayPlanOutcomeRole,
    patch: Partial<TodayPlanOutcome>
  ) {
    setMetadata((current) => {
      const existing = roleOutcome(current, role) ?? {
        id: `outcome-${role}`,
        role,
        title: "",
        task_id: null,
        duration_minutes: OUTCOME_META[role].defaultDuration,
      };
      const next = { ...existing, ...patch, role };
      return {
        ...current,
        outcomes: [
          ...current.outcomes.filter((outcome) => outcome.role !== role),
          next,
        ],
      };
    });
    setStepError(null);
  }

  function removeOutcome(role: DayPlanOutcomeRole) {
    setMetadata((current) => ({
      ...current,
      outcomes: current.outcomes.filter((outcome) => outcome.role !== role),
    }));
    setStepError(null);
  }

  /**
   * Links a task to a role for today.
   *
   * Only the plan changes: the task's own record, its due date included, is
   * not touched, since planning a task into today is not the same as making
   * it due today. A task already holding another role is refused, so one
   * task cannot be both the main focus and the second task.
   */
  function assignTaskToRole(role: DayPlanOutcomeRole, task: TodayPlannerTask) {
    if (
      metadata.outcomes.some(
        (outcome) => outcome.role !== role && outcome.task_id === task.id
      )
    ) {
      return;
    }
    updateOutcome(role, {
      title: task.title,
      task_id: task.id,
      duration_minutes:
        task.estimateMinutes ?? OUTCOME_META[role].defaultDuration,
    });
  }

  /**
   * Creates a real task from a title, with no due date.
   *
   * Shared by the priority picker and "Add to your day". Resolves null when
   * the insert failed, so the caller keeps its dialog and the typed title.
   */
  async function createPlannerTask(
    title: string
  ): Promise<TodayPlannerTask | null> {
    const trimmed = title.trim();
    if (!trimmed) return null;
    try {
      const created = await createTask(supabase, userId, { title: trimmed });
      const plannerTask: TodayPlannerTask = {
        id: created.id,
        title: created.title,
        dueDate: created.due_date,
        priority: created.priority,
        isOverdue: false,
        estimateMinutes: null,
      };
      setTaskList((current) => [plannerTask, ...current]);
      return plannerTask;
    } catch (error) {
      console.error("Failed to create task from Today Plan", error);
      return null;
    }
  }

  async function createAndAssignTask(
    role: DayPlanOutcomeRole,
    title: string
  ): Promise<boolean> {
    if (!title.trim() || creatingRole) return false;

    setCreatingRole(role);
    setCreateTaskError(null);
    try {
      const created = await createPlannerTask(title);
      if (!created) {
        setCreateTaskError({
          role,
          message: "Could not create the task. Please try again.",
        });
        return false;
      }
      assignTaskToRole(role, created);
      return true;
    } finally {
      setCreatingRole(null);
    }
  }

  async function createTaskForDay(
    title: string
  ): Promise<TodayPlannerTask | null> {
    if (creatingTask) return null;
    setCreatingTask(true);
    setAddTaskError(null);
    try {
      const created = await createPlannerTask(title);
      if (!created) {
        setAddTaskError("Could not create the task. Please try again.");
      }
      return created;
    } finally {
      setCreatingTask(false);
    }
  }

  function openAdd(request: AddRequest = {}) {
    setAddRequest(request);
    setAddTaskError(null);
    setAddOpen(true);
  }

  /**
   * Puts what "Add to your day" returned into the plan.
   *
   * Each path is safe to repeat: a task already on the timeline is retimed
   * rather than added twice, and habits and reflections go through
   * reserveAnchorBlock and keepAnchorFlexible, which never duplicate.
   */
  function addToDay(entry: AddEntry) {
    setStepError(null);
    if (entry.kind === "anchor") {
      const state = { metadata, blocks };
      const next =
        entry.mode === "flexible"
          ? keepAnchorFlexible(state, entry.anchor)
          : reserveAnchorBlock(
              state,
              entry.anchor,
              entry.startTime,
              entry.endTime
            );
      setMetadata(next.metadata);
      setBlocks(next.blocks);
      return;
    }

    if (entry.kind === "break") {
      setBlocks((current) => [
        ...current,
        {
          id: planBlockId(),
          start_time: entry.startTime,
          end_time: entry.endTime,
          title: entry.title,
          category: "break",
          mission_type: "recovery",
          source_type: "manual",
          source_id: null,
        },
      ]);
      return;
    }

    // A general block is only a time on the day: no mission, no link.
    if (entry.kind === "general") {
      setBlocks((current) => [
        ...current,
        {
          id: planBlockId(),
          start_time: entry.startTime,
          end_time: entry.endTime,
          title: entry.title,
          category: "other",
          source_type: "manual",
          source_id: null,
        },
      ]);
      return;
    }

    setBlocks((current) => {
      const existing = entry.task
        ? current.find(
            (block) =>
              block.source_type === "task" && block.source_id === entry.task?.id
          )
        : undefined;
      if (existing) {
        return current.map((block) =>
          block.id === existing.id
            ? { ...block, start_time: entry.startTime, end_time: entry.endTime }
            : block
        );
      }
      return [...current, taskBlock(entry)];
    });
  }

  function removeAnchor(anchor: TodayPlanAnchor) {
    const next = removeAnchorFromPlan({ metadata, blocks }, anchor);
    setMetadata(next.metadata);
    setBlocks(next.blocks);
  }

  /** The anchor a habit or reflection block was reserved for. */
  function anchorForBlock(block: DayPlanBlock): TodayPlanAnchor | undefined {
    return [...metadata.anchors, ...anchorOptions].find(
      (anchor) =>
        anchor.source_type === block.source_type &&
        (anchor.source_id ?? anchor.id) === block.source_id
    );
  }

  /**
   * Takes a block out of today's plan.
   *
   * For a habit or reflection the anchor goes too, so it does not quietly
   * reappear under "Also today". The task, habit or template behind the
   * block is a separate record and is never touched.
   */
  function removeBlock(block: DayPlanBlock) {
    const anchor = anchorForBlock(block);
    if (anchor) {
      removeAnchor(anchor);
    } else {
      setBlocks((current) => current.filter((item) => item.id !== block.id));
    }
    setStepError(null);
  }

  function validateCurrentStep() {
    if (stepId === "mood" && !metadata.mood) {
      return "Pick how you are feeling before moving on.";
    }
    if (stepId === "gratitude" && gratitudeToSave(metadata.gratitude).length === 0) {
      return "Write down one thing you are grateful for before moving on.";
    }
    if (stepId === "priorities" && !mainOutcome?.title.trim()) {
      return "Choose your main focus before moving on.";
    }
    if (stepId === "timeline" && problems.invalidBlockIds.length > 0) {
      return "A block needs attention: every block needs a title and an end time after its start. Tap the red block to fix it.";
    }
    if (stepId === "timeline" && problems.overlappingBlockIds.length > 0) {
      return "Two blocks overlap. Choose “Space them out”, or change a start or end time.";
    }
    if (stepId === "timeline" && problems.fixedOverlapBlockIds.length > 0) {
      return "A block overlaps a calendar event. Choose “Space them out”, or move the block.";
    }
    return null;
  }

  /** The current minute of the planned day; undefined unless that day is today. */
  function minutesIntoPlannedDay() {
    const zone = timezone ?? "UTC";
    return dateInTimezone(new Date(), zone) === date
      ? minutesNowInTimezone(Date.now(), zone)
      : undefined;
  }

  function goNext() {
    const error = validateCurrentStep();
    if (error) {
      setStepError(error);
      return;
    }
    // The priorities become blocks on the way into the timeline. Safe to
    // repeat on every pass: a priority that already has a block keeps its
    // times and only follows a changed choice.
    if (stepId === "priorities") {
      setBlocks((current) =>
        buildTodayPlanSchedule({
          blocks: current,
          metadata,
          nowMinutes: minutesIntoPlannedDay(),
        })
      );
    }
    setStepError(null);
    setStep((current) => Math.min(current + 1, steps.length - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function goBack() {
    setStepError(null);
    setStep((current) => Math.max(current - 1, 0));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function requestClose() {
    if (isDirty) setCloseOpen(true);
    else router.push(returnHref);
  }

  function discardDraft() {
    sessionStorage.removeItem(draftKey(userId, date));
    setCloseOpen(false);
    router.push(returnHref);
  }

  /**
   * Saves an edited plan in place and stays on the timeline.
   *
   * Unlike the ritual's last step this does not ask for a main priority:
   * moving a block in a plan that predates the priorities step must not be
   * refused for a reason the editor never shows. The ritual timestamp is
   * kept, or set now if the plan never had one, since a saved plan is a
   * planned day either way. For tomorrow's plan the ritual timestamp is left
   * alone and the planned-ahead stamp is kept or set.
   */
  async function savePlanEdits() {
    if (savingRef.current) return;
    const error = validateCurrentStep();
    if (error) {
      setStepError(error);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    setStepError(null);
    const now = new Date().toISOString();
    // Tomorrow's plan is confirmed only by the morning check-in, so editing
    // it never marks the ritual done; it stays a plan made ahead.
    const savedMetadata: TodayPlanMetadata = {
      ...metadata,
      outcomes: metadata.outcomes.filter((outcome) => outcome.title.trim()),
      ritual_completed_at:
        flow === "tomorrow"
          ? metadata.ritual_completed_at
          : metadata.ritual_completed_at ?? now,
      planned_ahead_at:
        flow === "tomorrow" ? metadata.planned_ahead_at ?? now : metadata.planned_ahead_at,
    };
    try {
      await upsertDayPlan(supabase, userId, {
        plan_date: date,
        blocks,
        notes: serializeTodayPlanNotes(savedMetadata, parsedNotes.legacyNotes),
      });
      setMetadata(savedMetadata);
      initialFingerprint.current = fingerprint({
        metadata: savedMetadata,
        blocks,
      });
      sessionStorage.removeItem(draftKey(userId, date));
      setSavedAt(
        new Intl.DateTimeFormat("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        }).format(new Date())
      );
      window.dispatchEvent(new CustomEvent("lifequest-data-updated"));
      // The plan's blocks go to Google Calendar for an admin who connected it
      // (docs/features/google-calendar-sync.md); never awaited.
      requestCalendarSync();
      router.refresh();
    } catch (error) {
      console.error("Failed to save today plan", error);
      setSaveError(
        "Not saved. Your changes are still here in this tab. Check your connection and save again."
      );
      // Save sits in the footer and the message at the end of the page; on
      // a phone it would land out of sight, as if nothing had happened.
      requestAnimationFrame(() =>
        document
          .getElementById("plan-save-error")
          ?.scrollIntoView?.({ block: "center", behavior: "smooth" })
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  /**
   * Stores a confirmed plan: writes it, counts the day for the streak,
   * syncs the calendar and leaves. Shared by the ritual's last step and the
   * check-in's "Start my day"; the caller has run its own checks.
   */
  async function persistCommittedPlan(committedMetadata: TodayPlanMetadata) {
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);

    try {
      const saved = await upsertDayPlan(supabase, userId, {
        plan_date: date,
        blocks,
        notes: serializeTodayPlanNotes(
          committedMetadata,
          parsedNotes.legacyNotes
        ),
      });
      // A planned day earns XP and counts for the streak like a journal
      // entry. The plan is already saved at this point, so a failure here is logged and
      // does not undo or block it.
      try {
        const settled = await recordPlannedDay(supabase, {
          userId,
          date,
          planId: saved?.id ?? null,
        });
        // The top bar and the celebration follow at once, as after a
        // journal entry. StreakOverlay lives in the app layout, so it opens
        // on the page the planner returns to.
        if (settled.xpEarned > 0) {
          addXp(settled.xpEarned, settled.totalXp - settled.xpEarned);
        }
        updateStreak(settled.streak);
        if (settled.celebration) notifyStreakExtended(settled.celebration);
      } catch (streakError) {
        console.error("Failed to count the planned day", streakError);
      }
      sessionStorage.removeItem(draftKey(userId, date));
      // The plan's blocks go to Google Calendar for an admin who connected it
      // (docs/features/google-calendar-sync.md); never awaited.
      requestCalendarSync();
      window.dispatchEvent(new CustomEvent("lifequest-data-updated"));
      router.push(returnHref);
      router.refresh();
    } catch (error) {
      console.error("Failed to commit today plan", error);
      setSaveError(
        "Your plan is still safe in this tab, but it could not be saved. Check your connection and retry."
      );
      requestAnimationFrame(() =>
        document
          .getElementById("plan-save-error")
          ?.scrollIntoView?.({ block: "center", behavior: "smooth" })
      );
      // Only a failure frees Save again; after success the page is leaving.
      savingRef.current = false;
    } finally {
      setSaving(false);
    }
  }

  async function commitPlan() {
    if (savingRef.current) return;
    // The timeline is the last step, so its checks run here instead of on
    // the way to a review step.
    const error = validateCurrentStep();
    if (error) {
      setStepError(error);
      return;
    }
    if (!canCommit) {
      setStepError(
        "Resolve the highlighted plan issues before committing the day."
      );
      return;
    }
    await persistCommittedPlan({
      ...metadata,
      gratitude: gratitudeToSave(metadata.gratitude),
      outcomes: metadata.outcomes.filter((outcome) => outcome.title.trim()),
      ritual_completed_at: new Date().toISOString(),
    });
  }

  /** The check-in's "Start my day": confirms the plan made the evening before, as it is. */
  async function startMyDay() {
    if (savingRef.current) return;
    await persistCommittedPlan({
      ...metadata,
      gratitude: gratitudeToSave(metadata.gratitude),
      outcomes: metadata.outcomes.filter((outcome) => outcome.title.trim()),
      ritual_completed_at: new Date().toISOString(),
    });
  }

  /**
   * The evening flow's last step: stores tomorrow's plan as planned ahead.
   * Not a confirmed day, so no ritual timestamp, no streak and no XP; the
   * morning check-in confirms it.
   */
  async function saveTomorrowPlan() {
    if (savingRef.current) return;
    const error = validateCurrentStep();
    if (error) {
      setStepError(error);
      return;
    }
    if (!canCommit) {
      setStepError("Resolve the highlighted plan issues before saving tomorrow's plan.");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    const plannedMetadata: TodayPlanMetadata = {
      ...metadata,
      outcomes: metadata.outcomes.filter((outcome) => outcome.title.trim()),
      planned_ahead_at: metadata.planned_ahead_at ?? new Date().toISOString(),
    };
    try {
      await upsertDayPlan(supabase, userId, {
        plan_date: date,
        blocks,
        notes: serializeTodayPlanNotes(plannedMetadata, parsedNotes.legacyNotes),
      });
      sessionStorage.removeItem(draftKey(userId, date));
      requestCalendarSync();
      window.dispatchEvent(new CustomEvent("lifequest-data-updated"));
      router.push(returnHref);
      router.refresh();
    } catch (error) {
      console.error("Failed to save tomorrow's plan", error);
      setSaveError(
        "Your plan is still safe in this tab, but it could not be saved. Check your connection and retry."
      );
      requestAnimationFrame(() =>
        document
          .getElementById("plan-save-error")
          ?.scrollIntoView?.({ block: "center", behavior: "smooth" })
      );
      savingRef.current = false;
    } finally {
      setSaving(false);
    }
  }

  /** The check-in's "Adjust plan": the full ritual from the priorities, answers kept. */
  function adjustPlan() {
    setStepError(null);
    setFlow("today");
    setStep(plannerStepsFor("today").indexOf("priorities"));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Said before saving, as the journal does; a day confirmed earlier has
  // already been paid for.
  const reward = parsedNotes.metadata?.ritual_completed_at
    ? ""
    : ` · +${DAILY_PLAN_XP} XP`;

  const journalTitles = journalAnchorTitles(journals);
  const anchorOptions: TodayPlanAnchor[] = [
    ...habits.map((habit) => ({
      id: `habit-${habit.id}`,
      source_type: "habit" as const,
      source_id: habit.id,
      title: habit.name,
      emoji: habit.emoji,
      duration_minutes: 15,
    })),
    ...journals.map((journal) => ({
      id: `journal-${journal.id}`,
      source_type: "journal" as const,
      source_id: journal.id,
      title: journalTitles.get(journal.id) ?? journal.name,
      emoji: journal.icon,
      duration_minutes: 10,
    })),
    ...(workoutsEnabled
      ? [
          {
            id: "workout-daily-anchor",
            source_type: "workout" as const,
            source_id: null,
            title: "Training session",
            emoji: "🏋️",
            duration_minutes: 75,
          },
        ]
      : []),
  ];


  const sortedBlocks = blocks
    .slice()
    .sort((a, b) => a.start_time.localeCompare(b.start_time));

  const selectedBlock =
    blocks.find((block) => block.id === selectedBlockId) ?? null;

  // Blocks the axis cannot draw, because their times do not parse or run
  // backwards. The editor still reaches them through the list below it.
  const unplaceableBlocks = sortedBlocks.filter((block) => {
    const start = timeToMinutes(block.start_time);
    const end = timeToMinutes(block.end_time);
    return !Number.isFinite(start) || !Number.isFinite(end) || end <= start;
  });

  const headerStatus = editMode ? (
    <span
      role="status"
      className={cn(
        "flex items-center gap-1.5 text-sm font-medium",
        saveError && isDirty
          ? "text-destructive"
          : isDirty
            ? "text-amber-800 dark:text-amber-200"
            : "text-muted-foreground"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-2 rounded-full",
          saveError && isDirty
            ? "bg-destructive"
            : isDirty
              ? "bg-amber-500"
              : "bg-primary"
        )}
      />
      {saving
        ? "Saving…"
        : saveError && isDirty
          ? "Not saved"
          : isDirty
          ? "Unsaved changes"

          : savedAt
            ? `Saved at ${savedAt}`
            : "All changes saved"}
    </span>
  ) : (
    <span className="text-right text-sm font-medium text-muted-foreground">
      <span className="hidden sm:inline">{copy.label} · </span>
      Step {step + 1} of {steps.length}
    </span>
  );

  const footerActions = (
    <>
      <Button
        type="button"
        variant="ghost"
        size="lg"
        onClick={step === 0 || editMode ? requestClose : goBack}
      >
        <ArrowLeft className="mr-1.5 size-4" />
        {step === 0 || editMode ? "Dashboard" : "Back"}
      </Button>

      {editMode ? (
        <Button
          type="button"
          size="lg"
          onClick={() => void savePlanEdits()}
          disabled={saving || !isDirty}
          className="h-12"
        >
          <Check className="mr-1.5 size-4" />
          {saving ? "Saving…" : isDirty ? "Save plan" : "Saved"}
        </Button>
      ) : step < steps.length - 1 ? (
        <Button type="button" size="lg" onClick={goNext} className="h-12">
          Next
          <ArrowRight className="ml-1.5 size-4" />
        </Button>
      ) : flow === "tomorrow" ? (
        <Button type="button" size="lg" onClick={() => void saveTomorrowPlan()} disabled={saving} className="h-12">
          <Check className="mr-1.5 size-4" />
          {saving ? "Saving…" : saveError ? "Retry save" : "Save plan for tomorrow"}
        </Button>
      ) : flow === "checkin" ? (
        <Button type="button" size="lg" onClick={() => void startMyDay()} disabled={saving} className="h-12">
          <Check className="mr-1.5 size-4" />
          {saving ? "Saving…" : saveError ? "Retry save" : `Start my day${reward}`}
        </Button>
      ) : (
        <Button type="button" size="lg" onClick={() => void commitPlan()} disabled={saving} className="h-12">
          <Check className="mr-1.5 size-4" />
          {saving ? "Saving…" : saveError ? "Retry save" : `Save plan${reward}`}
        </Button>
      )}
    </>
  );

  return (
    <StepFlowShell
      embedded={embedded}
      closeLabel="Close daily planning"
      onClose={requestClose}
      title={
        editMode
          ? flow === "tomorrow" ? "Edit tomorrow's plan" : "Edit today's plan"
          : flow === "tomorrow" ? "Tomorrow's Plan" : "Today's Plan"
      }
      subtitle={dateLabel}
      status={headerStatus}
      stepCount={steps.length}
      activeStep={step}
      hideProgress={editMode}
      footer={footerActions}
    >
      {restoredDraft && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-blue-500/25 bg-blue-500/8 p-3 text-sm">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-blue-600 dark:text-blue-300" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">Your unfinished plan was restored.</p>
            <p className="text-xs text-muted-foreground">
              Nothing was written to the database while you were planning.
            </p>
          </div>
          <button
            type="button"
            className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground"
            onClick={() => setRestoredDraft(false)}
          >
            Dismiss
          </button>
        </div>
      )}

      <section aria-labelledby={`planner-step-${step}`}>
        <div className="mb-7 max-w-2xl">
          <h1
            id={`planner-step-${step}`}
            className="text-[1.75rem] leading-tight font-semibold tracking-tight sm:text-[2rem]"
          >
            {editMode
              ? flow === "tomorrow" ? "Your plan for tomorrow" : "Your plan for today"
              : copy.title}
          </h1>
          {(editMode || copy.description) && (
            <p className="mt-2 text-base leading-relaxed text-muted-foreground">
              {editMode
                ? "Move, lengthen or add blocks, then save. Tap a block for exact times."
                : copy.description}
            </p>
          )}
          {editMode && flow !== "tomorrow" && (
            <p className="mt-2 text-sm">
              <Link
                href="?step=ritual"
                className="font-medium text-primary underline underline-offset-4"
              >
                Start the full daily ritual instead
              </Link>
              <span className="text-muted-foreground">
                {" "}
                (mood, intention, priorities)
              </span>
            </p>
          )}
        </div>

        {stepId === "mood" && (
          <div className="mx-auto grid w-full max-w-2xl gap-5">
            <Card className="rounded-3xl">
              <CardContent className="space-y-4 p-5 sm:p-6">
                <MoodSelector
                  options={DEFAULT_MOOD_OPTIONS}
                  value={metadata.mood}
                  onChange={(mood) => updateMetadata({ mood })}
                />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Required. How a day starts changes what is reasonable to
                  plan into it.
                </p>

                {/* Only after there is a feeling to explain -- asking why
                    before asking whether puts the answer first. */}
                {metadata.mood && (
                  <div className="space-y-3 border-t pt-4">
                    <p className="text-sm font-semibold">Why is that?</p>

                    <div className="flex flex-wrap gap-2">
                      {MOOD_REASONS.map((reason) => {
                        const chosen = metadata.mood_reasons.includes(
                          reason.id
                        );
                        return (
                          <button
                            key={reason.id}
                            type="button"
                            aria-pressed={chosen}
                            onClick={() => toggleMoodReason(reason.id)}
                            className={cn(
                              "flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors",
                              chosen
                                ? "border-primary/35 bg-primary/10 text-primary"
                                : "border-border/60 bg-background/70 hover:border-primary/25"
                            )}
                          >
                            <span aria-hidden="true" className="text-base">
                              {reason.emoji}
                            </span>
                            {reason.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="plan-mood-reason-note"
                        className="text-xs font-medium text-muted-foreground"
                      >
                        Something else
                      </label>
                      <Input
                        id="plan-mood-reason-note"
                        value={metadata.mood_reason_note}
                        onChange={(event) =>
                          updateMetadata({
                            mood_reason_note: event.target.value,
                          })
                        }
                        maxLength={MOOD_REASON_NOTE_MAX}
                        placeholder="In your own words"
                        className="h-11 rounded-xl"
                      />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {stepId === "gratitude" && (
          <PlanGratitude
            lines={metadata.gratitude}
            onChange={(gratitude) => updateMetadata({ gratitude })}
            missing={
              Boolean(stepError) && gratitudeToSave(metadata.gratitude).length === 0
            }
          />
        )}

        {stepId === "intention" && (
          <div className="mx-auto grid w-full max-w-2xl gap-5">
            <Card className="rounded-3xl">
              <CardContent className="space-y-3 p-5 sm:p-6">
                {/* The step heading already asks the question, so repeating
                    it on screen would be noise -- but the field still needs
                    a name for anyone not reading the heading. */}
                <label htmlFor="plan-intention" className="sr-only">
                  {copy.title}
                </label>
                <Textarea
                  id="plan-intention"
                  value={metadata.intention}
                  onChange={(event) =>
                    updateMetadata({ intention: event.target.value })
                  }
                  maxLength={500}
                  placeholder="Example: Focus on the important stuff."
                  className="min-h-32 rounded-2xl bg-background/80 text-base"
                />
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{metadata.intention.length}/500</span>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {stepId === "priorities" && (
          <TodayPriorities
            outcomes={metadata.outcomes}
            tasks={taskList}
            today={calendarToday ?? date}
            day={flow === "tomorrow" ? "tomorrow" : "today"}
            mainMissing={Boolean(stepError) && !mainOutcome?.title.trim()}
            creatingRole={creatingRole}
            createError={createTaskError}
            onSelectTask={assignTaskToRole}
            onCreateTask={createAndAssignTask}
            onUseText={(role, title) =>
              updateOutcome(role, { title, task_id: null })
            }
            onDurationChange={(role, minutes) =>
              updateOutcome(role, { duration_minutes: minutes })
            }
            onRemove={removeOutcome}
            focusHint={focusFromReview}
            carryOverTasks={carryOver?.openTasks ?? []}
            carryOverLabel={
              carryOver?.source === "today"
                ? "Still open from today"
                : "Still open from yesterday"
            }
            weeklyOutcomes={weeklyOutcomes}
          />
        )}

        {stepId === "timeline" && (
          <div className="w-full max-w-3xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <Button
                type="button"
                size="lg"
                onClick={() => openAdd()}
                className="h-12 rounded-xl px-5 text-base sm:h-11"
              >
                <Plus aria-hidden="true" className="size-5" />
                Add to your day
              </Button>
              <p className="text-sm text-muted-foreground">
                Tasks, habits, reflections, breaks or anything else.
              </p>
            </div>

            {(problems.overlappingBlockIds.length > 0 ||
              problems.fixedOverlapBlockIds.length > 0) && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/35 bg-destructive/8 p-3 text-sm">
                <TriangleAlert
                  aria-hidden="true"
                  className="size-4 shrink-0 text-destructive"
                />
                <p className="min-w-0 flex-1">
                  {problems.fixedOverlapBlockIds.length > 0
                    ? "A block overlaps a calendar event."
                    : "Two blocks want the same minutes."}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setBlocks((current) => resolveOverlaps(current, fixedEvents));
                    setStepError(null);
                  }}
                >
                  Space them out
                </Button>
              </div>
            )}

            {calendar.status === "failed" && (
              <p className="text-sm text-muted-foreground">
                Calendar events couldn&apos;t be loaded. Your plan works without them.
              </p>
            )}
            {calendar.status === "expired" && (
              <p className="text-sm text-muted-foreground">
                Google Calendar access expired. Reconnect in{" "}
                <Link
                  href="/settings"
                  className="font-medium text-primary underline underline-offset-4"
                >
                  Settings
                </Link>
                .
              </p>
            )}

            <div>
              <PlanTimeline
                blocks={blocks}
                dayStart={FULL_DAY_START}
                dayEnd={FULL_DAY_END}
                invalidBlockIds={problems.invalidBlockIds}
                overlappingBlockIds={[
                  ...problems.overlappingBlockIds,
                  ...problems.fixedOverlapBlockIds,
                ]}
                fixedEvents={fixedEvents}
                allDayEvents={calendar.allDay}
                clock={timezone ? { date, timezone } : undefined}
                selectedId={selectedBlockId}
                onSelect={setSelectedBlockId}
                onChange={(next) => {
                  setBlocks(next);
                  setStepError(null);
                }}
                onCreateBlock={(startTime) => {
                  const start = timeToMinutes(startTime);
                  const next = occupiedSpans(blocks, fixedEvents).find(
                    (span) => span.startMinutes >= start
                  );
                  openAdd({
                    startMinutes: start,
                    roomMinutes: (next?.startMinutes ?? 24 * 60 - 1) - start,
                  });
                }}
              />

              {/* A block with an unreadable time cannot be drawn on a
                  time axis, so it would vanish exactly when it needs
                  fixing. Listed here until it is valid again. */}
              {unplaceableBlocks.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {unplaceableBlocks.map((block) => (
                    <li key={block.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedBlockId(block.id)}
                        className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl border border-destructive/55 bg-destructive/8 px-3 py-2 text-left text-sm"
                      >
                        <TriangleAlert className="size-4 shrink-0 text-destructive" />
                        <span className="min-w-0 flex-1 truncate">
                          {block.title || "Untitled block"}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          needs a valid time
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

          </div>
        )}

        {stepId === "overview" && (
          <PlanOverview
            intention={metadata.intention}
            outcomes={metadata.outcomes}
            blocks={blocks}
            onAdjust={adjustPlan}
            disabled={saving}
          />
        )}

      </section>

      {stepError && (
        <div
          role="alert"
          className="mt-6 flex items-start gap-2 rounded-2xl border border-destructive/35 bg-destructive/8 p-4 text-sm text-destructive"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {stepError}
        </div>
      )}
      {saveError && (
        <div
          id="plan-save-error"
          role="alert"
          className="mt-6 flex items-start gap-2 rounded-2xl border border-destructive/35 bg-destructive/8 p-4 text-sm text-destructive"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {saveError}
        </div>
      )}

      {/* The block's properties belong on top of the day, not underneath it:
          on a phone an editor below the axis is off-screen exactly when it
          opens, and the block it describes is no longer in view. */}
      <BlockEditorDialog
        block={selectedBlock}
        blocks={blocks}
        dayStart={FULL_DAY_START}
        dayEnd={FULL_DAY_END}
        fixedEvents={fixedEvents}
        onOpenChange={(open) => {
          if (!open) setSelectedBlockId(null);
        }}
        onApply={(next) => {
          setBlocks(next);
          setStepError(null);
        }}
        onRemove={removeBlock}
      />

      <AddToDayDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        request={addRequest}
        blocks={blocks}
        dayStart={FULL_DAY_START}
        dayEnd={FULL_DAY_END}
        fixedEvents={fixedEvents}
        allowFlexible={false}
        today={calendarToday ?? date}
        day={flow === "tomorrow" ? "tomorrow" : "today"}
        tasks={taskList}
        habits={habits}
        journals={journals}
        anchorOptions={anchorOptions}
        plannedAnchors={metadata.anchors}
        creatingTask={creatingTask}
        createTaskError={addTaskError}
        onCreateTask={createTaskForDay}
        onSubmit={addToDay}
      />

      <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
        <DialogContent className="bottom-0 top-auto max-w-none translate-y-0 rounded-b-none rounded-t-3xl sm:bottom-auto sm:top-1/2 sm:max-w-md sm:-translate-y-1/2 sm:rounded-2xl">
          <DialogHeader>
            <DialogTitle>
              {editMode ? "Leave without saving?" : "Leave daily planning?"}
            </DialogTitle>
            <DialogDescription>
              {editMode
                ? "Your changes are not saved yet. You can keep them as a draft in this tab, or throw them away."
                : "Your draft stays in this tab unless you explicitly discard it."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 pt-2">
            {editMode && (
              <Button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setCloseOpen(false);
                  await savePlanEdits();
                }}
              >
                Save plan
              </Button>
            )}
            <Button
              type="button"
              variant={editMode ? "outline" : "default"}
              onClick={() => setCloseOpen(false)}
            >
              Continue {editMode ? "editing" : "planning"}
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCloseOpen(false);
                router.push(returnHref);
              }}
            >
              Leave and keep draft
            </Button>
            <Button type="button" variant="destructive" onClick={discardDraft}>
              Discard draft
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </StepFlowShell>
  );
}
