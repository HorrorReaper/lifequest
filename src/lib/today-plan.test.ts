import { describe, expect, it } from "vitest";
import type { DayPlanBlock } from "@/lib/types";
import {
  applyBlockTimeChange,
  buildTodayPlanSchedule,
  clampMoveToFixed,
  clampResizeToFixed,
  describeFixedOverlap,
  fixedOverlapping,
  occupiedSpans,
  timeToMinutes,
  type FixedSpan,
  calculateTodayPlanCapacity,
  createDefaultTodayPlanMetadata,
  describeTaskDue,
  findTodayPlanBlockProblems,
  parseTodayPlanNotes,
  blockSpanForGap,
  findTimelineGaps,
  nextGridStart,
  resolveOverlaps,
  snapToDragGrid,
  timelineWindow,
  serializeTodayPlanNotes,
  shiftEndTime,
  blocksOutsideDay,
  blockForAnchor,
  COLLAPSED_ROW_PX,
  describeRipple,
  firstFreeStart,
  flexibleAnchors,
  keepAnchorFlexible,
  minuteForOffset,
  offsetForMinute,
  removeAnchorFromPlan,
  reserveAnchorBlock,
  timelineSegments,
  TIMELINE_PX_PER_MINUTE,
  type TodayPlanAnchor,
  isPlanStarted,
} from "@/lib/today-plan";

describe("today plan notes", () => {
  it("round-trips the guided plan while preserving legacy notes", () => {
    const metadata = {
      ...createDefaultTodayPlanMetadata(),
      intention: "Ship the customer onboarding flow",
      outcomes: [
        {
          id: "main",
          role: "must_win" as const,
          title: "Finish onboarding",
          task_id: "task-1",
          duration_minutes: 90,
        },
      ],
    };

    const parsed = parseTodayPlanNotes(
      serializeTodayPlanNotes(metadata, "Original journal note")
    );

    expect(parsed.metadata).toEqual(metadata);
    expect(parsed.legacyNotes).toBe("Original journal note");
  });

  it("keeps a valid mood value and drops one outside the shared vocabulary", () => {
    const withValidMood = {
      ...createDefaultTodayPlanMetadata(),
      mood: "good",
    };
    expect(
      parseTodayPlanNotes(serializeTodayPlanNotes(withValidMood)).metadata?.mood
    ).toBe("good");

    const withInvalidMood = {
      ...createDefaultTodayPlanMetadata(),
      mood: "ecstatic",
    };
    expect(
      parseTodayPlanNotes(serializeTodayPlanNotes(withInvalidMood)).metadata
        ?.mood
    ).toBeNull();
  });

  it("treats unstructured notes as legacy content", () => {
    expect(parseTodayPlanNotes("Keep the afternoon light.")).toEqual({
      metadata: null,
      legacyNotes: "Keep the afternoon light.",
    });
  });

  it("rejects malformed planning payloads safely", () => {
    expect(
      parseTodayPlanNotes("LIFEQUEST_TODAY_PLAN_V1:{not json")
    ).toEqual({
      metadata: null,
      legacyNotes: null,
    });
  });
});

describe("today plan schedule", () => {
  it("schedules outcomes and workouts, but never habits or journals", () => {
    const metadata = {
      ...createDefaultTodayPlanMetadata(),
      outcomes: [
        {
          id: "main",
          role: "must_win" as const,
          title: "Write launch brief",
          task_id: "task-1",
          duration_minutes: 60,
        },
        {
          id: "health",
          role: "health" as const,
          title: "Train",
          task_id: null,
          duration_minutes: 45,
        },
      ],
      anchors: [
        {
          id: "journal",
          source_type: "journal" as const,
          source_id: "template-1",
          title: "Morning reflection",
          emoji: "📓",
          duration_minutes: 10,
        },
        {
          id: "workout",
          source_type: "workout" as const,
          source_id: null,
          title: "Training session",
          emoji: "🏋",
          duration_minutes: 75,
        },
      ],
    };
    let counter = 0;

    const scheduled = buildTodayPlanSchedule({
      blocks: [],
      metadata,
      idFactory: () => `block-${++counter}`,
    });
    const scheduledAgain = buildTodayPlanSchedule({
      blocks: scheduled,
      metadata,
      idFactory: () => `block-${++counter}`,
    });

    // The journal anchor rides along instead of taking a slot; the workout
    // genuinely occupies the clock, so it stays on the timeline.
    expect(scheduled).toHaveLength(3);
    expect(
      scheduled.some((block) => block.source_type === "journal")
    ).toBe(false);
    expect(scheduled[0]).toMatchObject({
      start_time: "08:00",
      end_time: "09:00",
      mission_type: "main_quest",
      outcome_role: "must_win",
      source_type: "task",
    });
    expect(scheduled[1]).toMatchObject({
      start_time: "09:15",
      end_time: "10:00",
      mission_type: "recovery",
      outcome_role: "health",
    });
    expect(scheduled[2]).toMatchObject({
      start_time: "10:15",
      end_time: "11:30",
      mission_type: "anchor",
      source_type: "workout",
      category: "exercise",
    });
    expect(scheduledAgain).toEqual(scheduled);
  });

  it("does not duplicate an anchor that carries no source id", () => {
    const metadata = {
      ...createDefaultTodayPlanMetadata(),
      anchors: [
        {
          id: "workout-daily-anchor",
          source_type: "workout" as const,
          source_id: null,
          title: "Training session",
          emoji: "🏋",
          duration_minutes: 75,
        },
      ],
    };
    let counter = 0;
    const idFactory = () => `block-${++counter}`;

    const once = buildTodayPlanSchedule({ blocks: [], metadata, idFactory });
    const twice = buildTodayPlanSchedule({ blocks: once, metadata, idFactory });

    expect(once).toHaveLength(1);
    expect(twice).toHaveLength(1);
  });

  it("starts on the quarter hour after an existing block, past the transition gap", () => {
    const metadata = {
      ...createDefaultTodayPlanMetadata(),
      outcomes: [
        {
          id: "main",
          role: "must_win" as const,
          title: "Main quest",
          task_id: null,
          duration_minutes: 60,
        },
      ],
    };

    const scheduled = buildTodayPlanSchedule({
      blocks: [
        {
          id: "existing",
          start_time: "09:00",
          end_time: "10:00",
          title: "Existing call",
          category: "meeting",
        },
      ],
      metadata,
      idFactory: () => "generated",
    });

    expect(scheduled[1].start_time).toBe("10:15");
  });
});

