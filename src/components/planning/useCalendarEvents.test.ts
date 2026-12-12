import { renderHook, waitFor } from "@testing-library/react";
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
});
