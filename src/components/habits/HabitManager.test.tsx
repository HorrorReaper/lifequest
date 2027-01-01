import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HabitManager } from "@/components/habits/HabitManager";
import { installLocalStorageStub } from "../../../test/local-storage-stub";
import type { Habit, HabitLog } from "@/lib/types";

const playTickSound = vi.fn();
const playFinishSound = vi.fn();
vi.mock("@/lib/check-sound", () => ({
  playTickSound: () => playTickSound(),
  playFinishSound: () => playFinishSound(),
}));

const fetchHabits = vi.fn();
const setHabitLogCompletion = vi.fn();
const updateHabit = vi.fn();

vi.mock("@/lib/habits", async () => {
  const actual = await vi.importActual<typeof import("@/lib/habits")>("@/lib/habits");
  return {
    ...actual,
    fetchHabits: (...args: unknown[]) => fetchHabits(...args),
    updateHabit: (...args: unknown[]) => updateHabit(...args),
    setHabitLogCompletion: (...args: unknown[]) => setHabitLogCompletion(...args),
  };
});

let habitLogRows: HabitLog[] = [];

function habitLogsQuery() {
  const query = {
    select: () => query,
    eq: () => query,
    lte: () => query,
    order: () => Promise.resolve({ data: habitLogRows, error: null }),
  };
  return query;
}

const rpc = vi.fn();

function defaultRpcImplementation(name: string) {
  if (name === "check_in_habit_reward") {
    return Promise.resolve({
      data: [{ total_xp: 10, coins: 3, awarded: true }],
      error: null,
    });
  }
  if (name === "undo_habit_check_in_reward") {
    return Promise.resolve({
      data: [{ total_xp: 0, coins: 0, reversed: true }],
      error: null,
    });
  }
  throw new Error(`Unexpected rpc in test: ${name}`);
}

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: (table: string) => {
      if (table !== "habit_logs") {
        throw new Error(`Unexpected table in test: ${table}`);
      }
      return habitLogsQuery();
    },
    rpc: (...args: Parameters<typeof defaultRpcImplementation>) => rpc(...args),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

function habit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "habit-1",
    user_id: "user-1",
    name: "Meditation",
    emoji: "🧘",
    color: "blue",
    skill_category: null,
    is_archived: false,
    sort_order: 0,
    created_at: "2026-07-01T00:00:00.000Z",
    ...overrides,
  };
}

const TODAY = "2026-08-09";