describe("today plan capacity and validation", () => {
  const blocks: DayPlanBlock[] = [
    {
      id: "one",
      start_time: "09:00",
      end_time: "10:30",
      title: "Main quest",
      category: "deep_work",
    },
    {
      id: "two",
      start_time: "10:00",
      end_time: "11:00",
      title: "Overlapping call",
      category: "meeting",
    },
  ];

  it("counts overlapping minutes once", () => {
    // 09:00-10:30 and 10:00-11:00 cover 09:00-11:00: two hours, not 2h 30m.
    expect(calculateTodayPlanCapacity(blocks, "08:00", "12:00")).toEqual({
      availableMinutes: 240,
      plannedMinutes: 120,
      outsideMinutes: 0,
      remainingMinutes: 120,
      utilizationPercent: 50,
      status: "open",
    });
  });

  it("reports time planned outside the day apart, never as negative room", () => {
    const capacity = calculateTodayPlanCapacity(blocks, "08:00", "10:00");
    expect(capacity).toMatchObject({
      availableMinutes: 120,
      plannedMinutes: 120,
      outsideMinutes: 60,
      remainingMinutes: 60,
      status: "over",
    });
  });

  it("gives an invalid block no time", () => {
    const capacity = calculateTodayPlanCapacity(
      [
        {
          id: "bad",
          start_time: "11:00",
          end_time: "10:00",
          title: "Backwards",
          category: "other",
        },
      ],
      "08:00",
      "12:00"
    );
    expect(capacity.plannedMinutes).toBe(0);
    expect(capacity.remainingMinutes).toBe(240);
  });

  it("names the blocks outside the day hours", () => {
    expect(
      blocksOutsideDay(blocks, "08:00", "10:00").map((block) => block.id)
    ).toEqual(["one", "two"]);
    expect(blocksOutsideDay(blocks, "08:00", "12:00")).toEqual([]);
  });

  it("finds overlaps and invalid blocks", () => {
    const problems = findTodayPlanBlockProblems([
      ...blocks,
      {
        id: "invalid",
        start_time: "12:00",
        end_time: "11:00",
        title: "",
        category: "other",
      },
    ]);

    expect(problems.invalidBlockIds).toEqual(["invalid"]);
    expect(problems.overlappingBlockIds.sort()).toEqual(["one", "two"]);
  });
});

describe("shiftEndTime", () => {
  it("moves the end time by the same amount as the start time, preserving duration", () => {
    expect(shiftEndTime("08:00", "18:00", "09:00")).toBe("19:00");
    expect(shiftEndTime("09:00", "09:30", "09:15")).toBe("09:45");
  });

  it("clamps the shifted end time to the last minute of the day", () => {
    expect(shiftEndTime("22:00", "23:30", "23:00")).toBe("23:59");
  });

  it("leaves the end time untouched when the existing span is zero or negative", () => {
    expect(shiftEndTime("10:00", "10:00", "11:00")).toBe("10:00");
    expect(shiftEndTime("10:00", "09:00", "11:00")).toBe("09:00");
  });

  it("leaves the end time untouched when any input is not a valid time", () => {
    expect(shiftEndTime("", "18:00", "09:00")).toBe("18:00");
    expect(shiftEndTime("08:00", "18:00", "")).toBe("18:00");
    expect(shiftEndTime("08:00", "", "09:00")).toBe("");
  });
});

describe("nextGridStart", () => {
  it("clears the transition gap and lands on the next quarter hour", () => {
    // 10:00 + 10 minutes is 10:10, which rounds up to 10:15.
    expect(nextGridStart(10 * 60)).toBe(10 * 60 + 15);
  });

  it("never returns a gap shorter than the transition minimum", () => {
    // 10:05 + 10 is exactly 10:15, so rounding must not pull it back to 10:15
    // from below or snap it down to 10:05.
    expect(nextGridStart(10 * 60 + 5)).toBe(10 * 60 + 15);
    expect(nextGridStart(10 * 60 + 6)).toBe(10 * 60 + 30);
  });

  it("stops at the last minute of the day", () => {
    expect(nextGridStart(23 * 60 + 55)).toBe(23 * 60 + 59);
  });
});

