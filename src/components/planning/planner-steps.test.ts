import { describe, expect, it } from "vitest";
import {
  earlierStep,
  furthestStepFor,
  isPlannerFlow,
  parsePlanDay,
  PLANNER_STEP_IDS,
  plannerEntryFor,
  plannerStepsFor,
  resolvePlannerStep,
} from "@/components/planning/planner-steps";
import { createDefaultTodayPlanMetadata } from "@/lib/today-plan";

describe("planner steps", () => {
  it("has five steps: gratitude after the mood, no anchors or review steps", () => {
    expect(PLANNER_STEP_IDS).toEqual([
      "mood",
      "gratitude",
      "intention",
      "priorities",
      "timeline",
    ]);
  });

  it("maps old step names and six-step indices onto the new steps", () => {
    expect(resolvePlannerStep("anchors")).toBe("timeline");
    expect(resolvePlannerStep(3)).toBe("timeline");
    expect(resolvePlannerStep(4)).toBe("timeline");
    expect(resolvePlannerStep(5)).toBe("timeline");
    expect(resolvePlannerStep("review")).toBe("timeline");
    expect(resolvePlannerStep("commit")).toBe("timeline");
    expect(resolvePlannerStep(2)).toBe("priorities");
    expect(resolvePlannerStep("timeline")).toBe("timeline");
    expect(resolvePlannerStep(9)).toBeNull();
    expect(resolvePlannerStep(1.5)).toBeNull();
    expect(resolvePlannerStep(undefined)).toBeNull();
    expect(resolvePlannerStep("somewhere")).toBeNull();
  });

  it("never resumes past a missing answer", () => {
    const empty = createDefaultTodayPlanMetadata();
    expect(furthestStepFor(empty)).toBe("mood");
    expect(furthestStepFor({ ...empty, mood: "good" })).toBe("gratitude");
    expect(furthestStepFor({ ...empty, mood: "good", gratitude: ["", "  "] })).toBe(
      "gratitude"
    );
    expect(furthestStepFor({ ...empty, mood: "good", gratitude: ["Tea"] })).toBe(
      "priorities"
    );
    expect(
      furthestStepFor({
        ...empty,
        mood: "good",
        gratitude: ["Tea"],
        outcomes: [
          { id: "m", role: "must_win", title: "Ship", task_id: null, duration_minutes: 60 },
        ],
      })
    ).toBe("timeline");
    expect(earlierStep("timeline", "priorities")).toBe("priorities");
    expect(earlierStep("intention", "timeline")).toBe("intention");
  });
});

describe("planner flows", () => {
  const empty = createDefaultTodayPlanMetadata();
  const block = { id: "b1", start_time: "09:00", end_time: "10:00", title: "Write", category: "deep_work" };

  it("reads only 'tomorrow' as tomorrow", () => {
    expect(parsePlanDay("tomorrow")).toBe("tomorrow");
    expect(parsePlanDay("today")).toBe("today");
    expect(parsePlanDay(undefined)).toBe("today");
    expect(parsePlanDay("Tomorrow")).toBe("today");
    expect(parsePlanDay(["tomorrow"])).toBe("today");
  });

  it("knows the flows", () => {
    expect(isPlannerFlow("checkin")).toBe(true);
    expect(isPlannerFlow("evening")).toBe(false);
  });

  it("has the steps of each flow", () => {
    expect(plannerStepsFor("today")).toEqual(["mood", "gratitude", "intention", "priorities", "timeline"]);
    expect(plannerStepsFor("tomorrow")).toEqual(["intention", "priorities", "timeline"]);
    expect(plannerStepsFor("checkin")).toEqual(["mood", "gratitude", "overview"]);
    expect(plannerStepsFor("first")).toEqual(["priorities", "timeline"]);
  });

  it("requires per flow: tomorrow only a main focus, check-in mood and gratitude", () => {
    const withMain = {
      ...empty,
      outcomes: [{ id: "o1", role: "must_win" as const, title: "Ship", task_id: null, duration_minutes: 90 }],
    };
    expect(furthestStepFor(empty, "tomorrow")).toBe("priorities");
    expect(furthestStepFor(withMain, "tomorrow")).toBe("timeline");
    expect(furthestStepFor(empty, "first")).toBe("priorities");
    expect(furthestStepFor(withMain, "first")).toBe("timeline");
    expect(furthestStepFor(empty, "checkin")).toBe("mood");
    expect(furthestStepFor({ ...empty, mood: "good" }, "checkin")).toBe("gratitude");
    expect(furthestStepFor({ ...empty, mood: "good", gratitude: ["Tea"] }, "checkin")).toBe("overview");
    expect(furthestStepFor(empty)).toBe("mood");
  });

  it("compares steps within a flow, and a step outside it counts as the first", () => {
    expect(earlierStep("overview", "gratitude", "checkin")).toBe("gratitude");
    expect(earlierStep("timeline", "priorities", "tomorrow")).toBe("priorities");
    expect(earlierStep("mood", "timeline", "tomorrow")).toBe("intention");
  });

  it("still maps the legacy review step to the timeline and accepts overview", () => {
    expect(resolvePlannerStep("review")).toBe("timeline");
    expect(resolvePlannerStep("overview")).toBe("overview");
  });

  it("gives someone who never planned a day the short flow, also from the welcome card", () => {
    const first = { day: "today" as const, metadata: null, plannedBefore: false };
    expect(plannerEntryFor({ ...first, blocks: [] })).toEqual({ flow: "first", startAt: undefined });
    expect(plannerEntryFor({ ...first, blocks: [], requestedStep: "ritual" })).toEqual({ flow: "first", startAt: undefined });
    // Once the day has a plan, the link to the full ritual means the full one.
    expect(plannerEntryFor({ ...first, blocks: [block] })).toEqual({ flow: "today", startAt: "timeline" });
    expect(plannerEntryFor({ ...first, blocks: [block], requestedStep: "ritual" })).toEqual({ flow: "today", startAt: undefined });
    expect(plannerEntryFor({ ...first, day: "tomorrow", blocks: [] })).toEqual({ flow: "tomorrow", startAt: undefined });
  });

  it("picks the entry for each case", () => {
    const ahead = { ...empty, planned_ahead_at: "2026-12-20T20:00:00Z" };
    const confirmed = { ...ahead, ritual_completed_at: "2026-12-21T07:00:00Z" };

    expect(plannerEntryFor({ day: "tomorrow", metadata: null, blocks: [] })).toEqual({ flow: "tomorrow", startAt: undefined });
    expect(plannerEntryFor({ day: "tomorrow", metadata: ahead, blocks: [] })).toEqual({ flow: "tomorrow", startAt: "timeline" });
    expect(plannerEntryFor({ day: "tomorrow", metadata: null, blocks: [block] })).toEqual({ flow: "tomorrow", startAt: "timeline" });

    expect(plannerEntryFor({ day: "today", metadata: ahead, blocks: [block] })).toEqual({ flow: "checkin", startAt: undefined });
    expect(
      plannerEntryFor({ day: "today", metadata: ahead, blocks: [block], requestedStep: "ritual" })
    ).toEqual({ flow: "today", startAt: undefined });
    expect(plannerEntryFor({ day: "today", metadata: confirmed, blocks: [block] })).toEqual({ flow: "today", startAt: "timeline" });
    expect(plannerEntryFor({ day: "today", metadata: null, blocks: [block] })).toEqual({ flow: "today", startAt: "timeline" });
    expect(plannerEntryFor({ day: "today", metadata: null, blocks: [] })).toEqual({ flow: "today", startAt: undefined });
  });
});