beforeEach(() => {
  habitLogRows = [];
  fetchHabits.mockReset();
  setHabitLogCompletion.mockReset();
  rpc.mockReset();
  rpc.mockImplementation(defaultRpcImplementation);
  installLocalStorageStub();
  updateHabit.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("HabitManager", () => {
  it("shows exactly one check action per habit, for today", async () => {
    const habitA = habit({ id: "habit-a", name: "Meditation" });
    fetchHabits.mockResolvedValue([habitA]);

    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);
    await waitFor(() => expect(screen.getByText("Meditation")).toBeTruthy());

    expect(
      screen.getByRole("checkbox", { name: "Check in Meditation today" })
    ).toBeTruthy();
    expect(
      screen.queryByRole("checkbox", {
        name: /Meditation on /,
      })
    ).toBeNull();
  });

  it("checking a habit calls the save function for today, independently per habit", async () => {
    const habitA = habit({ id: "habit-a", name: "Meditation" });
    const habitB = habit({ id: "habit-b", name: "Journaling" });
    fetchHabits.mockResolvedValue([habitA, habitB]);
    setHabitLogCompletion.mockResolvedValue({
      id: "log-1",
      user_id: "user-1",
      habit_id: "habit-a",
      entry_id: null,
      log_date: TODAY,
      completed: true,
      created_at: "2026-08-09T12:00:00.000Z",
    });

    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);
    await waitFor(() => expect(screen.getByText("Meditation")).toBeTruthy());

    fireEvent.click(
      screen.getByRole("checkbox", { name: "Check in Meditation today" })
    );

    await waitFor(() =>
      expect(setHabitLogCompletion).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ habitId: "habit-a", date: TODAY, completed: true })
      )
    );

    // Journaling's own checkbox is untouched and independently actionable.
    expect(
      screen.getByRole("checkbox", { name: "Check in Journaling today" })
    ).toBeTruthy();
  });

  it("the icon chip always shows the habit's own emoji, never a checkmark override", async () => {
    const habitA = habit({ id: "habit-a", name: "Meditation", emoji: "🧘" });
    fetchHabits.mockResolvedValue([habitA]);
    habitLogRows = [
      {
        id: "log-1",
        user_id: "user-1",
        habit_id: "habit-a",
        entry_id: null,
        log_date: TODAY,
        completed: true,
        created_at: "2026-08-09T12:00:00.000Z",
      },
    ];

    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);
    await waitFor(() => expect(screen.getByText("Meditation")).toBeTruthy());

    expect(screen.getByText("🧘")).toBeTruthy();
  });

  it("un-toggles a completed habit back to incomplete", async () => {
    const habitA = habit({ id: "habit-a", name: "Meditation" });
    fetchHabits.mockResolvedValue([habitA]);
    habitLogRows = [
      {
        id: "log-1",
        user_id: "user-1",
        habit_id: "habit-a",
        entry_id: null,
        log_date: TODAY,
        completed: true,
        created_at: "2026-08-09T12:00:00.000Z",
      },
    ];
    setHabitLogCompletion.mockResolvedValue({
      id: "log-1",
      user_id: "user-1",
      habit_id: "habit-a",
      entry_id: null,
      log_date: TODAY,
      completed: false,
      created_at: "2026-08-09T12:00:00.000Z",
    });

    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);
    await waitFor(() => expect(screen.getByText("Meditation")).toBeTruthy());

    const checkbox = screen.getByRole("checkbox", {
      name: "Undo check-in for Meditation today",
    });
    expect(checkbox.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(checkbox);

    await waitFor(() =>
      expect(setHabitLogCompletion).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ habitId: "habit-a", date: TODAY, completed: false })
      )
    );
    await waitFor(() =>
      expect(
        screen
          .getByRole("checkbox", { name: "Check in Meditation today" })
          .getAttribute("aria-checked")
      ).toBe("false")
    );
  });

  it("keeps the saved checkbox state and shows no error banner when the reward RPC fails after the log save succeeds", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const habitA = habit({ id: "habit-a", name: "Meditation" });
    fetchHabits.mockResolvedValue([habitA]);
    habitLogRows = [
      {
        id: "log-1",
        user_id: "user-1",
        habit_id: "habit-a",
        entry_id: null,
        log_date: TODAY,
        completed: true,
        created_at: "2026-08-09T12:00:00.000Z",
      },
    ];
    setHabitLogCompletion.mockResolvedValue({
      id: "log-1",
      user_id: "user-1",
      habit_id: "habit-a",
      entry_id: null,
      log_date: TODAY,
      completed: false,
      created_at: "2026-08-09T12:00:00.000Z",
    });
    rpc.mockImplementation((name: string) => {
      if (name === "undo_habit_check_in_reward") {
        return Promise.reject(new Error("network blip"));
      }
      return defaultRpcImplementation(name);
    });

    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);
    await waitFor(() => expect(screen.getByText("Meditation")).toBeTruthy());

    const checkbox = screen.getByRole("checkbox", {
      name: "Undo check-in for Meditation today",
    });
    expect(checkbox.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(checkbox);

    await waitFor(() =>
      expect(setHabitLogCompletion).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ habitId: "habit-a", date: TODAY, completed: false })
      )
    );

    // The log write succeeded, so the checkbox reflects the saved (unchecked) state...
    await waitFor(() =>
      expect(
        screen
          .getByRole("checkbox", { name: "Check in Meditation today" })
          .getAttribute("aria-checked")
      ).toBe("false")
    );

    // No "Could not update" error banner, since the log save itself succeeded.
    expect(screen.queryByRole("alert")).toBeNull();

    await waitFor(() => expect(consoleErrorSpy).toHaveBeenCalled());
    consoleErrorSpy.mockRestore();
  });

  it("disables the checkbox while a save is pending", async () => {
    const habitA = habit({ id: "habit-a", name: "Meditation" });
    fetchHabits.mockResolvedValue([habitA]);
    let resolveSave: (log: HabitLog) => void = () => {};
    setHabitLogCompletion.mockImplementation(
      () => new Promise<HabitLog>((resolve) => { resolveSave = resolve; })
    );

    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);
    await waitFor(() => expect(screen.getByText("Meditation")).toBeTruthy());

    const checkbox = screen.getByRole("checkbox", {
      name: "Check in Meditation today",
    });
    fireEvent.click(checkbox);

    await waitFor(() => expect(setHabitLogCompletion).toHaveBeenCalledTimes(1));
    expect(checkbox.hasAttribute("disabled")).toBe(true);

    resolveSave({
      id: "log-1",
      user_id: "user-1",
      habit_id: "habit-a",
      entry_id: null,
      log_date: TODAY,
      completed: true,
      created_at: "2026-08-09T12:00:00.000Z",
    });
    await waitFor(() => expect(checkbox.hasAttribute("disabled")).toBe(false));
  });

  it("shows the full habit name as a tooltip when it is truncated in the list", async () => {
    const habitA = habit({
      id: "habit-a",
      name: "Enjoy five minutes of quiet before the day starts",
    });
    fetchHabits.mockResolvedValue([habitA]);

    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);

    await waitFor(() =>
      expect(
        screen.getByTitle("Enjoy five minutes of quiet before the day starts")
      ).toBeTruthy()
    );
  });
});

