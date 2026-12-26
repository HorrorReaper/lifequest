import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanTimeline } from "@/components/planning/PlanTimeline";

function renderTimeline(clock?: { date: string; timezone: string }) {
  render(
    <PlanTimeline
      blocks={[]}
      dayStart="00:00"
      dayEnd="23:59"
      invalidBlockIds={[]}
      overlappingBlockIds={[]}
      selectedId={null}
      onSelect={vi.fn()}
      onChange={vi.fn()}
      onCreateBlock={vi.fn()}
      clock={clock}
    />
  );
}

const line = () => document.querySelector<HTMLElement>("[data-slot='now-line']");

beforeEach(() => {
  // 14:05:30 in Berlin, which is 13:05 in UTC.
  vi.useFakeTimers({ now: new Date("2026-12-26T13:05:30Z") });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("PlanTimeline current time", () => {
  it("marks the time in the user's timezone on today's plan", () => {
    renderTimeline({ date: "2026-12-26", timezone: "Europe/Berlin" });

    expect(screen.getByText("14:05")).toBeTruthy();
    // 845 minutes at 1.2px each.
    expect(line()?.style.top).toBe("1014px");
  });

  it("moves on with the minute", () => {
    renderTimeline({ date: "2026-12-26", timezone: "Europe/Berlin" });

    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    expect(screen.getByText("14:06")).toBeTruthy();
    expect(screen.queryByText("14:05")).toBeNull();
  });

  it("is left out of another day's plan", () => {
    renderTimeline({ date: "2026-12-27", timezone: "Europe/Berlin" });

    expect(line()).toBeNull();
  });

  it("goes away once the plan's day is over", () => {
    vi.setSystemTime(new Date("2026-12-26T22:59:30Z"));
    renderTimeline({ date: "2026-12-26", timezone: "Europe/Berlin" });
    expect(line()?.textContent).toContain("23:59");

    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    expect(line()).toBeNull();
  });

  it("is left out without a clock", () => {
    renderTimeline();

    expect(line()).toBeNull();
  });
});
