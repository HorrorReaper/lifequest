import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TodayPriorities } from "@/components/planning/TodayPriorities";

afterEach(cleanup);

const brief = { id: "task-1", title: "Write launch brief", dueDate: null, priority: "high" as const, isOverdue: false, estimateMinutes: 60 };
const invoice = { id: "task-2", title: "Fix the invoice bug", dueDate: null, priority: "medium" as const, isOverdue: false, estimateMinutes: 30 };
const outcome = (role: "must_win" | "progress", title: string, task_id: string | null) => ({ id: `o-${role}`, role, title, task_id, duration_minutes: 60 });

function renderPriorities(props: Partial<React.ComponentProps<typeof TodayPriorities>> = {}) {
  const onSelectTask = vi.fn();
  const onUseText = vi.fn();
  render(
    <TodayPriorities
      outcomes={[]}
      tasks={[brief, invoice]}
      today="2026-07-25"
      mainMissing={false}
      creatingRole={null}
      createError={null}
      onSelectTask={onSelectTask}
      onCreateTask={vi.fn(async () => true)}
      onUseText={onUseText}
      onDurationChange={vi.fn()}
      onRemove={vi.fn()}
      carryOverTasks={[brief, invoice]}
      carryOverLabel="Still open from today"
      {...props}
    />
  );
  return { onSelectTask, onUseText };
}

const row = () => screen.getByRole("region", { name: "Still open from today" });

describe("TodayPriorities picker wording", () => {
  it("names the day being planned", () => {
    renderPriorities({ day: "tomorrow", outcomes: [outcome("must_win", "Ship", null), outcome("progress", "Call", null)] });
    fireEvent.click(screen.getByRole("button", { name: /Change your main focus/ }));
    expect(screen.getByText("If you finish one thing tomorrow, make it this.")).toBeTruthy();
    expect(screen.getByText("Planned for tomorrow")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Search your tasks" }), { target: { value: "Something new" } });
    expect(screen.getByText(/Just for tomorrow, not added to your tasks/)).toBeTruthy();
    cleanup();
    renderPriorities({ day: "tomorrow", outcomes: [outcome("must_win", "Ship", null), outcome("progress", "Call", null)] });
    fireEvent.click(screen.getByRole("button", { name: /Change your second task/ }));
    expect(screen.getByRole("button", { name: "Remove from tomorrow" })).toBeTruthy();
    cleanup();
    renderPriorities({ outcomes: [outcome("must_win", "Ship", null)] });
    fireEvent.click(screen.getByRole("button", { name: /Change your main focus/ }));
    expect(screen.getByText("Planned for today")).toBeTruthy();
  });
});

describe("TodayPriorities carry-over", () => {
  it("offers the open tasks under their label and fills the main focus first", () => {
    const { onSelectTask } = renderPriorities();
    expect(within(row()).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Write launch brief",
      "Fix the invoice bug",
    ]);
    fireEvent.click(within(row()).getByRole("button", { name: "Fix the invoice bug" }));
    expect(onSelectTask).toHaveBeenCalledWith("must_win", invoice);
  });

  it("fills the second task once the main focus is set, and leaves out chosen tasks", () => {
    const { onSelectTask } = renderPriorities({ outcomes: [outcome("must_win", "Write launch brief", "task-1")] });
    expect(within(row()).getAllByRole("button").map((button) => button.textContent)).toEqual(["Fix the invoice bug"]);
    fireEvent.click(within(row()).getByRole("button", { name: "Fix the invoice bug" }));
    expect(onSelectTask).toHaveBeenCalledWith("progress", invoice);
  });

  it("hides the row when both slots are filled or nothing is left", () => {
    renderPriorities({ outcomes: [outcome("must_win", "Ship", null), outcome("progress", "Call", null)] });
    expect(screen.queryByRole("region", { name: "Still open from today" })).toBeNull();
    cleanup();
    renderPriorities({ carryOverTasks: [] });
    expect(screen.queryByRole("region", { name: "Still open from today" })).toBeNull();
  });

  it("says where a pre-filled main focus came from", () => {
    renderPriorities({ outcomes: [outcome("must_win", "Ship the release", null)], focusHint: true });
    expect(screen.getByText("From your Evening Review")).toBeTruthy();
    cleanup();
    renderPriorities({ outcomes: [outcome("must_win", "Ship the release", null)] });
    expect(screen.queryByText("From your Evening Review")).toBeNull();
  });

  it("names where a pre-filled main focus came from in the button's label", () => {
    renderPriorities({ outcomes: [outcome("must_win", "Ship the release", null)], focusHint: true });
    expect(screen.getByRole("button", { name: /Change your main focus: Ship the release\..*From your Evening Review/ })).toBeTruthy();
    cleanup();
    renderPriorities({ outcomes: [outcome("must_win", "Ship the release", null)] });
    expect(screen.getByRole("button", { name: /Change your main focus: Ship the release/ }).getAttribute("aria-label")).not.toContain("Evening Review");
  });

  it("moves keyboard focus to the filled row when a suggestion chip is tapped", async () => {
    function Harness() {
      const [outcomes, setOutcomes] = useState<ReturnType<typeof outcome>[]>([]);
      return (
        <TodayPriorities
          outcomes={outcomes}
          tasks={[brief, invoice]}
          today="2026-07-25"
          mainMissing={false}
          creatingRole={null}
          createError={null}
          onSelectTask={(role, task) =>
            setOutcomes((current) => [...current, { ...outcome(role as "must_win" | "progress", task.title, task.id) }])
          }
          onCreateTask={vi.fn(async () => true)}
          onUseText={vi.fn()}
          onDurationChange={vi.fn()}
          onRemove={vi.fn()}
          carryOverTasks={[brief, invoice]}
          carryOverLabel="Still open from today"
        />
      );
    }
    render(<Harness />);
    const chip = within(row()).getByRole("button", { name: "Fix the invoice bug" });
    chip.focus();
    fireEvent.click(chip);
    const main = screen.getByRole("button", { name: /Change your main focus: Fix the invoice bug/ });
    await waitFor(() => expect(document.activeElement).toBe(main));

    fireEvent.click(within(row()).getByRole("button", { name: "Write launch brief" }));
    const second = screen.getByRole("button", { name: /Change your second task: Write launch brief/ });
    await waitFor(() => expect(document.activeElement).toBe(second));
  });
});

