import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlockEditorDialog } from "@/components/planning/BlockEditorDialog";
import type { DayPlanBlock } from "@/lib/types";

const write: DayPlanBlock = { id: "a", title: "Write", start_time: "08:00", end_time: "09:00", category: "deep_work" };
const review: DayPlanBlock = { id: "b", title: "Review", start_time: "09:00", end_time: "09:30", category: "deep_work" };
const standup = { id: "e1", title: "Standup", startMinutes: 600, endMinutes: 630 };
const MESSAGE = "Overlaps calendar event “Standup” (10:00–10:30).";

function renderEditor() {
  const onApply = vi.fn();
  render(
    <BlockEditorDialog
      block={write}
      blocks={[write, review]}
      dayStart="00:00"
      dayEnd="23:59"
      onOpenChange={vi.fn()}
      onApply={onApply}
      onRemove={vi.fn()}
      fixedEvents={[standup]}
    />
  );
  return onApply;
}

const apply = () => screen.getByRole("button", { name: "Apply" }) as HTMLButtonElement;

afterEach(cleanup);

describe("BlockEditorDialog with calendar events", () => {
  it("refuses an end time on an event and names it at Ends", () => {
    renderEditor();
    fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "10:15" } });
    expect(screen.getByRole("alert").textContent).toBe(MESSAGE);
    expect(screen.getByLabelText("Ends").getAttribute("aria-invalid")).toBe("true");
    expect(apply().disabled).toBe(true);
  });

  it("refuses a start on an event and names it at Starts", () => {
    renderEditor();
    // Moving the start keeps the length: 10:15–11:15.
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "10:15" } });
    expect(screen.getByRole("alert").textContent).toBe(MESSAGE);
    expect(screen.getByLabelText("Starts").getAttribute("aria-invalid")).toBe("true");
    expect(apply().disabled).toBe(true);
  });

  it("shows later blocks pushed past an event in the preview", () => {
    renderEditor();
    fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "09:45" } });
    // Review would be 09:45–10:15, on the event; it moves to 10:30.
    expect(screen.getByText(/Review → 10:30/)).toBeTruthy();
    expect(apply().disabled).toBe(false);
  });

  it("applies a time past the event", () => {
    const onApply = renderEditor();
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "10:30" } });
    expect(apply().disabled).toBe(false);
    fireEvent.click(apply());
    const applied = onApply.mock.calls[0][0] as DayPlanBlock[];
    expect(applied.find((item) => item.id === "a")).toMatchObject({ start_time: "10:30", end_time: "11:30" });
    expect(applied.find((item) => item.id === "b")).toMatchObject({ start_time: "11:30", end_time: "12:00" });
  });

  describe("a block already on an event", () => {
    const onEvent: DayPlanBlock = { id: "c", title: "Plan", start_time: "10:00", end_time: "11:00", category: "deep_work" };

    function renderOnEvent() {
      const onApply = vi.fn();
      render(
        <BlockEditorDialog
          block={onEvent}
          blocks={[onEvent]}
          dayStart="00:00"
          dayEnd="23:59"
          onOpenChange={vi.fn()}
          onApply={onApply}
          onRemove={vi.fn()}
          fixedEvents={[standup]}
        />
      );
      return onApply;
    }

    it("applies a title change with the times untouched", () => {
      const onApply = renderOnEvent();
      expect(screen.queryByRole("alert")).toBeNull();
      fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Plan the week" } });
      expect(apply().disabled).toBe(false);
      fireEvent.click(apply());
      expect((onApply.mock.calls[0][0] as DayPlanBlock[])[0]).toMatchObject({
        title: "Plan the week",
        start_time: "10:00",
        end_time: "11:00",
      });
    });

    it("checks a time change that still overlaps the event", () => {
      renderOnEvent();
      fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "11:05" } });
      expect(screen.getByRole("alert").textContent).toBe(MESSAGE);
      expect(apply().disabled).toBe(true);
    });
  });
});
