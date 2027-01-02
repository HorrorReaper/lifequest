import {
  gratitudeToSave,
  isPlanStarted,
  type TodayPlanMetadata,
} from "@/lib/today-plan";

/**
 * The daily ritual's steps, in order.
 *
 * Daily anchors used to be a step of their own between priorities and the
 * timeline. Habits and reflections are now added from the timeline itself
 * ("Add to your day"). The review step after the timeline is gone too: the
 * plan is saved from the timeline. Gratitude, as Morning Reflection asks
 * it, follows the mood, so the ritual has five steps.
 */
export const PLANNER_STEP_IDS = [
  "mood",
  "gratitude",
  "intention",
  "priorities",
  "timeline",
] as const;

/**
 * A step of any flow. `overview` exists only in the morning check-in, so it
 * is not part of PLANNER_STEP_IDS, the today flow's order.
 */
export type PlannerStepId = (typeof PLANNER_STEP_IDS)[number] | "overview";

/** Which day `/plan` plans: `?day=tomorrow`, or today. */
export type PlanDay = "today" | "tomorrow";

/**
 * Which steps the planner runs: the full ritual for today, the evening's
 * planning of tomorrow, or the morning check-in that confirms a plan made
 * the evening before. `first` is today's plan for someone who has never
 * planned a day: what matters and when, without the questions around it.
 */
export type PlannerFlow = "today" | "tomorrow" | "checkin" | "first";

const FLOW_STEPS: Record<PlannerFlow, readonly PlannerStepId[]> = {
  today: PLANNER_STEP_IDS,
  tomorrow: ["intention", "priorities", "timeline"],
  checkin: ["mood", "gratitude", "overview"],
  first: ["priorities", "timeline"],
};

export function plannerStepsFor(flow: PlannerFlow): readonly PlannerStepId[] {
  return FLOW_STEPS[flow];
}

export function isPlannerFlow(value: unknown): value is PlannerFlow {
  return typeof value === "string" && Object.hasOwn(FLOW_STEPS, value);
}

/** Only the exact string "tomorrow" plans tomorrow; anything else is today. */
export function parsePlanDay(value: unknown): PlanDay {
  return value === "tomorrow" ? "tomorrow" : "today";
}

/** The six-step order drafts and links were written against before. */
const LEGACY_STEP_IDS = [
  "mood",
  "intention",
  "priorities",
  "anchors",
  "timeline",
  "review",
] as const;

/** Names other versions of the planner used for the same steps. */
const STEP_ALIASES: Record<string, PlannerStepId> = {
  anchors: "timeline",
  outcomes: "priorities",
  review: "timeline",
  commit: "timeline",
};

/**
 * Reads a stored or requested step, old names and indices included.
 *
 * A number is taken as an index into the six-step order, the only order a
 * stored index can come from; anything pointing at the old anchors step
 * lands on the timeline, where its contents went, and so does the old
 * review step, since the timeline is where the plan is saved now. Unknown
 * values give null.
 */
export function resolvePlannerStep(value: unknown): PlannerStepId | null {
  if (typeof value === "number") {
    if (!Number.isInteger(value)) return null;
    const legacy = LEGACY_STEP_IDS[value];
    return legacy ? resolvePlannerStep(legacy) : null;
  }
  if (typeof value !== "string") return null;
  if (value === "overview") return "overview";
  if ((PLANNER_STEP_IDS as readonly string[]).includes(value)) {
    return value as PlannerStepId;
  }
  return STEP_ALIASES[value] ?? null;
}

/**
 * The furthest step a plan may resume at.
 *
 * A restored draft reopens where it was left, but never past a step whose
 * required answer is missing: without a mood the ritual starts over,
 * without one thing to be grateful for it stops at gratitude, and without a
 * main focus it stops at the priorities.
 *
 * Each flow asks for its own answers: tomorrow and a first plan only a main
 * focus, the check-in a mood and one gratitude line.
 */
export function furthestStepFor(
  metadata: TodayPlanMetadata,
  flow: PlannerFlow = "today"
): PlannerStepId {
  const main = metadata.outcomes.find((outcome) => outcome.role === "must_win");
  const hasMain = Boolean(main?.title.trim());
  if (flow === "tomorrow" || flow === "first") return hasMain ? "timeline" : "priorities";
  if (!metadata.mood) return "mood";
  if (gratitudeToSave(metadata.gratitude).length === 0) return "gratitude";
  if (flow === "checkin") return "overview";
  return hasMain ? "timeline" : "priorities";
}

/** The earlier of two steps of `flow`; a step the flow does not have counts as its first. */
export function earlierStep(
  a: PlannerStepId,
  b: PlannerStepId,
  flow: PlannerFlow = "today"
): PlannerStepId {
  const steps = plannerStepsFor(flow);
  const position = (step: PlannerStepId) => Math.max(steps.indexOf(step), 0);
  return position(a) <= position(b) ? steps[position(a)] : steps[position(b)];
}

/**
 * Which flow `/plan` runs and whether it opens on the timeline editor.
 *
 * Tomorrow: the evening flow, on the timeline once that day has a plan.
 * Today: the check-in when the plan was made the evening before and is not
 * confirmed yet (unless the full ritual was asked for with `?step=ritual`),
 * the editor when the day has blocks, otherwise the full ritual -- or the
 * short one while nothing was ever planned, even when a link asks for the
 * ritual: the welcome card does, and its reader is who the short one is for.
 */
export function plannerEntryFor({
  day,
  metadata,
  blocks,
  requestedStep,
  plannedBefore = true,
}: {
  day: PlanDay;
  metadata: TodayPlanMetadata | null;
  blocks: readonly unknown[];
  requestedStep?: string;
  /** Whether any other day was ever planned. */
  plannedBefore?: boolean;
}): { flow: PlannerFlow; startAt: "timeline" | undefined } {
  if (day === "tomorrow") {
    return { flow: "tomorrow", startAt: isPlanStarted(blocks, metadata) ? "timeline" : undefined };
  }
  if (requestedStep !== "ritual") {
    if (metadata?.planned_ahead_at && !metadata.ritual_completed_at) {
      return { flow: "checkin", startAt: undefined };
    }
    if (blocks.length > 0) return { flow: "today", startAt: "timeline" };
  }
  if (!plannedBefore && !isPlanStarted(blocks, metadata)) {
    return { flow: "first", startAt: undefined };
  }
  return { flow: "today", startAt: undefined };
}