describe("HabitManager when the day's habits are all done", () => {
  function todayLog(habitId: string, completed = true): HabitLog {
    return {
      id: `log-${habitId}`,
      user_id: "user-1",
      habit_id: habitId,
      entry_id: null,
      log_date: TODAY,
      completed,
      created_at: "2026-08-09T12:00:00.000Z",
    };
  }

  it("swaps the count for \"All done today\" and announces it when the last habit is ticked off", async () => {
    fetchHabits.mockResolvedValue([
      habit({ id: "habit-a", name: "Meditation" }),
      habit({ id: "habit-b", name: "Journaling" }),
    ]);
    habitLogRows = [todayLog("habit-a")];
    setHabitLogCompletion.mockResolvedValue(todayLog("habit-b"));

    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);
    await waitFor(() => expect(screen.getByText("1 of 2 done today")).toBeTruthy());
    expect(screen.queryByText("All done today")).toBeNull();

    fireEvent.click(screen.getByRole("checkbox", { name: "Check in Journaling today" }));

    expect(screen.getByText("All done today")).toBeTruthy();
    expect(screen.queryByText("2 of 2 done today")).toBeNull();
    expect(screen.getByText("All habits done today")).toBeTruthy();
    await waitFor(() => expect(setHabitLogCompletion).toHaveBeenCalled());
  });

  it("shows a finished day without celebrating it again on load", async () => {
    fetchHabits.mockResolvedValue([habit({ id: "habit-a", name: "Meditation" })]);
    habitLogRows = [todayLog("habit-a")];

    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);
    await waitFor(() => expect(screen.getByText("All done today")).toBeTruthy());

    expect(screen.queryByText("All habits done today")).toBeNull();
  });

  it("gives the celebration back when the check-in fails to save", async () => {
    fetchHabits.mockResolvedValue([habit({ id: "habit-a", name: "Meditation" })]);
    setHabitLogCompletion.mockRejectedValueOnce(new Error("offline"));
    setHabitLogCompletion.mockResolvedValue(todayLog("habit-a"));

    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);
    await waitFor(() => expect(screen.getByText("Meditation")).toBeTruthy());

    fireEvent.click(screen.getByRole("checkbox", { name: "Check in Meditation today" }));
    await waitFor(() => expect(screen.getByText("Sunday, August 9")).toBeTruthy());
    expect(screen.queryByText("All habits done today")).toBeNull();

    fireEvent.click(screen.getByRole("checkbox", { name: "Check in Meditation today" }));
    expect(screen.getByText("All habits done today")).toBeTruthy();
    await waitFor(() => expect(setHabitLogCompletion).toHaveBeenCalledTimes(2));
  });
});

