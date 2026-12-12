import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCalendarEvents } from "@/components/planning/useCalendarEvents";

const day = {
  events: [{ id: "e1", title: "Standup", calendarTitle: "Work", startMinutes: 600, endMinutes: 630 }],
  allDay: [{ id: "h", title: "Holiday" }],
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function stubFetch(answer: Response | Error) {
  const fetch = vi.fn(async () => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useCalendarEvents", () => {
  it("does not ask while switched off", () => {
    const fetch = stubFetch(json(day));
    const { result } = renderHook(() => useCalendarEvents("2026-12-12", false));
    expect(result.current).toEqual({ status: "off", events: [], allDay: [] });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("loads the day's events once", async () => {
    const fetch = stubFetch(json(day));
    const { result } = renderHook(() => useCalendarEvents("2026-12-12", true));
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toEqual({ status: "ready", ...day });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      "/api/integrations/google-calendar/events?date=2026-12-12",
      expect.objectContaining({ cache: "no-store" })
    );
  });

  it("drops malformed events", async () => {
    stubFetch(
      json({
        events: [{ id: "x" }, ...day.events, { id: "y", title: "Backwards", startMinutes: 700, endMinutes: 650 }],
        allDay: "nope",
      })
    );
    const { result } = renderHook(() => useCalendarEvents("2026-12-12", true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toEqual({ status: "ready", events: day.events, allDay: [] });
  });

  it.each([
    { name: "204", answer: () => new Response(null, { status: 204 }), status: "off" },
    { name: "409", answer: () => json({ error: "Google Calendar access expired. Reconnect to continue." }, 409), status: "expired" },
    { name: "502", answer: () => json({ error: "Google Calendar: Backend error" }, 502), status: "failed" },
    { name: "a network error", answer: () => new TypeError("Failed to fetch"), status: "failed" },
    { name: "an unreadable body", answer: () => new Response("<html>", { status: 200 }), status: "failed" },
  ])("ends $status after $name, without events", async ({ answer, status }) => {
    stubFetch(answer());
    const { result } = renderHook(() => useCalendarEvents("2026-12-12", true));
    await waitFor(() => expect(result.current.status).toBe(status));
    expect(result.current.events).toEqual([]);
    expect(result.current.allDay).toEqual([]);
  });

  it("goes back to loading on a new date and never shows the old date's answer", async () => {
    const pending: Array<(response: Response) => void> = [];
    const signals: Array<AbortSignal | undefined> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((resolve) => {
            signals.push(init?.signal ?? undefined);
            pending.push(resolve);
          })
      )
    );
    const { result, rerender } = renderHook(({ date }) => useCalendarEvents(date, true), {
      initialProps: { date: "2026-12-12" },
    });
    rerender({ date: "2026-12-13" });
    expect(result.current).toEqual({ status: "loading", events: [], allDay: [] });
    expect(signals[0]?.aborted).toBe(true);

    // The first date's answer arrives late: it must not show.
    await act(async () => pending[0](json(day)));
    expect(result.current).toEqual({ status: "loading", events: [], allDay: [] });

    const other = {
      events: [{ id: "e2", title: "Lunch", calendarTitle: "Work", startMinutes: 720, endMinutes: 780 }],
      allDay: [],
    };
    await act(async () => pending[1](json(other)));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toEqual({ status: "ready", ...other });
  });

  it("drops a ready day's events as soon as the date changes", async () => {
    const pending: Array<(response: Response) => void> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => pending.push(resolve)))
    );
    const { result, rerender } = renderHook(({ date }) => useCalendarEvents(date, true), {
      initialProps: { date: "2026-12-12" },
    });
    await act(async () => pending[0](json(day)));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    rerender({ date: "2026-12-13" });
    expect(result.current).toEqual({ status: "loading", events: [], allDay: [] });
  });

  it("reports loading, not off, when switched on later", async () => {
    stubFetch(json(day));
    const { result, rerender } = renderHook(({ enabled }) => useCalendarEvents("2026-12-12", enabled), {
      initialProps: { enabled: false },
    });
    expect(result.current.status).toBe("off");
    rerender({ enabled: true });
    expect(result.current).toEqual({ status: "loading", events: [], allDay: [] });
    await waitFor(() => expect(result.current.status).toBe("ready"));
  });

  it("aborts the request on unmount", () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => {
        signal = init?.signal ?? undefined;
        return new Promise<Response>(() => {});
      })
    );
    const { unmount } = renderHook(() => useCalendarEvents("2026-12-12", true));
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
  });
});