describe("applyBlockTimeChange", () => {
  function chain(): DayPlanBlock[] {
    return [
      {
        id: "a",
        start_time: "08:00",
        end_time: "09:00",
        title: "Main quest",
        category: "deep_work",
      },
      {
        id: "b",
        start_time: "09:15",
        end_time: "10:00",
        title: "Side quest",
        category: "deep_work",
      },
      {
        id: "c",
        start_time: "11:00",
        end_time: "11:45",
        title: "Training",
        category: "exercise",
      },
    ];
  }

  it("carries every later block along when one is moved", () => {
    const next = applyBlockTimeChange(chain(), "a", {
      start_time: "08:30",
      end_time: "09:30",
    });

    expect(next[1]).toMatchObject({ start_time: "09:45", end_time: "10:30" });
    expect(next[2]).toMatchObject({ start_time: "11:30", end_time: "12:15" });
  });

  it("preserves the deliberate gap between later blocks", () => {
    const next = applyBlockTimeChange(chain(), "a", {
      start_time: "08:30",
      end_time: "09:30",
    });

    // b ended at 10:00 and c began at 11:00; that hour must survive the move.
    expect(timeToMinutesOf(next, "c", "start_time")).toBe(
      timeToMinutesOf(next, "b", "end_time") + 60
    );
  });

  it("pulls the day back up when a block is shortened", () => {
    const next = applyBlockTimeChange(chain(), "a", { end_time: "08:30" });

    expect(next[1]).toMatchObject({ start_time: "08:45", end_time: "09:30" });
    expect(next[2]).toMatchObject({ start_time: "10:30" });
  });

  it("leaves the blocks before the edited one alone", () => {
    const next = applyBlockTimeChange(chain(), "b", { end_time: "10:30" });

    expect(next[0]).toEqual(chain()[0]);
    expect(next[2]).toMatchObject({ start_time: "11:30", end_time: "12:15" });
  });

  it("never creates an overlap out of a clean schedule", () => {
    const next = applyBlockTimeChange(chain(), "b", {
      start_time: "09:45",
      end_time: "10:30",
    });

    expect(findTodayPlanBlockProblems(next).overlappingBlockIds).toEqual([]);
  });

  it("keeps the tail inside the day rather than compressing it", () => {
    const next = applyBlockTimeChange(chain(), "a", {
      start_time: "22:00",
      end_time: "23:00",
    });

    // c cannot be pushed past 23:59, so the whole tail shifts by the same
    // clamped amount and the gaps between b and c stay intact.
    expect(next[2].end_time).toBe("23:59");
    expect(
      timeToMinutesOf(next, "c", "start_time") -
        timeToMinutesOf(next, "b", "end_time")
    ).toBe(60);
  });

  it("applies a half-typed time without dragging the day with it", () => {
    const next = applyBlockTimeChange(chain(), "a", { end_time: "07:00" });

    expect(next[0].end_time).toBe("07:00");
    expect(next[1]).toEqual(chain()[1]);
    expect(next[2]).toEqual(chain()[2]);
  });

  it("returns the blocks untouched when the id is unknown", () => {
    const blocks = chain();
    expect(applyBlockTimeChange(blocks, "missing", { end_time: "12:00" })).toBe(
      blocks
    );
  });
});

describe("resolveOverlaps", () => {
  it("pushes a colliding block clear while keeping its duration", () => {
    const resolved = resolveOverlaps([
      {
        id: "a",
        start_time: "09:00",
        end_time: "10:30",
        title: "Deep work",
        category: "deep_work",
      },
      {
        id: "b",
        start_time: "10:00",
        end_time: "10:45",
        title: "Call",
        category: "meeting",
      },
    ]);

    expect(resolved[1]).toMatchObject({
      start_time: "10:45",
      end_time: "11:30",
    });
    expect(findTodayPlanBlockProblems(resolved).overlappingBlockIds).toEqual([]);
  });

  it("leaves a schedule that already fits completely alone", () => {
    const blocks: DayPlanBlock[] = [
      {
        id: "a",
        start_time: "09:00",
        end_time: "10:00",
        title: "Deep work",
        category: "deep_work",
      },
      {
        id: "b",
        start_time: "14:00",
        end_time: "15:00",
        title: "Call",
        category: "meeting",
      },
    ];

    expect(resolveOverlaps(blocks)).toEqual(blocks);
  });

  it("resolves a pile-up of three without reordering them", () => {
    const resolved = resolveOverlaps([
      {
        id: "a",
        start_time: "09:00",
        end_time: "10:00",
        title: "One",
        category: "deep_work",
      },
      {
        id: "b",
        start_time: "09:30",
        end_time: "10:00",
        title: "Two",
        category: "deep_work",
      },
      {
        id: "c",
        start_time: "09:45",
        end_time: "10:15",
        title: "Three",
        category: "deep_work",
      },
    ]);

    expect(resolved.map((block) => block.id)).toEqual(["a", "b", "c"]);
    expect(resolved[1].start_time).toBe("10:15");
    expect(resolved[2].start_time).toBe("11:00");
    expect(findTodayPlanBlockProblems(resolved).overlappingBlockIds).toEqual([]);
  });
});