describe("HabitManager card actions", () => {
  it("opens the habit's editor when the card is tapped, with stats and archive inside", async () => {
    fetchHabits.mockResolvedValue([habit()]);
    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);
    await waitFor(() => expect(screen.getByText("Meditation")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Edit Meditation" }));

    expect(await screen.findByRole("heading", { name: "Edit habit" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /details & stats/i }).getAttribute("href")).toBe(
      "/habits/habit-1"
    );
    expect(screen.getByRole("button", { name: /archive habit/i })).toBeTruthy();
  });

  it("asks for confirmation before archiving from the editor", async () => {
    fetchHabits.mockResolvedValue([habit()]);
    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);
    await waitFor(() => expect(screen.getByText("Meditation")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Edit Meditation" }));
    fireEvent.click(await screen.findByRole("button", { name: /archive habit/i }));

    expect(await screen.findByRole("heading", { name: "Archive Meditation?" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Edit habit" })).toBeNull());
  });

  it("checks a habit off without opening it", async () => {
    setHabitLogCompletion.mockResolvedValue({ id: "log-1" });
    fetchHabits.mockResolvedValue([habit()]);
    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);
    await waitFor(() => expect(screen.getByText("Meditation")).toBeTruthy());

    fireEvent.click(screen.getByRole("checkbox", { name: "Check in Meditation today" }));

    expect(screen.queryByRole("heading", { name: "Edit habit" })).toBeNull();
  });

  it("keeps the grips for \"Change order\", where the keyboard can sort", async () => {
    fetchHabits.mockResolvedValue([habit(), habit({ id: "habit-2", name: "Reading", sort_order: 1 })]);
    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);
    await waitFor(() => expect(screen.getByText("Reading")).toBeTruthy());
    expect(screen.queryByRole("button", { name: /^Drag / })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "More options" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Change order" }));

    expect(await screen.findByRole("button", { name: "Drag Meditation to reorder" })).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  });

  it("keeps archived habits behind the menu and restores them", async () => {
    fetchHabits.mockResolvedValue([habit(), habit({ id: "habit-2", name: "Reading", is_archived: true })]);
    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);
    await waitFor(() => expect(screen.getByText("Meditation")).toBeTruthy());
    expect(screen.queryByText("Reading")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "More options" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Archived habits" }));
    expect(await screen.findByRole("heading", { name: "Archived" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Restore Reading" }));
    await waitFor(() =>
      expect(updateHabit).toHaveBeenCalledWith(expect.anything(), "habit-2", { is_archived: false })
    );
    fireEvent.click(screen.getByRole("button", { name: "Habits" }));
    expect(screen.getByText("Reading")).toBeTruthy();
  });
});

describe("HabitManager rows", () => {
  function log(habitId: string, date: string): HabitLog {
    return {
      id: `log-${habitId}-${date}`,
      user_id: "user-1",
      habit_id: habitId,
      entry_id: null,
      log_date: date,
      completed: true,
      created_at: `${date}T12:00:00.000Z`,
    };
  }
  const two = [habit({ id: "habit-a", name: "Meditation" }), habit({ id: "habit-b", name: "Journaling" })];

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setHabitLogCompletion.mockImplementation(
      async (_client: unknown, input: { habitId: string; date: string; completed: boolean }) => ({
        ...log(input.habitId, input.date),
        completed: input.completed,
      })
    );
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function renderLoaded() {
    render(<HabitManager userId="user-1" timezone="UTC" today={TODAY} />);
    await waitFor(() => expect(screen.getByText("Meditation")).toBeTruthy());
  }
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const check = (name: string) => fireEvent.click(screen.getByRole("checkbox", { name: `Check in ${name} today` }));

  it("shows the last days and the streak, and nothing after a longer pause", async () => {
    fetchHabits.mockResolvedValue(two);
    habitLogRows = [log("habit-a", "2026-08-06"), log("habit-a", "2026-08-07"), log("habit-a", "2026-08-08"), log("habit-b", "2026-07-20")];
    await renderLoaded();

    expect(screen.getByRole("img", { name: "Done on 3 of the last 7 days" })).toBeTruthy();
    expect(screen.getByText("3 days")).toBeTruthy();
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(screen.queryByText(/day streak|Daily/)).toBeNull();
  });

  it("plays its tick first and then moves to \"Done today\"", async () => {
    fetchHabits.mockResolvedValue(two);
    await renderLoaded();

    check("Meditation");
    expect(playTickSound).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("check-burst")).toBeTruthy();
    expect(screen.getByText("1 of 2 done today")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Done today" })).toBeNull();

    await pass(1000);
    const done = screen.getByRole("region", { name: "Done today" });
    expect(within(done).getByText("Meditation")).toBeTruthy();
    expect(screen.queryByTestId("summit-card")).toBeNull();
  });

  it("sends the hiker up after the last one, once a day", async () => {
    fetchHabits.mockResolvedValue(two);
    habitLogRows = [log("habit-a", TODAY)];
    await renderLoaded();

    check("Journaling");
    expect(screen.queryByTestId("summit-card")).toBeNull();
    await pass(1000);
    expect(screen.getByText("All 2 are checked off. See you tomorrow.")).toBeTruthy();
    await pass(1700);
    expect(playFinishSound).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("checkbox", { name: "Undo check-in for Journaling today" }));
    await pass(50);
    expect(screen.queryByTestId("summit-card")).toBeNull();
    check("Journaling");
    await pass(3000);
    expect(screen.getByTestId("summit-card")).toBeTruthy();
    expect(playFinishSound).toHaveBeenCalledTimes(1);
  });

  it("fills in a past day without moving the row or finishing today", async () => {
    fetchHabits.mockResolvedValue(two);
    habitLogRows = [log("habit-a", TODAY)];
    await renderLoaded();

    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    expect(screen.getByRole("heading", { name: "Aug 8: 0 of 2 done" })).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Check in Journaling on August 8" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Check in Meditation on August 8" }));
    expect(playTickSound).toHaveBeenCalledTimes(2);

    await pass(3000);
    expect(screen.getByRole("heading", { name: "Aug 8: 2 of 2 done" })).toBeTruthy();
    expect(screen.queryByTestId("summit-card")).toBeNull();
    expect(playFinishSound).not.toHaveBeenCalled();
  });
});
