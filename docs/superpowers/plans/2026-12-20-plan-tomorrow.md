# Plan Tomorrow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Plan tomorrow in the evening (intention, priorities, timeline), and confirm that plan in the morning through a short check-in (mood, gratitude, overview) that marks the Daily Plan ritual done.

**Architecture:**
- **Storage:** the evening writes tomorrow's `day_plans` row through the existing `TodayPlanner`, with a new metadata key `planned_ahead_at` in the notes envelope. No migration.
- **Flows:** a pure flow model in `planner-steps.ts` decides which steps run (`today`, `tomorrow`, `checkin`). The planner renders steps by id instead of fixed indices.
- **Entry points:**
  - the route reads `?day=tomorrow`;
  - a completion-page action after a new Evening Review;
  - a new Next up state.

**Tech Stack:** Next.js 16 App Router (server components, `searchParams` as a Promise), React 19, Supabase JS, Vitest and Testing Library (jsdom), lucide-react icons.

**Spec:** `docs/superpowers/specs/2026-12-20-plan-tomorrow-design.md`

## Global Constraints

- **Workspace:** the worktree `C:\Users\patri\Projekte\LifeQuest\lifequest-plan-tomorrow` on branch `feat/plan-tomorrow`. Run commands from there. It is Windows; Git Bash is available. Quote paths containing `(`, `)`, `[` or `]`.
- **Commits:** `git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit`. Every message ends with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Metadata key:** `planned_ahead_at: string | null` in `TodayPlanMetadata`. "Done" stays `ritual_completed_at`. An evening save never sets `ritual_completed_at`.
- **"Tomorrow is planned":** tomorrow's `day_plans` row exists with at least one block, or `planned_ahead_at`, or `ritual_completed_at`.
- **Copy, verbatim:**

| Place | Text |
| --- | --- |
| Tomorrow planner, intention title | "What should guide tomorrow?" |
| Tomorrow planner, priorities title | "What matters most tomorrow?" |
| Tomorrow planner, timeline title | "Shape tomorrow" |
| Tomorrow planner, save button | "Save plan for tomorrow" |
| Tomorrow planner, shell title | "Tomorrow's Plan" |
| Tomorrow editor, shell title | "Edit tomorrow's plan" |
| Tomorrow editor, heading | "Your plan for tomorrow" |
| Overview step, title | "Your day" |
| Overview step, description | "Planned last night. Start your day with it, or adjust it first." |
| Overview step, empty timeline | "Nothing on the timeline yet." |
| Overview step, buttons | "Start my day" (primary), "Adjust plan" (secondary) |
| Date label for tomorrow | "Tomorrow · Monday, December 21" (weekday, month, day of the plan date) |
| Completion action | "Plan tomorrow", or "Open tomorrow's plan" when tomorrow is planned, both to `/plan?day=tomorrow` |
| Next up | title "Plan tomorrow", text "Shape tomorrow while today is fresh.", link "Plan tomorrow" to `/plan?day=tomorrow` |

- **Unchanged:** the today flow (five steps, its copy, editor, streak), the morning push and the dashboard's `planCommitted`.
- **Docs:** every change is documented in `docs/` in the same task. Never touch the "Last verified" line in `docs/README.md`.
- **Dependencies and reuse:** no new dependencies. Reuse `src/components/ui/*`.
- **Verification before each task's commit:**
  - `npx vitest run <the task's test files>`;
  - `npx tsc --noEmit`;
  - `npx eslint <changed ts/tsx files>`.

---

### Task 1: Data and flow model

**Files:**
- Modify: `src/lib/today-plan.ts` (`TodayPlanMetadata` ~91-119, `createDefaultTodayPlanMetadata` ~153-168, `normalizeMetadata` ~260-314; add `isPlanStarted`)
- Modify: `src/lib/dates.ts` (add `tomorrowInTimezone` after `addDays`)
- Modify: `src/lib/day-plans.ts` (add `isPlanDateStarted`)
- Modify: `src/components/planning/planner-steps.ts`
- Test: `src/lib/today-plan.test.ts`, `src/lib/dates.test.ts`, `src/lib/day-plans.test.ts` (create if missing), `src/components/planning/planner-steps.test.ts`
- Docs: `docs/backend/data-model.md`, `docs/operations/testing.md`

**Interfaces (produced, used by Tasks 2–6):**
- `TodayPlanMetadata.planned_ahead_at: string | null`
- `isPlanStarted(blocks: readonly unknown[], metadata: TodayPlanMetadata | null): boolean` (today-plan.ts)
- `tomorrowInTimezone(timezone: string, now?: Date): string` (dates.ts)
- `isPlanDateStarted(supabase: SupabaseClient, userId: string, planDate: string): Promise<boolean>` (day-plans.ts; throws on a read error)
- In planner-steps.ts:
  - `type PlannerStepId = (typeof PLANNER_STEP_IDS)[number] | "overview"`
  - `type PlanDay = "today" | "tomorrow"`
  - `type PlannerFlow = "today" | "tomorrow" | "checkin"`
  - `parsePlanDay(value: unknown): PlanDay`
  - `plannerStepsFor(flow: PlannerFlow): readonly PlannerStepId[]`
  - `isPlannerFlow(value: unknown): value is PlannerFlow`
  - `furthestStepFor(metadata, flow?: PlannerFlow)`
  - `earlierStep(a, b, flow?: PlannerFlow)`
  - `plannerEntryFor(input: { day: PlanDay; metadata: TodayPlanMetadata | null; blocks: readonly unknown[]; requestedStep?: string }): { flow: PlannerFlow; startAt: "timeline" | undefined }`

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/today-plan.test.ts` (add `isPlanStarted`, `createDefaultTodayPlanMetadata`, `parseTodayPlanNotes`, `serializeTodayPlanNotes` to its imports from `@/lib/today-plan` if they are not imported already):

```ts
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
```

Append to `src/lib/dates.test.ts` (add `tomorrowInTimezone` to its import list):

```ts
describe('tomorrowInTimezone', () => {
  it('is the calendar day after today in the given zone', () => {
    // 23:30 UTC on Dec 20 is already Dec 21 in Berlin, so tomorrow there is Dec 22.
    const now = new Date('2026-12-20T23:30:00Z')
    expect(tomorrowInTimezone('UTC', now)).toBe('2026-12-21')
    expect(tomorrowInTimezone('Europe/Berlin', now)).toBe('2026-12-22')
  })

  it('crosses a month and a year', () => {
    expect(tomorrowInTimezone('UTC', new Date('2026-12-31T12:00:00Z'))).toBe('2027-01-01')
  })
})
```

Create `src/lib/day-plans.test.ts`, or if it exists append the `describe` block and merge the imports:

```ts
import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isPlanDateStarted } from "@/lib/day-plans";
import { createDefaultTodayPlanMetadata, serializeTodayPlanNotes } from "@/lib/today-plan";

function fakeClient(result: { data: unknown; error: unknown }, seen: Array<[string, unknown]> = []) {
  const builder = {
    select: () => builder,
    eq: (column: string, value: unknown) => {
      seen.push([column, value]);
      return builder;
    },
    maybeSingle: async () => result,
  };
  return { from: () => builder } as unknown as SupabaseClient;
}

