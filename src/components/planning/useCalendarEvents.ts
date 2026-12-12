"use client";

import { useEffect, useState } from "react";
import type { AllDayEvent, BusyEvent } from "@/lib/integrations/google-calendar/types";

export type CalendarEventsStatus = "off" | "loading" | "ready" | "failed" | "expired";

export interface CalendarEventsState {
  status: CalendarEventsStatus;
  events: BusyEvent[];
  allDay: AllDayEvent[];
}

const EVENTS_URL = "/api/integrations/google-calendar/events";
const OFF: CalendarEventsState = { status: "off", events: [], allDay: [] };

function isBusyEvent(item: unknown): item is BusyEvent {
  const event = item as Partial<BusyEvent> | null;
  return (
    typeof event?.id === "string" &&
    typeof event.title === "string" &&
    typeof event.startMinutes === "number" &&
    typeof event.endMinutes === "number" &&
    event.endMinutes > event.startMinutes
  );
}

function isAllDayEvent(item: unknown): item is AllDayEvent {
  const event = item as Partial<AllDayEvent> | null;
  return typeof event?.id === "string" && typeof event.title === "string";
}

const LOADING: CalendarEventsState = { status: "loading", events: [], allDay: [] };

/**
 * The plan day's Google Calendar events, for an admin whose connection is
 * `connected` (`enabled`). Asked once when the planner opens and never
 * polled. Any failure leaves the planner working without them.
 *
 * The stored answer remembers the date it belongs to. Until the answer for
 * the current date has arrived the hook reports `loading` with no events, so
 * a previous day's events are never drawn or checked against.
 */
export function useCalendarEvents(date: string, enabled: boolean): CalendarEventsState {
  const [stored, setStored] = useState<{ date: string; state: CalendarEventsState } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const settle = (state: CalendarEventsState) => {
      if (!controller.signal.aborted) setStored({ date, state });
    };

    fetch(`${EVENTS_URL}?date=${encodeURIComponent(date)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 204) return settle(OFF);
        if (response.status === 409) return settle({ status: "expired", events: [], allDay: [] });
        if (!response.ok) return settle({ status: "failed", events: [], allDay: [] });
        const body = (await response.json()) as { events?: unknown; allDay?: unknown } | null;
        settle({
          status: "ready",
          events: Array.isArray(body?.events) ? body.events.filter(isBusyEvent) : [],
          allDay: Array.isArray(body?.allDay) ? body.allDay.filter(isAllDayEvent) : [],
        });
      })
      .catch(() => settle({ status: "failed", events: [], allDay: [] }));

    return () => controller.abort();
  }, [date, enabled]);

  if (!enabled) return OFF;
  return stored?.date === date ? stored.state : LOADING;
}
