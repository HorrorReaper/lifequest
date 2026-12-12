import type { ComponentProps } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlanTimeline } from "@/components/planning/PlanTimeline";
import type { DayPlanBlock } from "@/lib/types";

const write: DayPlanBlock = {
  id: "a",
  title: "Write",
  start_time: "08:00",
  end_time: "09:00",
  category: "deep_work",
};
const standup = { id: "e1", title: "Standup", calendarTitle: "Work", startMinutes: 600, endMinutes: 630 };

function renderTimeline(props: Partial<ComponentProps<typeof PlanTimeline>> = {}) {
  const onChange = vi.fn();
  const onSelect = vi.fn();
  render(
    <PlanTimeline
      blocks={[write]}
      dayStart="08:00"
      dayEnd="18:00"
      invalidBlockIds={[]}
      overlappingBlockIds={[]}
      selectedId={null}
      onSelect={onSelect}
      onChange={onChange}
      onCreateBlock={vi.fn()}
      fixedEvents={[standup]}
      {...props}
    />
  );
  return { onChange, onSelect };
}

const lastDay = (onChange: ReturnType<typeof vi.fn>) => onChange.mock.calls.at(-1)?.[0] as DayPlanBlock[];

afterEach(cleanup);

describe("PlanTimeline calendar events", () => {
  it("draws an event as a fixed list item that cannot be focused, dragged or opened", () => {
    const { onChange, onSelect } = renderTimeline();
    const event = screen.getByRole("listitem", {
      name: "Calendar event: Standup, 10:00–10:30. Can't be changed here.",
    });
    expect(event.getAttribute("tabindex")).toBeNull();
    expect(event.querySelector("[data-slot='resize-handle']")).toBeNull();
    expect(screen.queryByRole("button", { name: /Standup/ })).toBeNull();
    fireEvent.pointerDown(event, { button: 0, pointerId: 1, clientY: 0 });
    fireEvent.click(event);
    expect(onChange).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("shows all-day events as chips", () => {
    renderTimeline({ allDayEvents: [{ id: "h", title: "Holiday" }] });
    expect(screen.getByText("All day: Holiday")).toBeTruthy();
  });

  it("leaves events out of free time", () => {
    renderTimeline();
    expect(screen.getByRole("button", { name: "Add something between 09:00 and 10:00" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add something between 10:30 and 18:00" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add something between 09:00 and 18:00" })).toBeNull();
  });

  it("stops a dragged block at an event", () => {
    const { onChange } = renderTimeline();
    const block = screen.getByRole("button", { name: "Write, 08:00 to 09:00" });
    // jsdom does not implement pointer capture.
    block.setPointerCapture = () => {};
    fireEvent.pointerDown(block, { button: 0, pointerId: 1, clientY: 100 });
    // 120px is 100 minutes (09:40), but the event at 10:00 holds the block at 09:00–10:00.
    fireEvent.pointerMove(block, { pointerId: 1, clientY: 220 });
    expect(lastDay(onChange)[0]).toMatchObject({ start_time: "09:00", end_time: "10:00" });
    fireEvent.pointerUp(block, { pointerId: 1, clientY: 220 });
  });

  it("stops a block moved or lengthened with the keyboard at an event", () => {
    const { onChange } = renderTimeline({ blocks: [{ ...write, start_time: "09:00", end_time: "10:00" }] });
    const block = screen.getByRole("button", { name: "Write, 09:00 to 10:00" });
    fireEvent.keyDown(block, { key: "ArrowDown" });
    expect(lastDay(onChange)[0]).toMatchObject({ start_time: "09:00", end_time: "10:00" });
    fireEvent.keyDown(block, { key: "ArrowDown", shiftKey: true });
    expect(lastDay(onChange)[0]).toMatchObject({ start_time: "09:00", end_time: "10:00" });
    fireEvent.keyDown(block, { key: "ArrowUp" });
    expect(lastDay(onChange)[0]).toMatchObject({ start_time: "08:55", end_time: "09:55" });
  });

  it("draws no events and no chips without the props", () => {
    renderTimeline({ fixedEvents: undefined });
    expect(screen.queryByRole("list", { name: "Calendar events" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add something between 09:00 and 18:00" })).toBeTruthy();
  });
});