describe("isPlanDateStarted", () => {
  it("reads the user's row for that date", async () => {
    const seen: Array<[string, unknown]> = [];
    await isPlanDateStarted(fakeClient({ data: null, error: null }, seen), "user-1", "2026-12-21");
    expect(seen).toEqual([
      ["user_id", "user-1"],
      ["plan_date", "2026-12-21"],
    ]);
  });

  it("is false without a row or with an empty one, true once planned ahead", async () => {
    expect(await isPlanDateStarted(fakeClient({ data: null, error: null }), "u", "d")).toBe(false);
    expect(
      await isPlanDateStarted(fakeClient({ data: { blocks: [], notes: null }, error: null }), "u", "d")
    ).toBe(false);
    const notes = serializeTodayPlanNotes({
      ...createDefaultTodayPlanMetadata(),
      planned_ahead_at: "2026-12-20T20:00:00Z",
    });
    expect(
      await isPlanDateStarted(fakeClient({ data: { blocks: [], notes }, error: null }), "u", "d")
    ).toBe(true);
  });

  it("throws when the read fails", async () => {
    await expect(
      isPlanDateStarted(fakeClient({ data: null, error: { message: "offline" } }), "u", "d")
    ).rejects.toBeTruthy();
  });
});
```

Append to `src/components/planning/planner-steps.test.ts`. Extend its import with `isPlannerFlow`, `parsePlanDay`, `plannerEntryFor` and `plannerStepsFor`; `createDefaultTodayPlanMetadata` is already imported.

```ts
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
  });

  it("requires per flow: tomorrow only a main focus, check-in mood and gratitude", () => {
    const withMain = {
      ...empty,
      outcomes: [{ id: "o1", role: "must_win" as const, title: "Ship", task_id: null, duration_minutes: 90 }],
    };
    expect(furthestStepFor(empty, "tomorrow")).toBe("priorities");
    expect(furthestStepFor(withMain, "tomorrow")).toBe("timeline");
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
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/lib/today-plan.test.ts src/lib/dates.test.ts src/lib/day-plans.test.ts src/components/planning/planner-steps.test.ts`
Expected: FAIL. The new exports are missing and `planned_ahead_at` is undefined.

- [ ] **Step 3: Add `planned_ahead_at` and `isPlanStarted`**

In `src/lib/today-plan.ts`:

1. In `interface TodayPlanMetadata`, directly after `ritual_completed_at: string | null;`, add:

```ts
  /**
   * When the plan was saved from the evening flow (`/plan?day=tomorrow`).
   * The morning check-in confirms such a plan; see planner-steps.ts.
   */
  planned_ahead_at: string | null;
```

2. In `createDefaultTodayPlanMetadata`, after `ritual_completed_at: null,` add `planned_ahead_at: null,`.
3. In `normalizeMetadata`, after the `ritual_completed_at:` property, add:

```ts
    planned_ahead_at:
      typeof value.planned_ahead_at === "string" ? value.planned_ahead_at : null,
```

4. At the end of the file add:

```ts
/**
 * Whether a day already has a plan worth editing rather than starting:
 * a block, a plan saved the evening before, or a confirmed ritual.
 */
export function isPlanStarted(
  blocks: readonly unknown[],
  metadata: TodayPlanMetadata | null
): boolean {
  return (
    blocks.length > 0 ||
    Boolean(metadata?.planned_ahead_at) ||
    Boolean(metadata?.ritual_completed_at)
  );
}
```

- [ ] **Step 4: Add `tomorrowInTimezone`**

In `src/lib/dates.ts`, directly after `addDays`:

```ts
/** The calendar day after today in `timezone`. After midnight that is the day after the new day. */
export function tomorrowInTimezone(timezone: string, now: Date = new Date()): string {
  return addDays(dateInTimezone(now, timezone), 1)
}
```

- [ ] **Step 5: Add `isPlanDateStarted`**

In `src/lib/day-plans.ts`, add `import { isPlanStarted, parseTodayPlanNotes } from "./today-plan";` to the imports and append:

```ts
/** Whether the user's plan for `planDate` is started (see isPlanStarted). Throws when the read fails. */
export async function isPlanDateStarted(
  supabase: SupabaseClient,
  userId: string,
  planDate: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from("day_plans")
    .select("blocks,notes")
    .eq("user_id", userId)
    .eq("plan_date", planDate)
    .maybeSingle();
  if (error) throw error;
  if (!data) return false;
  const row = data as { blocks?: unknown; notes?: string | null };
  return isPlanStarted(
    Array.isArray(row.blocks) ? row.blocks : [],
    parseTodayPlanNotes(row.notes ?? null).metadata
  );
}
```

If importing `./today-plan` from `day-plans.ts` creates an import cycle (today-plan importing day-plans), report it instead of working around it.

- [ ] **Step 6: Add the flow model**

In `src/components/planning/planner-steps.ts`:

1. Replace `export type PlannerStepId = (typeof PLANNER_STEP_IDS)[number];` with:

```ts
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
 * the evening before.
 */
export type PlannerFlow = "today" | "tomorrow" | "checkin";

const FLOW_STEPS: Record<PlannerFlow, readonly PlannerStepId[]> = {
  today: PLANNER_STEP_IDS,
  tomorrow: ["intention", "priorities", "timeline"],
  checkin: ["mood", "gratitude", "overview"],
};

export function plannerStepsFor(flow: PlannerFlow): readonly PlannerStepId[] {
  return FLOW_STEPS[flow];
}

export function isPlannerFlow(value: unknown): value is PlannerFlow {
  return value === "today" || value === "tomorrow" || value === "checkin";
}

/** Only the exact string "tomorrow" plans tomorrow; anything else is today. */
export function parsePlanDay(value: unknown): PlanDay {
  return value === "tomorrow" ? "tomorrow" : "today";
}
```

2. In `resolvePlannerStep`, inside the string branch, before the `PLANNER_STEP_IDS` check, add:

```ts
  if (value === "overview") return "overview";
```

3. Replace `furthestStepFor` with:

```ts
export function furthestStepFor(
  metadata: TodayPlanMetadata,
  flow: PlannerFlow = "today"
): PlannerStepId {
  const main = metadata.outcomes.find((outcome) => outcome.role === "must_win");
  const hasMain = Boolean(main?.title.trim());
  if (flow === "tomorrow") return hasMain ? "timeline" : "priorities";
  if (!metadata.mood) return "mood";
  if (gratitudeToSave(metadata.gratitude).length === 0) return "gratitude";
  if (flow === "checkin") return "overview";
  return hasMain ? "timeline" : "priorities";
}
```

Keep its doc comment, and add one sentence: "Each flow asks for its own answers: tomorrow only a main focus, the check-in a mood and one gratitude line."

4. Replace `earlierStep` with:

```ts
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
```

5. Add `isPlanStarted` to the existing import from `@/lib/today-plan` (it already imports `gratitudeToSave` and `TodayPlanMetadata`), and append:

```ts
/**
 * Which flow `/plan` runs and whether it opens on the timeline editor.
 *
 * Tomorrow: the evening flow, on the timeline once that day has a plan.
 * Today: the check-in when the plan was made the evening before and is not
 * confirmed yet (unless the full ritual was asked for with `?step=ritual`),
 * the editor when the day has blocks, otherwise the full ritual.
 */
export function plannerEntryFor({
  day,
  metadata,
  blocks,
  requestedStep,
}: {
  day: PlanDay;
  metadata: TodayPlanMetadata | null;
  blocks: readonly unknown[];
  requestedStep?: string;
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
  return { flow: "today", startAt: undefined };
}
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `npx vitest run src/lib/today-plan.test.ts src/lib/dates.test.ts src/lib/day-plans.test.ts src/components/planning`
Expected: PASS, including the existing `TodayPlanner.test.tsx` and `TodayPlanScreen.test.tsx` (they still use the today flow).

`npx tsc --noEmit` may now report places in `TodayPlanner.tsx` that index `STEP_COPY` or `PLANNER_STEP_IDS` with a `PlannerStepId`, because the union gained `overview`. If so, add `overview: { label: "Your day", title: "Your day", description: "Planned last night. Start your day with it, or adjust it first." }` to `STEP_COPY` in `TodayPlanner.tsx` (Task 3 uses exactly this entry) and change nothing else there.

- [ ] **Step 8: Document**

1. `docs/backend/data-model.md`: after the paragraph that starts "`tasks` and `day_plans` are actively used", add:

```markdown
A plan's metadata lives in `day_plans.notes` as `LIFEQUEST_TODAY_PLAN_V1:` plus JSON (`TodayPlanMetadata` in `src/lib/today-plan.ts`). `ritual_completed_at` marks the Daily Plan ritual as done. `planned_ahead_at` is set when the plan was saved the evening before from `/plan?day=tomorrow`; such a plan is confirmed by the morning check-in, which then sets `ritual_completed_at`. `isPlanStarted` treats a day as planned once it has a block or either timestamp.
```

2. `docs/operations/testing.md`, section "### Planning, tasks, and habits": add a bullet at the end of the list:

```markdown
- Plan tomorrow: `planned_ahead_at` and `isPlanStarted` (`src/lib/today-plan.test.ts`), `tomorrowInTimezone` (`src/lib/dates.test.ts`), `isPlanDateStarted` (`src/lib/day-plans.test.ts`), and the flow model in `src/components/planning/planner-steps.test.ts`: `parsePlanDay`, the steps of each flow, the required answers per flow, steps compared within a flow, and every case of `plannerEntryFor`.
```

- [ ] **Step 9: Verify and commit**

Run: `npx vitest run src/lib src/components/planning`, `npx tsc --noEmit`, `npx eslint src/lib/today-plan.ts src/lib/dates.ts src/lib/day-plans.ts src/components/planning/planner-steps.ts src/lib/today-plan.test.ts src/lib/dates.test.ts src/lib/day-plans.test.ts src/components/planning/planner-steps.test.ts src/components/planning/TodayPlanner.tsx`
Expected: all clean.

```bash
git add src/lib/today-plan.ts src/lib/dates.ts src/lib/day-plans.ts src/components/planning/planner-steps.ts src/lib/today-plan.test.ts src/lib/dates.test.ts src/lib/day-plans.test.ts src/components/planning/planner-steps.test.ts src/components/planning/TodayPlanner.tsx docs/backend/data-model.md docs/operations/testing.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(planning): flow model and planned-ahead stamp for planning tomorrow

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

(Leave `TodayPlanner.tsx` out of `git add` if Step 7 did not touch it.)

---

### Task 2: The check-in's overview

**Files:**
- Create: `src/components/planning/PlanOverview.tsx`
- Create: `src/components/planning/PlanOverview.test.tsx`

**Interfaces:**
- Consumes: `PRIORITY_LABELS`, `TodayPlanOutcome` from `@/lib/today-plan`; `DayPlanBlock` from `@/lib/types`; `Card`, `CardContent`, `Button` from `@/components/ui/*`.
- Produces (used by Task 3): `PlanOverview({ intention: string; outcomes: readonly TodayPlanOutcome[]; blocks: readonly DayPlanBlock[]; onAdjust: () => void; disabled?: boolean })`.

- [ ] **Step 1: Write the failing test**

Create `src/components/planning/PlanOverview.test.tsx`:

```tsx
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlanOverview } from "@/components/planning/PlanOverview";
import { PRIORITY_LABELS } from "@/lib/today-plan";
import type { DayPlanBlock } from "@/lib/types";

afterEach(cleanup);

const blocks: DayPlanBlock[] = [
  { id: "b2", start_time: "13:00", end_time: "14:00", title: "Gym", category: "exercise" },
  { id: "b1", start_time: "09:00", end_time: "10:30", title: "Write launch brief", category: "deep_work" },
];
const outcomes = [
  { id: "o1", role: "must_win" as const, title: "Write launch brief", task_id: "task-1", duration_minutes: 90 },
  { id: "o2", role: "progress" as const, title: "  ", task_id: null, duration_minutes: 60 },
  { id: "o3", role: "health" as const, title: "Gym", task_id: null, duration_minutes: 45 },
];

describe("PlanOverview", () => {
  it("shows the intention, the filled priorities with their labels and the blocks in time order", () => {
    render(<PlanOverview intention="Calm and focused" outcomes={outcomes} blocks={blocks} onAdjust={vi.fn()} />);

    expect(screen.getByText("Calm and focused")).toBeTruthy();
    const priorities = screen.getByRole("list", { name: "Priorities" });
    expect(within(priorities).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      `${PRIORITY_LABELS.must_win}Write launch brief`,
      `${PRIORITY_LABELS.health}Gym`,
    ]);
    const timeline = screen.getByRole("list", { name: "Timeline" });
    expect(within(timeline).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "09:00–10:30Write launch brief",
      "13:00–14:00Gym",
    ]);
  });

  it("leaves out an empty intention and says when the timeline is empty", () => {
    render(<PlanOverview intention="  " outcomes={[]} blocks={[]} onAdjust={vi.fn()} />);
    expect(screen.queryByText("Intention")).toBeNull();
    expect(screen.queryByRole("list", { name: "Priorities" })).toBeNull();
    expect(screen.getByText("Nothing on the timeline yet.")).toBeTruthy();
  });

  it("offers Adjust plan", () => {
    const onAdjust = vi.fn();
    render(<PlanOverview intention="" outcomes={outcomes} blocks={blocks} onAdjust={onAdjust} />);
    fireEvent.click(screen.getByRole("button", { name: "Adjust plan" }));
    expect(onAdjust).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/planning/PlanOverview.test.tsx`
Expected: FAIL, the module does not exist.

- [ ] **Step 3: Implement `PlanOverview`**

Create `src/components/planning/PlanOverview.tsx`:

```tsx
"use client";

import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PRIORITY_LABELS, type TodayPlanOutcome } from "@/lib/today-plan";
import type { DayPlanBlock } from "@/lib/types";

interface PlanOverviewProps {
  intention: string;
  outcomes: readonly TodayPlanOutcome[];
  blocks: readonly DayPlanBlock[];
  onAdjust: () => void;
  disabled?: boolean;
}

/**
 * The morning check-in's last step: the plan made the evening before at a
 * glance. Starting the day is the planner's footer button; adjusting leads
 * into the full ritual's priorities and timeline.
 */
export function PlanOverview({ intention, outcomes, blocks, onAdjust, disabled = false }: PlanOverviewProps) {
  const priorities = outcomes.filter((outcome) => outcome.title.trim());
  const sorted = blocks.slice().sort((a, b) => a.start_time.localeCompare(b.start_time));

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-5">
      <Card className="rounded-3xl">
        <CardContent className="space-y-5 p-5 sm:p-6">
          {intention.trim() && (
            <section className="space-y-1">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Intention</h2>
              <p className="text-base">{intention.trim()}</p>
            </section>
          )}

          {priorities.length > 0 && (
            <section className="space-y-2">
              <h2 id="plan-overview-priorities" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Priorities
              </h2>
              <ul aria-label="Priorities" className="space-y-1.5">
                {priorities.map((outcome) => (
                  <li key={outcome.id} className="flex items-baseline gap-2 text-sm">
                    <span className="shrink-0 font-semibold text-primary">{PRIORITY_LABELS[outcome.role]}</span>
                    <span className="min-w-0 truncate">{outcome.title.trim()}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Timeline</h2>
            {sorted.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing on the timeline yet.</p>
            ) : (
              <ul aria-label="Timeline" className="space-y-1.5">
                {sorted.map((block) => (
                  <li key={block.id} className="flex items-baseline gap-3 text-sm">
                    <span className="w-24 shrink-0 tabular-nums text-muted-foreground">
                      {block.start_time}–{block.end_time}
                    </span>
                    <span className="min-w-0 truncate">{block.title}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </CardContent>
      </Card>

      <Button type="button" variant="outline" size="lg" onClick={onAdjust} disabled={disabled} className="h-12 justify-self-start">
        <SlidersHorizontal aria-hidden="true" className="mr-1.5 size-4" />
        Adjust plan
      </Button>
    </div>
  );
}
```

The test reads `textContent` of each list item as label followed by title with no separator; keep the markup exactly as above, with no extra text nodes between the spans.

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run src/components/planning/PlanOverview.test.tsx`
Expected: PASS.

- [ ] **Step 5: Verify and commit**

Run: `npx tsc --noEmit`, `npx eslint src/components/planning/PlanOverview.tsx src/components/planning/PlanOverview.test.tsx`

```bash
git add src/components/planning/PlanOverview.tsx src/components/planning/PlanOverview.test.tsx
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(planning): overview of a plan made the evening before

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

(Docs for this component come with Task 4, which documents the check-in as a whole.)

---

### Task 3: Tomorrow and check-in flows in `TodayPlanner`

**Files:**
- Modify: `src/components/planning/TodayPlanner.tsx`
- Modify: `src/components/planning/TodayPlanner.test.tsx` (append a describe block)
- Docs: `docs/operations/testing.md`

**Interfaces:**
- Consumes (Task 1): `PlannerFlow`, `PlannerStepId`, `plannerStepsFor`, `isPlannerFlow`, `furthestStepFor(metadata, flow)`, `earlierStep(a, b, flow)`, `TodayPlanMetadata.planned_ahead_at`. From Task 2: `PlanOverview`.
- Produces (used by Task 4): a new optional prop `flow?: PlannerFlow` on `TodayPlanner` (default `"today"`). With `startAt="timeline"` it is the editor of that flow's day.

**Behaviour to implement** (the spec's "Evening flow", "Morning check-in" and "Drafts"):
- **Steps** come from `plannerStepsFor(flow)`. `flow` is state, so "Adjust plan" can switch to `today`.
- **Tomorrow flow:**
  - Copy overrides per Global Constraints.
  - The last step's button reads "Save plan for tomorrow" and calls `saveTomorrowPlan`. It saves `planned_ahead_at` (kept if set, else now) and keeps `ritual_completed_at`, mood and gratitude as stored.
  - No streak call. It calls `requestCalendarSync`, then `router.push(returnHref)`.
  - The editor (`startAt="timeline"` with `flow="tomorrow"`) saves with the same stamp rules and never sets `ritual_completed_at`. It hides the "Start the full daily ritual instead" link.
- **Check-in flow:**
  - The last step is `overview`, rendering `PlanOverview`. The footer's primary button "Start my day" calls `startMyDay`, which commits like `commitPlan` without the main-focus check.
  - "Adjust plan" switches to `flow = "today"` at the `priorities` step.
- **Drafts:** they store `flow`. On restore, the stored step is used only when the draft's flow equals the mounting flow (a draft without a flow counts as `today`). The step is clamped by `furthestStepFor(metadata, flow)`.

- [ ] **Step 1: Write the failing tests**

Append to `src/components/planning/TodayPlanner.test.tsx`, after the existing `describe("TodayPlanner", …)` block and before `describe("journalAnchorTitles", …)`:

```tsx
describe("TodayPlanner flows", () => {
  const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));
  const planMainText = (title: string) => {
    fireEvent.click(screen.getByRole("button", { name: /Choose your main task/ }));
    fireEvent.change(screen.getByRole("combobox", { name: "Search your tasks" }), {
      target: { value: title },
    });
    fireEvent.click(screen.getByRole("option", { name: /without a task/ }));
  };
  const plannedAhead = (extra: Partial<ReturnType<typeof createDefaultTodayPlanMetadata>> = {}) =>
    serializeTodayPlanNotes({
      ...createDefaultTodayPlanMetadata(),
      intention: "Calm and focused",
      outcomes: [
        { id: "o1", role: "must_win", title: "Write launch brief", task_id: "task-1", duration_minutes: 90 },
      ],
      planned_ahead_at: "2026-07-24T20:00:00.000Z",
      ...extra,
    });
  const aheadBlock = {
    id: "block-1",
    start_time: "09:00",
    end_time: "10:30",
    title: "Write launch brief",
    category: "deep_work" as const,
  };
  const savedMetadata = (call = 0) => {
    const notes = upsertDayPlan.mock.calls[call][2].notes as string;
    return JSON.parse(notes.slice(notes.indexOf(":") + 1)).metadata;
  };

  describe("tomorrow", () => {
    const tomorrowProps = { ...defaultProps, date: "2026-07-26", dateLabel: "Tomorrow · Sunday, July 26", flow: "tomorrow" as const };

    it("asks for intention, priorities and the timeline in three steps", () => {
      render(<TodayPlanner {...tomorrowProps} />);
      expect(screen.getByRole("heading", { name: "What should guide tomorrow?" })).toBeTruthy();
      expect(screen.getByText(/Step 1 of 3/)).toBeTruthy();
      expect(screen.getByText("Tomorrow · Sunday, July 26")).toBeTruthy();
      next();
      expect(screen.getByRole("heading", { name: "What matters most tomorrow?" })).toBeTruthy();
      next();
      expect(screen.getByRole("alert").textContent).toContain("Choose your main focus");
      planMainText("Ship the release");
      next();
      expect(screen.getByRole("heading", { name: "Shape tomorrow" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Save plan for tomorrow" })).toBeTruthy();
    });

    it("saves tomorrow's plan as planned ahead, not done, without a streak day", async () => {
      render(<TodayPlanner {...tomorrowProps} />);
      next();
      planMainText("Ship the release");
      next();
      fireEvent.click(screen.getByRole("button", { name: "Save plan for tomorrow" }));

      await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard"));
      expect(upsertDayPlan.mock.calls[0][2].plan_date).toBe("2026-07-26");
      const metadata = savedMetadata();
      expect(typeof metadata.planned_ahead_at).toBe("string");
      expect(metadata.ritual_completed_at).toBeNull();
      expect(metadata.outcomes[0].title).toBe("Ship the release");
      expect(recordStreakDay).not.toHaveBeenCalled();
      expect(requestCalendarSync).toHaveBeenCalledTimes(1);
    });

    it("edits a planned tomorrow without confirming it", async () => {
      render(
        <TodayPlanner
          {...tomorrowProps}
          startAt="timeline"
          initialBlocks={[aheadBlock]}
          initialNotes={plannedAhead()}
        />
      );
      expect(screen.getByRole("heading", { name: "Your plan for tomorrow" })).toBeTruthy();
      expect(screen.queryByRole("link", { name: /start the full daily ritual/i })).toBeNull();

      // A keyboard nudge is a real change, so Save wakes up.
      fireEvent.keyDown(screen.getByLabelText("Write launch brief, 09:00 to 10:30"), {
        key: "ArrowDown",
      });
      fireEvent.click(screen.getByRole("button", { name: "Save plan" }));

      await waitFor(() => expect(upsertDayPlan).toHaveBeenCalled());
      const metadata = savedMetadata();
      expect(metadata.ritual_completed_at).toBeNull();
      expect(metadata.planned_ahead_at).toBe("2026-07-24T20:00:00.000Z");
    });
  });

  describe("check-in", () => {
    const checkinProps = {
      ...defaultProps,
      flow: "checkin" as const,
      initialBlocks: [aheadBlock],
      initialNotes: plannedAhead(),
    };

    const answerMoodAndGratitude = () => {
      fireEvent.click(screen.getByRole("button", { name: /good/i }));
      next();
      fireEvent.change(screen.getByLabelText("I'm grateful for…"), { target: { value: "Sunshine" } });
      next();
    };

    it("asks mood and gratitude, then shows the plan made last night", () => {
      render(<TodayPlanner {...checkinProps} />);
      expect(screen.getByText(/Step 1 of 3/)).toBeTruthy();
      answerMoodAndGratitude();
      expect(screen.getByRole("heading", { name: "Your day" })).toBeTruthy();
      expect(screen.getByText("Planned last night. Start your day with it, or adjust it first.")).toBeTruthy();
      expect(screen.getByText("Calm and focused")).toBeTruthy();
      expect(within(screen.getByRole("list", { name: "Timeline" })).getByText("Write launch brief")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Start my day" })).toBeTruthy();
    });

    it("Start my day confirms the plan with the new mood and gratitude and counts the streak", async () => {
      render(<TodayPlanner {...checkinProps} />);
      answerMoodAndGratitude();
      fireEvent.click(screen.getByRole("button", { name: "Start my day" }));

      await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard"));
      expect(upsertDayPlan.mock.calls[0][2].plan_date).toBe("2026-07-25");
      expect(upsertDayPlan.mock.calls[0][2].blocks).toEqual([aheadBlock]);
      const metadata = savedMetadata();
      expect(metadata.mood).toBe("good");
      expect(metadata.gratitude).toEqual(["Sunshine"]);
      expect(typeof metadata.ritual_completed_at).toBe("string");
      expect(metadata.planned_ahead_at).toBe("2026-07-24T20:00:00.000Z");
      expect(recordStreakDay).toHaveBeenCalledTimes(1);
    });

    it("Adjust plan continues in the full ritual at the priorities and saves from the timeline", async () => {
      render(<TodayPlanner {...checkinProps} />);
      answerMoodAndGratitude();
      fireEvent.click(screen.getByRole("button", { name: "Adjust plan" }));

      expect(screen.getByRole("heading", { name: "Set your priorities" })).toBeTruthy();
      expect(screen.getByText(/Step 4 of 5/)).toBeTruthy();
      next();
      fireEvent.click(screen.getByRole("button", { name: "Save plan" }));

      await waitFor(() => expect(recordStreakDay).toHaveBeenCalledTimes(1));
      expect(typeof savedMetadata().ritual_completed_at).toBe("string");
    });

    it("opens an evening draft at the mood, keeping its priorities", () => {
      sessionStorage.setItem(
        "lifequest:today-plan:user-1:2026-07-25",
        JSON.stringify({
          metadata: {
            ...createDefaultTodayPlanMetadata(),
            outcomes: [
              { id: "o9", role: "must_win", title: "Draft focus", task_id: null, duration_minutes: 90 },
            ],
            planned_ahead_at: "2026-07-24T20:00:00.000Z",
          },
          blocks: [aheadBlock],
          step: "timeline",
          flow: "tomorrow",
        })
      );
      render(<TodayPlanner {...checkinProps} />);
      expect(screen.getByRole("heading", { name: "How are you feeling right now?" })).toBeTruthy();
      answerMoodAndGratitude();
      expect(within(screen.getByRole("list", { name: "Priorities" })).getByText("Draft focus")).toBeTruthy();
    });
  });
});
```

The "edits a planned tomorrow" test dirties the editor with the keyboard nudge from the existing test "edits an existing plan in place". The helpers `next` and `planMainText` are redefined in the new describe because the originals live inside `describe("TodayPlanner")`. All mocks (`push`, `upsertDayPlan`, `recordStreakDay`, `requestCalendarSync`), `within`, `createDefaultTodayPlanMetadata` and `serializeTodayPlanNotes` are already imported or defined at the top of the file.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/components/planning/TodayPlanner.test.tsx`
Expected: the new "TodayPlanner flows" tests FAIL. There is no `flow` prop yet, so every flow renders the today ritual. The existing tests still pass.

- [ ] **Step 3: Steps by id instead of fixed indices**

In `src/components/planning/TodayPlanner.tsx`:

1. **Imports.** Extend the planner-steps import to:

```tsx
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
```

(`PLANNER_STEP_IDS` is no longer used in this file; remove it from the import.)

2. **Props.** In `interface TodayPlannerProps`, after `startAt?: PlannerEntryPoint;`, add:

```tsx
  /**
   * Which steps run: the full ritual for today (default), the evening's
   * planning of tomorrow, or the morning check-in confirming a plan made
   * the evening before. Chosen by the route (plannerEntryFor).
   */
  flow?: PlannerFlow;
```

3. **Drafts.** Change `StoredDraft` to:

```tsx
interface StoredDraft extends PlannerDraft {
  step: PlannerStepId | null;
  /** The flow the draft was left in; drafts from before flows existed have none. */
  flow: PlannerFlow | null;
}
```

In `normalizeDraft`, change the candidate type to `Partial<PlannerDraft> & { step?: unknown; flow?: unknown }`, and the return to:

```tsx
  return metadata
    ? {
        metadata,
        blocks,
        step: resolvePlannerStep(candidate.step),
        flow: isPlannerFlow(candidate.flow) ? candidate.flow : null,
      }
    : null;
```

4. **Copy.** Add the `overview` entry to `STEP_COPY` if Task 1 did not already:

```tsx
  overview: {
    label: "Your day",
    title: "Your day",
    description: "Planned last night. Start your day with it, or adjust it first.",
  },
```

Directly after `STEP_COPY`, replace the `const STEPS = …` line and the five `*_STEP` constants (and their comment) with:

```tsx
/** Titles the evening's planning of tomorrow asks instead of today's. */
const TOMORROW_TITLES: Partial<Record<PlannerStepId, string>> = {
  intention: "What should guide tomorrow?",
  priorities: "What matters most tomorrow?",
  timeline: "Shape tomorrow",
};

function stepCopy(flow: PlannerFlow, id: PlannerStepId) {
  const copy = STEP_COPY[id];
  const title = flow === "tomorrow" ? TOMORROW_TITLES[id] ?? copy.title : copy.title;
  return { ...copy, title };
}
```

5. **Component signature.** Add `flow: initialFlow = "today",` to the destructured props (after `startAt,`).

6. **Step state.** Replace

```tsx
  const [step, setStep] = useState(
    startAt === "timeline" ? TIMELINE_STEP : MOOD_STEP
  );
```

with

```tsx
  const [flow, setFlow] = useState<PlannerFlow>(initialFlow);
  const steps = plannerStepsFor(flow);
  const [step, setStep] = useState(() =>
    startAt === "timeline" ? plannerStepsFor(initialFlow).indexOf("timeline") : 0
  );
  const stepId = steps[step];
  const copy = stepCopy(flow, stepId);
```

Remove the later line `const stepId = PLANNER_STEP_IDS[step];` (just above the draft-saving effect), since `stepId` is now defined here.

7. **Draft restore.** In the restore effect, replace the `if (!editMode) { … }` block with:

```tsx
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
```

Update that effect's trailing comment to "Restores once per user and day; editMode and initialFlow are fixed for the mount."

8. **Draft save.** In the draft-saving effect, change the stored object to `{ ...currentDraft, step: stepId, flow }` and add `flow` to that effect's dependency list.

9. **Validation and navigation.** In `validateCurrentStep`, replace each `step === MOOD_STEP` with `stepId === "mood"`, `step === GRATITUDE_STEP` with `stepId === "gratitude"`, `step === OUTCOMES_STEP` with `stepId === "priorities"`, and `step === TIMELINE_STEP` with `stepId === "timeline"`. In `goNext`, replace `if (step === OUTCOMES_STEP)` with `if (stepId === "priorities")` and `STEPS.length - 1` with `steps.length - 1`.

10. **Rendering.** In the JSX, replace:
    - `step === MOOD_STEP &&` with `stepId === "mood" &&`; the same for gratitude, intention, priorities (`OUTCOMES_STEP`) and timeline;
    - `STEPS[step].label` with `copy.label`;
    - `STEPS[step].title` with `copy.title`;
    - `STEPS[step].description` with `copy.description`;
    - `STEPS.length` with `steps.length` (header status and `stepCount`).

    In the intention step, the sr-only label text `What should guide today?` becomes `{copy.title}`.

- [ ] **Step 4: Save rules per flow**

1. **`savePlanEdits`.** Replace its `savedMetadata` with:

```tsx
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
```

Update its doc comment: add "For tomorrow's plan the ritual timestamp is left alone and the planned-ahead stamp is kept or set."

2. **Split `commitPlan`** into the checks and a shared persist step. Replace `commitPlan` with:

```tsx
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
        notes: serializeTodayPlanNotes(committedMetadata, parsedNotes.legacyNotes),
      });
      // (keep the existing streak block, draft removal, requestCalendarSync,
      // lifequest-data-updated event, router.push(returnHref) and
      // router.refresh() exactly as they are in commitPlan today)
    } catch (error) {
      // (keep the existing catch block of commitPlan unchanged)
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
      setStepError("Resolve the highlighted plan issues before committing the day.");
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
```

The two parenthesised comments mean: move the existing code of `commitPlan`'s `try` (from the streak `try` through `router.refresh();`) and its `catch` body into `persistCommittedPlan` verbatim. Do not leave those comments in the file.

3. **`saveTomorrowPlan`.** Add after `startMyDay`:

```tsx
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
```

- [ ] **Step 5: Footer, header and the overview step**

1. In `footerActions`, the left button: replace `step === MOOD_STEP || editMode` (both occurrences) with `step === 0 || editMode`.
2. Replace the final `) : (` branch (the "Save plan" commit button) with:

```tsx
      ) : flow === "tomorrow" ? (
        <Button type="button" size="lg" onClick={() => void saveTomorrowPlan()} disabled={saving} className="h-12">
          <Check className="mr-1.5 size-4" />
          {saving ? "Saving…" : saveError ? "Retry save" : "Save plan for tomorrow"}
        </Button>
      ) : flow === "checkin" ? (
        <Button type="button" size="lg" onClick={() => void startMyDay()} disabled={saving} className="h-12">
          <Check className="mr-1.5 size-4" />
          {saving ? "Saving…" : saveError ? "Retry save" : "Start my day"}
        </Button>
      ) : (
        <Button type="button" size="lg" onClick={() => void commitPlan()} disabled={saving} className="h-12">
          <Check className="mr-1.5 size-4" />
          {saving ? "Saving…" : saveError ? "Retry save" : "Save plan"}
        </Button>
      )}
```

The `step < STEPS.length - 1` condition before it becomes `step < steps.length - 1`.

3. The `StepFlowShell` title becomes:

```tsx
      title={
        editMode
          ? flow === "tomorrow" ? "Edit tomorrow's plan" : "Edit today's plan"
          : flow === "tomorrow" ? "Tomorrow's Plan" : "Today's Plan"
      }
```

4. The step heading's edit text `"Your plan for today"` becomes `flow === "tomorrow" ? "Your plan for tomorrow" : "Your plan for today"`.
5. The editor's "Start the full daily ritual instead" paragraph renders only when `editMode && flow !== "tomorrow"`.
6. After the timeline step's JSX block (`{stepId === "timeline" && (…)}`), add:

```tsx
        {stepId === "overview" && (
          <PlanOverview
            intention={metadata.intention}
            outcomes={metadata.outcomes}
            blocks={blocks}
            onAdjust={adjustPlan}
            disabled={saving}
          />
        )}
```

- [ ] **Step 6: Run the planner tests to verify they pass**

Run: `npx vitest run src/components/planning`
Expected: PASS, both the existing tests and the new "TodayPlanner flows".

- [ ] **Step 7: Document tests**

`docs/operations/testing.md`, the "Plan tomorrow:" bullet from Task 1: append

```markdown
 The planner's flows are in `src/components/planning/TodayPlanner.test.tsx`: tomorrow's three steps and copy, saving tomorrow's plan as planned ahead without confirming it or counting a streak day, editing a planned tomorrow without confirming it; the check-in's three steps and overview, "Start my day" confirming the plan with the new mood and gratitude and counting the streak, "Adjust plan" continuing at the priorities (step 4 of 5) and saving from the timeline, and an evening draft restored into the check-in at the mood with its priorities kept. `PlanOverview` is in `src/components/planning/PlanOverview.test.tsx`.
```

- [ ] **Step 8: Verify and commit**

Run: `npx vitest run src/components/planning`, `npx tsc --noEmit`, `npx eslint src/components/planning/TodayPlanner.tsx src/components/planning/TodayPlanner.test.tsx`

```bash
git add src/components/planning/TodayPlanner.tsx src/components/planning/TodayPlanner.test.tsx docs/operations/testing.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(planning): plan tomorrow and check in on it in the morning

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: `/plan?day=tomorrow`

**Files:**
- Modify: `src/app/(app)/plan/page.tsx`
- Modify: `src/components/planning/TodayPlanScreen.tsx`
- Modify: `src/components/planning/TodayPlanScreen.test.tsx`
- Docs:
  - `docs/features/planning-tasks-habits.md` ("## Today Plan", "### Steps", "### Persistence and drafts", "### Streak");
  - `docs/routes.md` (`/plan` row);
  - `docs/features/push-notifications.md`;
  - `docs/operations/testing.md`.

**Interfaces:**
- Consumes (Task 1): `parsePlanDay`, `plannerEntryFor`, `tomorrowInTimezone`, `parseTodayPlanNotes`. From Task 3: the `flow` prop.
- Produces: `TodayPlanScreen({ requestedStep?, day?: PlanDay, embedded?, returnHref? })`.

- [ ] **Step 1: Write the failing tests**

In `src/components/planning/TodayPlanScreen.test.tsx`:

1. Make the fake builder record `eq` calls. Add to the hoisted mocks object `eqCalls: [] as Array<[string, string, unknown]>`, and in `beforeEach` reset `mocks.eqCalls.length = 0`. Change the builder's `eq` to:

```ts
eq: (column: string, value: unknown) => { mocks.eqCalls.push([table, column, value]); return builder },
```

2. Let the plan row be overridable. Add `planRow: { blocks: [savedBlock], notes: 'Keep these notes' } as unknown` to the hoisted mocks; in `beforeEach` set `mocks.planRow = { blocks: [savedBlock], notes: 'Keep these notes' }`; in the data selection use `table === 'day_plans' ? mocks.planRow`.

3. Add `import { createDefaultTodayPlanMetadata, serializeTodayPlanNotes } from '@/lib/today-plan'` and these tests inside the describe:

```ts
  it('plans tomorrow in the profile timezone and reads that day', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T21:00:00Z') })
    mocks.planRow = null
    const screen = await TodayPlanScreen({ day: 'tomorrow' })
    vi.useRealTimers()

    expect(screen.props.date).toBe('2026-12-21')
    expect(screen.props.dateLabel).toBe('Tomorrow · Monday, December 21')
    expect(screen.props.flow).toBe('tomorrow')
    expect(screen.props.startAt).toBeUndefined()
    expect(mocks.eqCalls).toContainEqual(['day_plans', 'plan_date', '2026-12-21'])
    expect(mocks.eqCalls).toContainEqual(['habit_logs', 'log_date', '2026-12-21'])
    expect(mocks.eqCalls).toContainEqual(['journal_entries', 'entry_date', '2026-12-21'])
  })

  it('opens a planned tomorrow on the timeline', async () => {
    const screen = await TodayPlanScreen({ day: 'tomorrow' })
    expect(screen.props.flow).toBe('tomorrow')
    expect(screen.props.startAt).toBe('timeline')
  })

  it('opens the check-in for a plan made the evening before', async () => {
    mocks.planRow = {
      blocks: [savedBlock],
      notes: serializeTodayPlanNotes({ ...createDefaultTodayPlanMetadata(), planned_ahead_at: '2026-12-19T20:00:00Z' }),
    }
    const screen = await TodayPlanScreen({})
    expect(screen.props.flow).toBe('checkin')
    expect(screen.props.startAt).toBeUndefined()
  })

  it('sorts tasks overdue for tomorrow first, then those due tomorrow', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T10:00:00Z') })
    mocks.from.mockImplementation((table: string) => {
      const data = table === 'profiles' ? mocks.profile
        : table === 'tasks' ? [
          { id: 'later', title: 'Later', priority: 'high', due_date: '2026-12-25', estimate_minutes: null },
          { id: 'due', title: 'Due tomorrow', priority: 'low', due_date: '2026-12-21', estimate_minutes: null },
          { id: 'over', title: 'Due today', priority: 'low', due_date: '2026-12-20', estimate_minutes: null },
        ]
          : table === 'day_plans' ? null : []
      const builder = {
        select: () => builder, eq: () => builder, order: () => builder, is: () => builder, neq: () => builder,
        limit: () => builder, or: () => builder, maybeSingle: () => builder,
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data, error: null }).then(resolve),
      }
      return builder
    })
    const screen = await TodayPlanScreen({ day: 'tomorrow' })
    vi.useRealTimers()
    expect(screen.props.tasks.map((task: { id: string }) => task.id)).toEqual(['over', 'due', 'later'])
    expect(screen.props.tasks[0].isOverdue).toBe(true)
  })

  it('keeps today as it was without a day', async () => {
    const screen = await TodayPlanScreen({})
    expect(screen.props.flow).toBe('today')
    expect(screen.props.startAt).toBe('timeline')
  })
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/components/planning/TodayPlanScreen.test.tsx`
Expected: the new tests FAIL. `day` is ignored, and `flow` is undefined.

- [ ] **Step 3: Route**

Replace `src/app/(app)/plan/page.tsx` with:

```tsx
import { TodayPlanScreen } from '@/components/planning/TodayPlanScreen'
import { parsePlanDay } from '@/components/planning/planner-steps'

export default async function TodayPlanPage({ searchParams }: {
  searchParams?: Promise<{ step?: string; day?: string }>
}) {
  const params = searchParams ? await searchParams : {}
  return <TodayPlanScreen requestedStep={params.step} day={parsePlanDay(params.day)} />
}
```

- [ ] **Step 4: Screen**

In `src/components/planning/TodayPlanScreen.tsx`:

1. Imports: change the dates import to `import { dateInTimezone, tomorrowInTimezone } from "@/lib/dates";`, and add `import { plannerEntryFor, type PlanDay } from "@/components/planning/planner-steps";` and `import { parseTodayPlanNotes } from "@/lib/today-plan";`.
2. Replace `function dateLabel(timezone: string) {…}` with:

```tsx
/** "Sunday, December 20" for a date key, read as that calendar day. */
function formatPlanDate(planDate: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date(`${planDate}T12:00:00Z`));
}
```

3. Add `day = "today",` to the destructured props, and `day?: PlanDay;` to their type.
4. Replace `const today = dateInTimezone(new Date(), timezone);` with:

```tsx
  // The day being planned: today, or tomorrow from the evening flow. Every
  // date-bound read below uses it.
  const planDate = day === "tomorrow" ? tomorrowInTimezone(timezone) : dateInTimezone(new Date(), timezone);
```

Replace every later use of `today` in this file with `planDate`: `log_date`, `entry_date`, `plan_date`, `isOverdue`.

5. Replace the tasks `.sort(…)` comparator with:

```tsx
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
```

6. After `const blocks: DayPlanBlock[] = …`, add:

```tsx
  const entry = plannerEntryFor({
    day,
    metadata: parseTodayPlanNotes(plan?.notes ?? null).metadata,
    blocks,
    requestedStep,
  });
```

7. In the returned `<TodayPlanner …>`:
   - `date={planDate}`;
   - `dateLabel={day === "tomorrow" ? \`Tomorrow · ${formatPlanDate(planDate)}\` : formatPlanDate(planDate)}`;
   - add `flow={entry.flow}`;
   - replace the `startAt={…}` expression and its comment with:

```tsx
      // Tomorrow: the evening flow, on the timeline once it has a plan.
      // Today: the check-in for a plan made the evening before, the editor
      // for a day with blocks (the full ritual is `?step=ritual`), otherwise
      // the ritual from the start. See plannerEntryFor.
      startAt={entry.startAt}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/components/planning`
Expected: PASS (existing screen tests included).

- [ ] **Step 6: Document**

1. `docs/routes.md`, `/plan` row: replace its description with:

```markdown
Plan editor (timeline with Save plan) when today has blocks, otherwise the five-step daily ritual. A plan saved the evening before and not yet confirmed opens the morning check-in instead. `?step=ritual` forces the ritual; `?step=timeline` opens the editor. `?day=tomorrow` plans tomorrow (intention, priorities, timeline), or opens tomorrow's plan on the timeline once it has one; any other `day` value means today
```

2. `docs/features/planning-tasks-habits.md`, at the end of the "## Today Plan" section (before "## Task manager"), add:

```markdown
### Planning tomorrow and the morning check-in

`/plan?day=tomorrow` (`src/app/(app)/plan/page.tsx`, `parsePlanDay`) plans the next calendar day in the profile timezone (`tomorrowInTimezone`). `TodayPlanScreen` reads that day's plan, habit logs and entries; tasks overdue for that day come first, then those due that day. The header reads "Tomorrow · {weekday, month day}".

Which steps run is decided by `plannerEntryFor` (`src/components/planning/planner-steps.ts`):

| Case | Flow |
| --- | --- |
| `?day=tomorrow`, no plan for tomorrow yet | Evening flow from the start |
| `?day=tomorrow`, tomorrow has a plan (a block, `planned_ahead_at` or `ritual_completed_at`) | Tomorrow's plan on the timeline (editor) |
| Today, plan saved the evening before and not confirmed, no `?step=ritual` | Morning check-in |
| Today, blocks present, no `?step=ritual` | Editor (unchanged) |
| Otherwise | Full five-step ritual (unchanged) |

- **Evening flow:**
  - Three steps: "What should guide tomorrow?", "What matters most tomorrow?" (main focus required) and "Shape tomorrow".
  - "Save plan for tomorrow" stores the plan with `planned_ahead_at` and leaves `ritual_completed_at`, mood and gratitude as they were. It earns no XP, counts no streak day and syncs the calendar.
  - Editing tomorrow's plan on the timeline never confirms it either, and has no link to the full ritual.
- **Morning check-in:**
  - Mood, gratitude, then "Your day" (`src/components/planning/PlanOverview.tsx`). That step shows the intention, the filled priorities and the blocks in time order, or "Nothing on the timeline yet."
  - "Start my day" stores the new mood and gratitude and sets `ritual_completed_at`. It counts the streak day and syncs the calendar like the ritual's last step, and leaves the blocks as planned.
  - "Adjust plan" continues in the full ritual at the priorities (step 4 of 5), keeping the answers; "Save plan" there confirms the plan.
- **Unchanged:** the dashboard and the morning reminder still treat the Daily Plan ritual as done only once `ritual_completed_at` is set, so a plan made ahead is still offered and reminded until the check-in.
- **Drafts** store the flow they were left in. A draft restored into another flow keeps its answers but starts that flow at its first step. The step is clamped by the flow's required answers: tomorrow needs a main focus; the check-in needs a mood and one gratitude line.
```

3. `docs/features/push-notifications.md`: after the bullet that starts "- The `daily_plan` ritual in `ritual_settings` is enabled and has a reminder time", add a bullet:

```markdown
- A plan saved the evening before (`/plan?day=tomorrow`) is not confirmed until the morning check-in, so it still gets the morning reminder, and `/plan` then opens the check-in.
```

4. `docs/operations/testing.md`, the "Plan tomorrow:" bullet: append

```markdown
 Which day and flow `/plan` opens is in `src/components/planning/TodayPlanScreen.test.tsx`: tomorrow in the profile timezone with that day's plan, habit logs and entries, a planned tomorrow on the timeline, the check-in for a plan made the evening before, tasks overdue for tomorrow before those due tomorrow, and today unchanged without a day.
```

- [ ] **Step 7: Verify and commit**

Run: `npx vitest run src/components/planning src/lib`, `npx tsc --noEmit`, `npx eslint "src/app/(app)/plan/page.tsx" src/components/planning/TodayPlanScreen.tsx src/components/planning/TodayPlanScreen.test.tsx`

```bash
git add "src/app/(app)/plan/page.tsx" src/components/planning/TodayPlanScreen.tsx src/components/planning/TodayPlanScreen.test.tsx docs/routes.md docs/features/planning-tasks-habits.md docs/features/push-notifications.md docs/operations/testing.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(planning): open the planner for tomorrow with ?day=tomorrow

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: "Plan tomorrow" after the Evening Review

**Files:**
- Modify: `src/components/journal/journal-complete.tsx` (props and the buttons block ~189-213)
- Modify: `src/components/journal/journal-complete.test.tsx`
- Modify: `src/components/journal/entry-form.tsx` (props ~94 and ~229, the `JournalComplete` render ~875)
- Modify: `src/app/(app)/journal/new/[templateId]/page.tsx`
- Docs: `docs/features/journal.md` ("### Completion page"), `docs/operations/testing.md`

**Interfaces:**
- Consumes (Task 1): `tomorrowInTimezone`, `isPlanDateStarted`; existing `normalizeRitualSettings` from `@/lib/rituals`.
- Produces: `JournalComplete` and `EntryForm` prop `nextAction?: { href: string; label: string } | null`.

The action renders only in `mode === 'new'` (spec, Entry points). `'first'` is the onboarding's first entry, which has its own single "See your dashboard" way on.

- [ ] **Step 1: Write the failing tests**

Append to the main describe in `src/components/journal/journal-complete.test.tsx`:

```tsx
  it('leads with the next action after a new entry, keeping the other ways on', () => {
    renderPage({ nextAction: { href: '/plan?day=tomorrow', label: 'Plan tomorrow' } })
    const buttons = screen.getAllByRole('button').map((button) => button.textContent)
    expect(buttons.indexOf('Plan tomorrow')).toBeLessThan(buttons.indexOf('Back to Journal'))
    expect(screen.getByRole('button', { name: 'Dashboard' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Plan tomorrow' }))
    expect(nav.push).toHaveBeenLastCalledWith('/plan?day=tomorrow')
  })

  it('offers no next action after an edit or a first entry', () => {
    renderPage({ mode: 'edit', nextAction: { href: '/plan?day=tomorrow', label: 'Plan tomorrow' } })
    expect(screen.queryByRole('button', { name: 'Plan tomorrow' })).toBeNull()
    cleanup()
    renderPage({ mode: 'first', nextAction: { href: '/plan?day=tomorrow', label: 'Plan tomorrow' } })
    expect(screen.queryByRole('button', { name: 'Plan tomorrow' })).toBeNull()
  })
```

`renderPage` passes `mode` and the other props through. Check its signature at the top of the file and extend its defaults if it does not spread `props`.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/components/journal/journal-complete.test.tsx`
Expected: FAIL, there is no "Plan tomorrow" button.

- [ ] **Step 3: `JournalComplete`**

1. In `JournalCompleteProps`, after `returnTo?`, add:

```tsx
  /**
   * The step that naturally follows this journal, shown first after a new
   * entry (the Evening Review leads to planning tomorrow). It does not
   * change where closing the form goes; that stays `returnTo`.
   */
  nextAction?: { href: string; label: string } | null
```

2. Destructure `nextAction = null` in the component signature.
3. Replace the buttons `motion.div` (the one with `{...enter(1.4, reduceMotion, 0)}`) and its contents with:

```tsx
        <motion.div
          {...enter(1.4, reduceMotion, 0)}
          className="mt-8 flex w-full flex-col gap-3 sm:w-auto"
        >
          {mode === 'new' && nextAction && (
            <Button className="w-full" onClick={() => router.push(nextAction.href)}>
              {nextAction.label}
            </Button>
          )}
          <div className="flex w-full flex-col gap-3 sm:flex-row">
            {mode === 'first' ? (
              <Button className="w-full" onClick={() => router.push('/dashboard?welcome=1')}>
                See your dashboard
              </Button>
            ) : (
              <>
                <Button variant="outline" onClick={() => router.push('/journal')}>
                  Back to Journal
                </Button>
                {returnTo ? (
                  <Button
                    variant={mode === 'new' && nextAction ? 'outline' : 'default'}
                    onClick={() => router.push(returnTo.href)}
                  >
                    {returnTo.label}
                  </Button>
                ) : (
                  <Button
                    variant={mode === 'new' && nextAction ? 'outline' : 'default'}
                    onClick={() => router.push('/dashboard')}
                  >
                    Dashboard
                  </Button>
                )}
              </>
            )}
          </div>
        </motion.div>
```

Keep any button content that differs from this snippet in the current file, for example an icon. Only the structure and the `variant` change.

- [ ] **Step 4: `EntryForm` passes it through**

In `src/components/journal/entry-form.tsx`:
- add `nextAction?: { href: string; label: string } | null` to `EntryFormProps`, right after `returnTo?`, with the doc comment "Shown first on the completion page after a new entry; see JournalComplete.";
- destructure `nextAction = null` next to `returnTo = null`;
- pass `nextAction={nextAction}` to `<JournalComplete …>`.

- [ ] **Step 5: The new-entry page sets it for the Evening Review**

In `src/app/(app)/journal/new/[templateId]/page.tsx`:

1. Imports: `import { dateInTimezone, tomorrowInTimezone } from '@/lib/dates'` (extend the existing dates import), `import { normalizeRitualSettings } from '@/lib/rituals'`, `import { isPlanDateStarted } from '@/lib/day-plans'`.
2. After `const today = dateInTimezone(new Date(), timezone)`, add:

```tsx
  // After a new Evening Review, the completion page leads to planning
  // tomorrow, unless the Daily Plan ritual is switched off.
  const { data: ritualRows } = await supabase.from('ritual_settings').select('*')
  const rituals = normalizeRitualSettings(ritualRows)
  let nextAction: { href: string; label: string } | null = null
  if (rituals.evening_review.templateId === templateId && rituals.daily_plan.enabled) {
    const tomorrowPlanned = await isPlanDateStarted(
      supabase as unknown as SupabaseClient,
      user.id,
      tomorrowInTimezone(timezone)
    ).catch(() => false)
    nextAction = {
      href: '/plan?day=tomorrow',
      label: tomorrowPlanned ? "Open tomorrow's plan" : 'Plan tomorrow',
    }
  }
```

3. Pass `nextAction={nextAction}` to `<EntryForm …>`.

- [ ] **Step 6: Run the journal tests**

Run: `npx vitest run src/components/journal`
Expected: PASS.

- [ ] **Step 7: Document**

1. `docs/features/journal.md`, section "### Completion page": add at the end of that section:

```markdown
After a new Evening Review (the template set as `ritual_settings.evening_review`), and only while the Daily Plan ritual is on, the page leads with a primary button to `/plan?day=tomorrow`: "Plan tomorrow", or "Open tomorrow's plan" when tomorrow already has a plan (`isPlanDateStarted`; a failed read shows "Plan tomorrow"). `src/app/(app)/journal/new/[templateId]/page.tsx` passes it as `nextAction` through `EntryForm` to `JournalComplete`. It is not shown after an edit or on the first entry, and it does not change where closing goes. "Back to Journal" and "Dashboard" stay below it as outline buttons. See [Planning tomorrow](./planning-tasks-habits.md#planning-tomorrow-and-the-morning-check-in).
```

2. `docs/operations/testing.md`, the "Plan tomorrow:" bullet: append

```markdown
 The completion page's next action is in `src/components/journal/journal-complete.test.tsx` (shown first after a new entry with the other ways kept, not after an edit or a first entry).
```

- [ ] **Step 8: Verify and commit**

Run: `npx vitest run src/components/journal`, `npx tsc --noEmit`, `npx eslint src/components/journal/journal-complete.tsx src/components/journal/journal-complete.test.tsx src/components/journal/entry-form.tsx "src/app/(app)/journal/new/[templateId]/page.tsx"`

```bash
git add src/components/journal/journal-complete.tsx src/components/journal/journal-complete.test.tsx src/components/journal/entry-form.tsx "src/app/(app)/journal/new/[templateId]/page.tsx" docs/features/journal.md docs/operations/testing.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(journal): lead from the Evening Review to planning tomorrow

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: "Plan tomorrow" in Next up

**Files:**
- Modify: `src/lib/dashboard-plan.ts` (`NextUp` type ~82-110, `nextUpFor` ~141-227)
- Modify: `src/lib/dashboard-plan.test.ts`
- Modify: `src/components/dashboard/NextUpCard.tsx` (props ~38-64, ~124, the `nextUpFor` call ~152, the switch)
- Modify: `src/components/dashboard/NextUpCard.test.tsx`
- Modify: `src/app/(app)/dashboard/page.tsx` (~355-410 and the `NextUpCard` props ~545-562)
- Docs: `docs/features/core-app.md` (Next up table ~73-86), `docs/operations/testing.md`

**Interfaces:**
- Consumes (Task 1): `tomorrowInTimezone`, `isPlanDateStarted`.
- Produces:
  - `NextUp` kind `{ kind: 'plan-tomorrow' }`;
  - `nextUpFor({ …, planTomorrowDue?: boolean })`;
  - a `NextUpCard` prop `planTomorrow?: boolean`.

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/dashboard-plan.test.ts`:

```ts
describe('nextUpFor, plan tomorrow', () => {
  const base = { nowMinutes: at('21:00'), openTaskCount: 0, openHabits: 0 }

  it('comes after a due evening review and before the rest, without blocks', () => {
    expect(nextUpFor({ ...base, blocks: [], eveningReviewDue: true, planTomorrowDue: true }).kind).toBe('evening-review')
    expect(nextUpFor({ ...base, blocks: [], planTomorrowDue: true }).kind).toBe('plan-tomorrow')
    expect(nextUpFor({ ...base, blocks: [], openTaskCount: 3, dueTodayCount: 2, planTomorrowDue: true }).kind).toBe('plan-tomorrow')
  })

  it('waits for a running or upcoming block, then comes before what the day left open', () => {
    const evening = block('read', '21:30', '22:00')
    expect(nextUpFor({ ...base, blocks: [evening], planTomorrowDue: true }).kind).toBe('next')
    const open = block('write', '09:00', '10:00', { taskId: 't1', taskCompleted: false })
    expect(nextUpFor({ ...base, blocks: [open], openHabits: 2 }).kind).toBe('open-after-plan')
    expect(nextUpFor({ ...base, blocks: [open], openHabits: 2, planTomorrowDue: true }).kind).toBe('plan-tomorrow')
  })

  it('is not offered when not due', () => {
    expect(nextUpFor({ ...base, blocks: [] }).kind).not.toBe('plan-tomorrow')
  })
})
```

`block` and `at` are the file's helpers at its top.

Append to `src/components/dashboard/NextUpCard.test.tsx`. Look at how the file renders the card for the evening review (around line 191) and follow it:

```tsx
  it('offers planning tomorrow in the evening', () => {
    render(<NextUpCard {...base} blocks={[]} openTaskCount={0} nowMinutes={at('21:00')} planTomorrow />)
    expect(card().getAttribute('data-kind')).toBe('plan-tomorrow')
    expect(screen.getByRole('heading', { name: 'Plan tomorrow' })).toBeTruthy()
    expect(screen.getByText('Shape tomorrow while today is fresh.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Plan tomorrow' }).getAttribute('href')).toBe('/plan?day=tomorrow')
  })
```

`base`, `at` and `card()` are the file's own helpers at its top.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/lib/dashboard-plan.test.ts src/components/dashboard/NextUpCard.test.tsx`
Expected: FAIL. There is no `plan-tomorrow` kind and no `planTomorrow` prop.

- [ ] **Step 3: `nextUpFor`**

In `src/lib/dashboard-plan.ts`:

1. Add `| { kind: 'plan-tomorrow' }` to the `NextUp` union (after `| { kind: 'plan-day' }`).
2. In `nextUpFor`'s parameter list, add `planTomorrowDue = false,` after `briefingOpen = false,`, and in its type:

```ts
  /**
   * Whether to suggest planning tomorrow: it is evening, the evening review
   * is not due, the Daily Plan ritual is on and tomorrow has no plan yet.
   */
  planTomorrowDue?: boolean
```

3. In the no-blocks branch, after `if (eveningReviewDue) return …`, add:

```ts
    if (planTomorrowDue) return { kind: 'plan-tomorrow' }
```

4. In the blocks branch, after the `if (eveningReviewDue) { return … }` block, add:

```ts
  if (planTomorrowDue) return { kind: 'plan-tomorrow' }
```

5. Extend the function's doc comment: "In the evening, planning tomorrow comes right after a due evening review, before anything else the day left open."

- [ ] **Step 4: `NextUpCard`**

In `src/components/dashboard/NextUpCard.tsx`:
1. Add to `NextUpCardProps`, after `briefingOpen?`:

```tsx
  /** Suggest planning tomorrow (see nextUpFor's planTomorrowDue). */
  planTomorrow?: boolean
```

2. Destructure `planTomorrow = false` and pass `planTomorrowDue: planTomorrow` to `nextUpFor`.
3. In the `switch (next.kind)`, after the `'plan-day'` case, add:

```tsx
    case 'plan-tomorrow':
      card = (
        <RingLayout
          icon={CalendarClock}
          eyebrow="Next up"
          title="Plan tomorrow"
          detail="Shape tomorrow while today is fresh."
          primary={{ label: 'Plan tomorrow', icon: CalendarClock, href: '/plan?day=tomorrow' }}
        />
      )
      break
```

If TypeScript reports a non-exhaustive switch or `never` check elsewhere in this file, add the `'plan-tomorrow'` case there too.

- [ ] **Step 5: Dashboard computes it**

In `src/app/(app)/dashboard/page.tsx`:
1. Extend the dates import with `tomorrowInTimezone` (add the import if dates is not imported), and add `import { isPlanDateStarted } from '@/lib/day-plans'`.
2. After `const planCommitted = …`, add:

```tsx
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
      supabase as unknown as SupabaseClient,
      user.id,
      tomorrowInTimezone(profile.timezone ?? 'UTC')
    ).catch(() => true))
```

`SupabaseClient` may not be imported in this file. If it is not, add `import type { SupabaseClient } from '@supabase/supabase-js'`, or drop the cast if `supabase` already has that type.

3. Pass `planTomorrow={planTomorrow}` to `<NextUpCard …>`. The `eveningReview` prop can now use `eveningReviewDue && eveningReviewTemplateId ? { href: … } : null`. Leave its behaviour identical.

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/lib/dashboard-plan.test.ts src/components/dashboard`
Expected: PASS.

- [ ] **Step 7: Document**

1. `docs/features/core-app.md`, Next up table: add a row directly after the "Evening review due …" row:

```markdown
| Evening (from the evening review's start time, also when that ritual is off), evening review not due, Daily Plan on, tomorrow not planned (`isPlanDateStarted`), no block running or ahead | Ring first, calendar icon | "Next up", "Plan tomorrow", "Shape tomorrow while today is fresh." | "Plan tomorrow" (`/plan?day=tomorrow`) |
```

If the paragraph around the table describes the order of states, add: "Planning tomorrow comes right after a due evening review and before every other state the day left open; a running or upcoming block still comes first."

2. `docs/operations/testing.md`, the "Plan tomorrow:" bullet: append

```markdown
 Next up's "Plan tomorrow" is in `src/lib/dashboard-plan.test.ts` (after a due evening review, before what the day left open, after a running or upcoming block, not when not due) and `src/components/dashboard/NextUpCard.test.tsx` (copy and link).
```

- [ ] **Step 8: Full verification and commit**

Run:
- `npx vitest run` (whole suite);
- `npx tsc --noEmit`;
- `npx eslint src/lib/dashboard-plan.ts src/lib/dashboard-plan.test.ts src/components/dashboard/NextUpCard.tsx src/components/dashboard/NextUpCard.test.tsx "src/app/(app)/dashboard/page.tsx"`;
- `git diff master -- docs/README.md`.

Expected: everything passes, and the README diff is empty.

```bash
git add src/lib/dashboard-plan.ts src/lib/dashboard-plan.test.ts src/components/dashboard/NextUpCard.tsx src/components/dashboard/NextUpCard.test.tsx "src/app/(app)/dashboard/page.tsx" docs/features/core-app.md docs/operations/testing.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(dashboard): suggest planning tomorrow in the evening

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