describe("TodayPriorities weekly outcomes", () => {
  const week = () => screen.getByRole("region", { name: "This week" });
  const chips = () => within(week()).getAllByRole("button").map((button) => button.textContent);
  const weekly = ["Launch the beta", "Three workouts", "Call the accountant"];

  it("offers the outcomes below the open tasks and fills the main focus as text", () => {
    const { onSelectTask, onUseText } = renderPriorities({ weeklyOutcomes: weekly });
    expect(chips()).toEqual(weekly);
    expect(row().compareDocumentPosition(week()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(week()).getByRole("button", { name: "Launch the beta" }));
    expect(onUseText).toHaveBeenCalledWith("must_win", "Launch the beta");
    expect(onSelectTask).not.toHaveBeenCalled();
  });

  it("fills the second task next, and leaves out outcomes already chosen for any slot", () => {
    const { onUseText } = renderPriorities({
      weeklyOutcomes: weekly,
      outcomes: [outcome("must_win", "Launch the beta", null), { ...outcome("progress", "Three workouts", null), role: "health" }],
    });
    expect(chips()).toEqual(["Call the accountant"]);
    fireEvent.click(within(week()).getByRole("button", { name: "Call the accountant" }));
    expect(onUseText).toHaveBeenCalledWith("progress", "Call the accountant");
  });

  it("hides the row when both slots are filled, nothing is left, or the week has no outcomes", () => {
    const hidden = () => expect(screen.queryByRole("region", { name: "This week" })).toBeNull();
    renderPriorities({ weeklyOutcomes: weekly, outcomes: [outcome("must_win", "Ship", null), outcome("progress", "Call", null)] });
    hidden();
    cleanup();
    renderPriorities({ weeklyOutcomes: ["Ship"], outcomes: [outcome("must_win", "Ship", null)] });
    hidden();
    cleanup();
    renderPriorities();
    hidden();
  });

  it("moves keyboard focus to the filled row and announces the choice", async () => {
    renderPriorities({ weeklyOutcomes: weekly });
    fireEvent.click(within(week()).getByRole("button", { name: "Launch the beta" }));
    expect(screen.getByText("Launch the beta is your main focus.")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: /Choose your main task/ })));
  });
});
