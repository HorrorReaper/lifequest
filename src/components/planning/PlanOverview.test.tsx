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