/** Reads one time field off a block by id, in minutes. */
function timeToMinutesOf(
  blocks: DayPlanBlock[],
  id: string,
  field: "start_time" | "end_time"
) {
  const value = blocks.find((block) => block.id === id)?.[field] ?? "00:00";
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

describe("timelineWindow", () => {
  const block = (start: string, end: string): DayPlanBlock => ({
    id: `${start}-${end}`,
    start_time: start,
    end_time: end,
    title: "Block",
    category: "deep_work",
  });

  it("spans the planned day in whole hours", () => {
    const win = timelineWindow([block("09:00", "10:00")], "08:00", "18:00");
    expect(win.startMinutes).toBe(8 * 60);
    expect(win.endMinutes).toBe(18 * 60);
  });

  it("widens to reach a block that sits outside the planned day", () => {
    // A block at 22:00 inside an 08:00-18:00 day must still be visible, or it
    // cannot be dragged back in.
    const win = timelineWindow([block("21:40", "22:30")], "08:00", "18:00");
    expect(win.endMinutes).toBe(23 * 60);
  });

  it("widens backwards for an early block too", () => {
    const win = timelineWindow([block("06:20", "07:00")], "08:00", "18:00");
    expect(win.startMinutes).toBe(6 * 60);
  });

  it("falls back to a sane day when there is nothing to measure", () => {
    const win = timelineWindow([], "nonsense", "also nonsense");
    expect(win).toEqual({ startMinutes: 8 * 60, endMinutes: 18 * 60 });
  });

  it("always spans at least an hour", () => {
    const win = timelineWindow([], "09:00", "09:00");
    expect(win.endMinutes - win.startMinutes).toBeGreaterThanOrEqual(60);
  });
});

describe("snapToDragGrid", () => {
  it("resolves a drag to the nearest five minutes", () => {
    expect(snapToDragGrid(0)).toBe(0);
    expect(snapToDragGrid(2)).toBe(0);
    expect(snapToDragGrid(3)).toBe(5);
    expect(snapToDragGrid(-3)).toBe(-5);
    expect(snapToDragGrid(47)).toBe(45);
  });
});

describe("findTimelineGaps", () => {
  const at = (start: string, end: string): DayPlanBlock => ({
    id: `${start}-${end}`,
    start_time: start,
    end_time: end,
    title: "Block",
    category: "deep_work",
  });

  it("finds the free time before, between and after the blocks", () => {
    const gaps = findTimelineGaps(
      [at("09:00", "10:00"), at("12:00", "13:00")],
      8 * 60,
      18 * 60
    );

    expect(gaps).toEqual([
      { startMinutes: 8 * 60, endMinutes: 9 * 60 },
      { startMinutes: 10 * 60, endMinutes: 12 * 60 },
      { startMinutes: 13 * 60, endMinutes: 18 * 60 },
    ]);
  });

  it("ignores a gap too short to hold a block", () => {
    // Five minutes between two blocks cannot become anything valid, so
    // offering to fill it would be a dead end.
    const gaps = findTimelineGaps(
      [at("09:00", "10:00"), at("10:05", "11:00")],
      9 * 60,
      11 * 60
    );

    expect(gaps).toEqual([]);
  });

  it("treats overlapping blocks as one occupied run", () => {
    const gaps = findTimelineGaps(
      [at("09:00", "11:00"), at("10:00", "12:00")],
      9 * 60,
      13 * 60
    );

    expect(gaps).toEqual([{ startMinutes: 12 * 60, endMinutes: 13 * 60 }]);
  });

  it("skips blocks whose times cannot be read", () => {
    const gaps = findTimelineGaps(
      [at("nonsense", "10:00"), at("11:00", "10:00")],
      9 * 60,
      12 * 60
    );

    expect(gaps).toEqual([{ startMinutes: 9 * 60, endMinutes: 12 * 60 }]);
  });

  it("returns the whole window when nothing is planned", () => {
    const gaps = findTimelineGaps([], 8 * 60, 18 * 60);
    expect(gaps).toEqual([{ startMinutes: 8 * 60, endMinutes: 18 * 60 }]);
  });
});

describe("blockSpanForGap", () => {
  it("runs from the full hour at the pointer to the next one", () => {
    const gap = { startMinutes: 8 * 60, endMinutes: 18 * 60 };

    // 12:37 belongs to the 12:00 hour, so the block is 12:00 to 13:00.
    expect(blockSpanForGap(gap, 12 * 60 + 37)).toEqual({
      startMinutes: 12 * 60,
      endMinutes: 13 * 60,
    });
    // Exactly on the hour stays on that hour rather than jumping back.
    expect(blockSpanForGap(gap, 12 * 60)).toEqual({
      startMinutes: 12 * 60,
      endMinutes: 13 * 60,
    });
    // One minute before it belongs to the hour before.
    expect(blockSpanForGap(gap, 12 * 60 - 1)).toEqual({
      startMinutes: 11 * 60,
      endMinutes: 12 * 60,
    });
  });

  it("starts at the end of the previous block when the hour is not free", () => {
    // The gap opens at 11:45, so the 11:00 hour is not available; the block
    // begins where the previous one ended instead.
    const gap = { startMinutes: 11 * 60 + 45, endMinutes: 18 * 60 };
    expect(blockSpanForGap(gap, 11 * 60 + 50)).toEqual({
      startMinutes: 11 * 60 + 45,
      endMinutes: 12 * 60 + 45,
    });
  });

  it("slides back to end against the next block", () => {
    // Hovering the last minutes of a gap cannot push the hour past it.
    const gap = { startMinutes: 8 * 60, endMinutes: 10 * 60 + 30 };
    expect(blockSpanForGap(gap, 10 * 60 + 20)).toEqual({
      startMinutes: 9 * 60 + 30,
      endMinutes: 10 * 60 + 30,
    });
  });

  it("fills a gap shorter than an hour exactly", () => {
    const gap = { startMinutes: 9 * 60, endMinutes: 9 * 60 + 45 };
    const span = blockSpanForGap(gap, 9 * 60 + 20);

    expect(span).toEqual({
      startMinutes: 9 * 60,
      endMinutes: 9 * 60 + 45,
    });
  });

  it("fills a gap of exactly an hour edge to edge", () => {
    const gap = { startMinutes: 9 * 60, endMinutes: 10 * 60 };
    expect(blockSpanForGap(gap, 9 * 60 + 30)).toEqual({
      startMinutes: 9 * 60,
      endMinutes: 10 * 60,
    });
  });

  it("never runs past the end of the gap", () => {
    const gap = { startMinutes: 8 * 60, endMinutes: 10 * 60 };
    const span = blockSpanForGap(gap, 9 * 60 + 50);

    expect(span.endMinutes).toBe(10 * 60);
    expect(span.startMinutes).toBe(9 * 60);
  });

  it("never starts before the gap does", () => {
    const gap = { startMinutes: 9 * 60 + 10, endMinutes: 12 * 60 };
    const span = blockSpanForGap(gap, 9 * 60);

    expect(span.startMinutes).toBe(9 * 60 + 10);
  });

  it("is never longer than an hour, wherever the pointer sits", () => {
    const gap = { startMinutes: 8 * 60, endMinutes: 18 * 60 };
    for (let at = gap.startMinutes; at <= gap.endMinutes; at += 7) {
      const span = blockSpanForGap(gap, at);
      expect(span.endMinutes - span.startMinutes).toBe(60);
      expect(span.startMinutes).toBeGreaterThanOrEqual(gap.startMinutes);
      expect(span.endMinutes).toBeLessThanOrEqual(gap.endMinutes);
    }
  });

  it("places a block that cannot overlap what is already there", () => {
    const blocks: DayPlanBlock[] = [
      {
        id: "a",
        start_time: "09:00",
        end_time: "10:00",
        title: "One",
        category: "deep_work",
      },
      {
        id: "b",
        start_time: "10:40",
        end_time: "11:30",
        title: "Two",
        category: "deep_work",
      },
    ];
    const [gap] = findTimelineGaps(blocks, 9 * 60, 11 * 60 + 30);
    const span = blockSpanForGap(gap, 10 * 60 + 35);
    // 10:00-11:00 collides with the 10:40 block, so it fills 10:00-10:40.
    expect(span).toEqual({ startMinutes: 10 * 60, endMinutes: 10 * 60 + 40 });

    const placed: DayPlanBlock = {
      id: "new",
      start_time: minutesToTimeLocal(span.startMinutes),
      end_time: minutesToTimeLocal(span.endMinutes),
      title: "New",
      category: "other",
    };

    expect(
      findTodayPlanBlockProblems([...blocks, placed]).overlappingBlockIds
    ).toEqual([]);
  });
});

/** Local mirror of minutesToTime, to keep this file's imports about behaviour. */
function minutesToTimeLocal(total: number) {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

describe("mood reasons in plan notes", () => {
  it("round-trips the chosen reasons and the written one", () => {
    const metadata = {
      ...createDefaultTodayPlanMetadata(),
      mood: "good",
      mood_reasons: ["fitness", "friends"],
      mood_reason_note: "Slept properly for once",
    };

    const parsed = parseTodayPlanNotes(serializeTodayPlanNotes(metadata));

    expect(parsed.metadata?.mood_reasons).toEqual(["fitness", "friends"]);
    expect(parsed.metadata?.mood_reason_note).toBe("Slept properly for once");
  });

  it("drops reasons this app no longer knows", () => {
    // A plan can outlive the vocabulary it was written against.
    const metadata = {
      ...createDefaultTodayPlanMetadata(),
      mood_reasons: ["fitness", "astrology", 7, null],
    } as unknown as ReturnType<typeof createDefaultTodayPlanMetadata>;

    const parsed = parseTodayPlanNotes(serializeTodayPlanNotes(metadata));

    expect(parsed.metadata?.mood_reasons).toEqual(["fitness"]);
  });

  it("reads a plan written before reasons existed", () => {
    const legacy = `${"LIFEQUEST_TODAY_PLAN_V1:"}${JSON.stringify({
      metadata: {
        version: 1,
        intention: "Move calmly",
        mood: "okay",
        outcomes: [],
        anchors: [],
        day_start: "08:00",
        day_end: "18:00",
        shutdown_time: "18:00",
        ritual_completed_at: null,
      },
    })}`;

    const parsed = parseTodayPlanNotes(legacy);

    expect(parsed.metadata?.mood_reasons).toEqual([]);
    expect(parsed.metadata?.mood_reason_note).toBe("");
    expect(parsed.metadata?.intention).toBe("Move calmly");
  });

  it("trims a written reason to the stored maximum", () => {
    const metadata = {
      ...createDefaultTodayPlanMetadata(),
      mood_reason_note: "x".repeat(400),
    };

    const parsed = parseTodayPlanNotes(serializeTodayPlanNotes(metadata));

    expect(parsed.metadata?.mood_reason_note.length).toBe(120);
  });
});

describe("describeTaskDue", () => {
  it("names the due date relative to the day being planned", () => {
    expect(describeTaskDue("2026-07-25", "2026-07-25")).toBe("Due today");
    expect(describeTaskDue("2026-07-26", "2026-07-25")).toBe("Due tomorrow");
    expect(describeTaskDue("2026-08-03", "2026-07-25")).toBe("Due Aug 3");
    expect(describeTaskDue("2026-07-20", "2026-07-25")).toBe(
      "Overdue since Jul 20"
    );
  });

  it("says nothing for a task without a due date", () => {
    expect(describeTaskDue(null, "2026-07-25")).toBeNull();
  });

  it("crosses a month end without a zone moving the day", () => {
    expect(describeTaskDue("2026-08-01", "2026-07-31")).toBe("Due tomorrow");
  });
});

describe("day-end reminder", () => {
  it("keeps a reminder turned off, and falls back only for a broken one", () => {
    const off = serializeTodayPlanNotes({
      ...createDefaultTodayPlanMetadata(),
      shutdown_time: "",
    });
    expect(parseTodayPlanNotes(off).metadata?.shutdown_time).toBe("");

    const broken = off.replace('"shutdown_time":""', '"shutdown_time":"25:99"');
    expect(parseTodayPlanNotes(broken).metadata?.shutdown_time).toBe("18:00");
  });
});

describe("timelineSegments", () => {
  const blocks: DayPlanBlock[] = [
    { id: "a", start_time: "08:00", end_time: "09:00", title: "A", category: "other" },
    { id: "b", start_time: "13:00", end_time: "14:00", title: "B", category: "other" },
  ];

  it("folds only free stretches of two hours or more", () => {
    const segments = timelineSegments(blocks, 8 * 60, 18 * 60);
    expect(
      segments.map((s) => [s.startMinutes, s.endMinutes, s.collapsed])
    ).toEqual([
      [480, 540, false],
      [540, 780, true],
      [780, 840, false],
      [840, 1080, true],
    ]);
    expect(segments[1].height).toBe(COLLAPSED_ROW_PX);
  });

  it("keeps blocks at their real size and distance", () => {
    const segments = timelineSegments(blocks, 8 * 60, 18 * 60);
    const top = offsetForMinute(segments, 13 * 60);
    const bottom = offsetForMinute(segments, 14 * 60);
    expect(bottom - top).toBeCloseTo(60 * TIMELINE_PX_PER_MINUTE, 5);
    expect(top).toBeCloseTo(60 * TIMELINE_PX_PER_MINUTE + COLLAPSED_ROW_PX, 5);
  });

  it("leaves a stretch the user opened at scale", () => {
    const segments = timelineSegments(blocks, 8 * 60, 18 * 60, (start) => start === 540);
    expect(segments.filter((s) => s.collapsed).map((s) => s.startMinutes)).toEqual([840]);
  });

  it("maps pixels back to the same minutes", () => {
    const segments = timelineSegments(blocks, 8 * 60, 18 * 60);
    for (const minute of [480, 510, 600, 780, 815, 900, 1080]) {
      expect(minuteForOffset(segments, offsetForMinute(segments, minute))).toBeCloseTo(minute, 5);
    }
  });
});

describe("firstFreeStart", () => {
  const blocks: DayPlanBlock[] = [
    { id: "a", start_time: "09:00", end_time: "10:00", title: "A", category: "other" },
    { id: "b", start_time: "10:15", end_time: "11:00", title: "B", category: "other" },
  ];

  it("returns the requested start when it is free", () => {
    expect(firstFreeStart(blocks, 8 * 60, 30)).toBe(8 * 60);
  });

  it("skips gaps too short for the length", () => {
    expect(firstFreeStart(blocks, 9 * 60 + 30, 30)).toBe(11 * 60);
    expect(firstFreeStart(blocks, 9 * 60 + 30, 15)).toBe(10 * 60);
  });

  it("gives null when nothing fits before midnight", () => {
    expect(firstFreeStart(blocks, 23 * 60 + 50, 30)).toBeNull();
  });
});

describe("describeRipple", () => {
  it("lists the other blocks that moved, and by how much", () => {
    const before: DayPlanBlock[] = [
      { id: "a", start_time: "08:00", end_time: "09:00", title: "A", category: "other" },
      { id: "b", start_time: "09:15", end_time: "10:00", title: "B", category: "other" },
    ];
    const after = applyBlockTimeChange(before, "a", { end_time: "09:30" });
    expect(
      describeRipple(before, after, "a").map((item) => [item.block.id, item.shiftMinutes])
    ).toEqual([["b", 30]]);
  });
});

describe("anchors in the plan", () => {
  const habit: TodayPlanAnchor = {
    id: "habit-h1",
    source_type: "habit",
    source_id: "h1",
    title: "Read",
    emoji: "📚",
    duration_minutes: 15,
  };
  const base = { metadata: createDefaultTodayPlanMetadata(), blocks: [] as DayPlanBlock[] };
  let n = 0;
  const ids = () => `block-${(n += 1)}`;

  it("keeps an anchor flexible without a block", () => {
    const state = keepAnchorFlexible(base, habit);
    expect(state.metadata.anchors).toEqual([habit]);
    expect(state.blocks).toEqual([]);
    expect(flexibleAnchors(state.metadata, state.blocks)).toEqual([habit]);
  });

  it("reserves a block linked to the habit, once", () => {
    const once = reserveAnchorBlock(base, habit, "10:00", "10:15", ids);
    const twice = reserveAnchorBlock(once, habit, "11:00", "11:15", ids);
    expect(twice.metadata.anchors).toHaveLength(1);
    expect(twice.blocks).toHaveLength(1);
    expect(twice.blocks[0]).toMatchObject({
      start_time: "11:00",
      end_time: "11:15",
      source_type: "habit",
      source_id: "h1",
      mission_type: "anchor",
    });
    expect(flexibleAnchors(twice.metadata, twice.blocks)).toEqual([]);
    // Matched on the record, not the title: renaming keeps the link.
    const renamed = twice.blocks.map((block) => ({ ...block, title: "Evening read" }));
    expect(blockForAnchor(renamed, habit)?.id).toBe(twice.blocks[0].id);
  });

  it("turns a reserved habit back to flexible without a second entry", () => {
    const reserved = reserveAnchorBlock(base, habit, "10:00", "10:15", ids);
    const flexible = keepAnchorFlexible(reserved, habit);
    expect(flexible.blocks).toEqual([]);
    expect(flexible.metadata.anchors).toEqual([habit]);
  });

  it("removes the anchor and its block from the plan only", () => {
    const reserved = reserveAnchorBlock(base, habit, "10:00", "10:15", ids);
    const removed = removeAnchorFromPlan(reserved, habit);
    expect(removed.metadata.anchors).toEqual([]);
    expect(removed.blocks).toEqual([]);
  });
});

describe("priority blocks follow the priorities", () => {
  it("retitles and relinks a priority's block when the choice changes, keeping its times", () => {
    const metadata = {
      ...createDefaultTodayPlanMetadata(),
      outcomes: [
        {
          id: "outcome-must_win",
          role: "must_win" as const,
          title: "New task",
          task_id: "t2",
          duration_minutes: 60,
        },
      ],
    };
    const blocks: DayPlanBlock[] = [
      {
        id: "main",
        start_time: "09:00",
        end_time: "10:30",
        title: "Old task",
        category: "deep_work",
        mission_type: "main_quest",
        source_type: "task",
        source_id: "t1",
        outcome_role: "must_win",
      },
    ];
    const next = buildTodayPlanSchedule({ blocks, metadata });
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({
      id: "main",
      title: "New task",
      source_id: "t2",
      start_time: "09:00",
      end_time: "10:30",
    });
  });

  it("drops the block of a priority that was removed", () => {
    const blocks: DayPlanBlock[] = [
      {
        id: "second",
        start_time: "11:00",
        end_time: "12:00",
        title: "Second",
        category: "deep_work",
        outcome_role: "progress",
      },
      { id: "manual", start_time: "13:00", end_time: "14:00", title: "Lunch", category: "break" },
    ];
    const next = buildTodayPlanSchedule({
      blocks,
      metadata: createDefaultTodayPlanMetadata(),
    });
    expect(next.map((block) => block.id)).toEqual(["manual"]);
  });
});

describe("fixed spans (calendar events)", () => {
  const block = (id: string, start: string, end: string): DayPlanBlock => ({
    id,
    title: id,
    start_time: start,
    end_time: end,
    category: "deep_work",
  });
  const span = (id: string, start: string, end: string): FixedSpan => ({
    id,
    title: id,
    startMinutes: timeToMinutes(start),
    endMinutes: end === "24:00" ? 24 * 60 : timeToMinutes(end),
  });
  const times = (blocks: DayPlanBlock[]) =>
    Object.fromEntries(blocks.map((item) => [item.id, `${item.start_time}-${item.end_time}`]));

  it("leaves every helper as it was without fixed spans", () => {
    const day = [block("a", "08:00", "09:00"), block("b", "08:30", "10:00"), block("c", "11:00", "12:00")];
    expect(occupiedSpans(day, [])).toEqual(occupiedSpans(day));
    expect(findTimelineGaps(day, 480, 1080, [])).toEqual(findTimelineGaps(day, 480, 1080));
    expect(timelineSegments(day, 0, 1440, () => false, [])).toEqual(timelineSegments(day, 0, 1440));
    expect(timelineWindow(day, "09:00", "17:00", [])).toEqual(timelineWindow(day, "09:00", "17:00"));
    expect(firstFreeStart(day, 480, 60, [])).toBe(firstFreeStart(day, 480, 60));
    expect(resolveOverlaps(day, [])).toEqual(resolveOverlaps(day));
    expect(applyBlockTimeChange(day, "a", { end_time: "09:30" }, [])).toEqual(
      applyBlockTimeChange(day, "a", { end_time: "09:30" })
    );
    expect(findTodayPlanBlockProblems(day)).toEqual({
      invalidBlockIds: [],
      overlappingBlockIds: ["a", "b"],
      fixedOverlapBlockIds: [],
    });
    expect(clampMoveToFixed(480, 60, 600, [])).toBe(600);
    expect(clampResizeToFixed(480, 540, 600, [])).toBe(600);
  });

  it("names the event a span runs into", () => {
    const fixed = [span("Lunch", "12:00", "13:00"), span("Standup", "10:00", "10:30")];
    expect(fixedOverlapping(fixed, 600, 615).map((item) => item.id)).toEqual(["Standup"]);
    // Touching edges are not an overlap.
    expect(fixedOverlapping(fixed, 630, 720)).toEqual([]);
    expect(fixedOverlapping(fixed, 540, 800).map((item) => item.id)).toEqual(["Standup", "Lunch"]);
    expect(describeFixedOverlap(fixed[1])).toBe("Overlaps calendar event “Standup” (10:00–10:30).");
    expect(describeFixedOverlap(span("Late", "23:30", "24:00"))).toBe(
      "Overlaps calendar event “Late” (23:30–24:00)."
    );
  });

  it("stops a moved block at the edge of the event in its way, from either side", () => {
    const fixed = [span("Standup", "10:00", "10:30")];
    // From above: a 60-minute block at 08:00 dragged to 09:40 stops ending at 10:00.
    expect(clampMoveToFixed(480, 60, 580, fixed)).toBe(540);
    // From below: a block at 11:00 dragged to 10:15 stops starting at 10:30.
    expect(clampMoveToFixed(660, 60, 615, fixed)).toBe(630);
    // Short of the event nothing changes.
    expect(clampMoveToFixed(480, 60, 520, fixed)).toBe(520);
    // An event the block already sat on does not hold it.
    expect(clampMoveToFixed(590, 30, 700, fixed)).toBe(700);
  });

  it("stops a block being lengthened at the next event", () => {
    const fixed = [span("Standup", "10:00", "10:30")];
    expect(clampResizeToFixed(480, 540, 660, fixed)).toBe(600);
    expect(clampResizeToFixed(480, 540, 570, fixed)).toBe(570);
    // Shortening is never held.
    expect(clampResizeToFixed(480, 540, 500, fixed)).toBe(500);
  });

  it("carries later blocks past an event they would land on", () => {
    const fixed = [span("Standup", "10:00", "10:30")];
    const day = [block("a", "08:00", "09:00"), block("b", "09:00", "09:45"), block("c", "09:50", "10:00")];
    // a grows by 30 minutes: b would be 09:30–10:15 (on the event), c 10:20–10:30.
    expect(times(applyBlockTimeChange(day, "a", { end_time: "09:30" }, fixed))).toEqual({
      a: "08:00-09:30",
      b: "10:30-11:15",
      c: "11:15-11:25",
    });
  });

  it("does not clamp the edited block itself", () => {
    const fixed = [span("Standup", "10:00", "10:30")];
    expect(
      times(applyBlockTimeChange([block("a", "08:00", "09:00")], "a", { start_time: "10:00", end_time: "11:00" }, fixed))
    ).toEqual({ a: "10:00-11:00" });
  });

  it("keeps a pushed block inside the day", () => {
    const fixed = [span("Late", "23:00", "24:00")];
    const day = [block("a", "20:00", "21:00"), block("b", "22:00", "22:50")];
    // b would be 22:30–23:20; past the event there is no room, so it ends at 23:59 (and stays flagged).
    expect(times(applyBlockTimeChange(day, "a", { end_time: "21:30" }, fixed))).toEqual({
      a: "20:00-21:30",
      b: "23:09-23:59",
    });
  });

  it("spaces blocks out around events", () => {
    const fixed = [span("Standup", "09:30", "10:30")];
    const day = [block("a", "08:00", "09:00"), block("b", "09:15", "10:00"), block("c", "11:00", "11:45")];
    expect(times(resolveOverlaps(day, fixed))).toEqual({
      a: "08:00-09:00",
      b: "10:45-11:30",
      c: "11:45-12:30",
    });
  });

  it("leaves a block on an event that runs to midnight where it is", () => {
    const fixed = [span("Late", "23:00", "24:00")];
    expect(times(resolveOverlaps([block("a", "23:15", "23:45")], fixed))).toEqual({ a: "23:15-23:45" });
  });

  it("finds free time around blocks and events", () => {
    const fixed = [span("Standup", "09:00", "09:30")];
    expect(firstFreeStart([block("a", "08:00", "09:00")], 480, 60, fixed)).toBe(570);
    expect(firstFreeStart([], 480, 30, fixed)).toBe(480);
    expect(firstFreeStart([], 23 * 60, 30, [span("Late", "23:00", "24:00")])).toBeNull();
  });

  it("reports blocks on an event apart from overlaps between blocks", () => {
    const fixed = [span("Standup", "10:00", "10:30")];
    const day = [block("a", "09:30", "10:15"), block("b", "11:00", "12:00"), block("bad", "13:00", "12:00")];
    expect(findTodayPlanBlockProblems(day, fixed)).toEqual({
      invalidBlockIds: ["bad"],
      overlappingBlockIds: [],
      fixedOverlapBlockIds: ["a"],
    });
  });

  it("counts events as busy time on the timeline", () => {
    const fixed = [span("Standup", "10:00", "10:30")];
    const day = [block("a", "08:00", "09:00")];
    expect(findTimelineGaps(day, 480, 720, fixed)).toEqual([
      { startMinutes: 540, endMinutes: 600 },
      { startMinutes: 630, endMinutes: 720 },
    ]);
    // Without the event, 09:00–14:00 would fold as one free stretch.
    const folded = timelineSegments(day, 480, 840, () => false, fixed).filter((segment) => segment.collapsed);
    expect(folded.map((segment) => [segment.startMinutes, segment.endMinutes])).toEqual([[630, 840]]);
    expect(timelineWindow([], "09:00", "17:00", [span("Early", "07:15", "07:45")])).toEqual({
      startMinutes: 420,
      endMinutes: 1020,
    });
  });
});

describe("planned_ahead_at", () => {
  it("defaults to null and survives a round trip", () => {
    const metadata = createDefaultTodayPlanMetadata();
    expect(metadata.planned_ahead_at).toBeNull();
    const stamped = { ...metadata, planned_ahead_at: "2026-12-20T20:15:00.000Z" };
    expect(parseTodayPlanNotes(serializeTodayPlanNotes(stamped)).metadata?.planned_ahead_at).toBe(
      "2026-12-20T20:15:00.000Z"
    );
  });

  it("reads anything but a string as null", () => {
    const notes = serializeTodayPlanNotes({
      ...createDefaultTodayPlanMetadata(),
      planned_ahead_at: 42 as unknown as string,
    });
    expect(parseTodayPlanNotes(notes).metadata?.planned_ahead_at).toBeNull();
  });
});

describe("isPlanStarted", () => {
  const empty = createDefaultTodayPlanMetadata();
  const block = { id: "b1", start_time: "09:00", end_time: "10:00", title: "Write", category: "deep_work" };

  it("is false for no row and for an empty plan", () => {
    expect(isPlanStarted([], null)).toBe(false);
    expect(isPlanStarted([], empty)).toBe(false);
  });

  it("is true with a block, a planned-ahead stamp or a confirmed ritual", () => {
    expect(isPlanStarted([block], null)).toBe(true);
    expect(isPlanStarted([], { ...empty, planned_ahead_at: "2026-12-20T20:00:00Z" })).toBe(true);
    expect(isPlanStarted([], { ...empty, ritual_completed_at: "2026-12-21T07:00:00Z" })).toBe(true);
  });
});
