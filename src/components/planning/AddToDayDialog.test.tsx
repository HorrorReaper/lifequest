import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddToDayDialog, type AddRequest } from "@/components/planning/AddToDayDialog";
import type { FixedSpan } from "@/lib/today-plan";

const standup: FixedSpan = { id: "e1", title: "Standup", startMinutes: 630, endMinutes: 660 };

function renderAdd(request: AddRequest, fixedEvents: FixedSpan[] = [standup], day?: "today" | "tomorrow") {
  const onSubmit = vi.fn();
  render(
    <AddToDayDialog
      open
      onOpenChange={vi.fn()}
      request={request}
      blocks={[]}
      dayStart="08:00"
      dayEnd="18:00"
      today="2026-12-12"
      day={day}
      tasks={[]}
      habits={[]}
      journals={[]}
      anchorOptions={[]}
      plannedAnchors={[]}
      creatingTask={false}
      createTaskError={null}
      onCreateTask={vi.fn(async () => null)}
      onSubmit={onSubmit}
      allowFlexible={false}
      fixedEvents={fixedEvents}
    />
  );
  return onSubmit;
}

const confirm = () => screen.getByRole("button", { name: "Add to your day" }) as HTMLButtonElement;
const starts = () => screen.getByLabelText("Starts") as HTMLInputElement;

afterEach(cleanup);

describe("AddToDayDialog wording", () => {
  it("names the day being planned", () => {
    renderAdd({ kind: "general" }, [], "tomorrow");
    expect(screen.getByText(/Only a time block in tomorrow's plan\./)).toBeTruthy();
    cleanup();
    renderAdd({ kind: "general" }, []);
    expect(screen.getByText(/Only a time block in today's plan\./)).toBeTruthy();
  });
});

describe("AddToDayDialog with calendar events", () => {
  it("refuses a time on an event and offers the next free start", () => {
    // A general block is an hour: 10:00–11:00 runs into the event at 10:30.
    renderAdd({ kind: "general", startMinutes: 600 });
    expect(screen.getByText(/Overlaps calendar event “Standup” \(10:30–11:00\)\./)).toBeTruthy();
    expect(confirm().disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Start at 11:00 instead" }));
    expect(starts().value).toBe("11:00");
    expect(screen.queryByText(/Overlaps calendar event/)).toBeNull();
    expect(confirm().disabled).toBe(false);
  });

  it("announces the event conflict as an error on the start field", () => {
    renderAdd({ kind: "general", startMinutes: 600 });
    expect(starts().getAttribute("aria-invalid")).toBe("true");
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(/Overlaps calendar event “Standup” \(10:30–11:00\)\./);
    expect(starts().getAttribute("aria-describedby")).toBe(alert.id);
    // The way out stays inside the announced message.
    expect(alert.contains(screen.getByRole("button", { name: "Start at 11:00 instead" }))).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Start at 11:00 instead" }));
    expect(starts().getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("suggests a start clear of events", () => {
    renderAdd({ kind: "general" }, [{ id: "e0", title: "Early", startMinutes: 480, endMinutes: 540 }]);
    expect(starts().value).toBe("09:00");
  });
});
