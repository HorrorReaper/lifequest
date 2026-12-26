"use client";

import { dateInTimezone } from "@/lib/dates";
import { minutesNowInTimezone } from "@/lib/jarvis/plan";
import { minutesToTime } from "@/lib/today-plan";
import { useMinuteClock } from "@/lib/use-minute-clock";

export interface PlanClock {
  /** The day the plan is for, "YYYY-MM-DD". */
  date: string;
  /** The user's IANA timezone. */
  timezone: string;
}

/**
 * The line at the current time on a day's timeline.
 *
 * Drawn only while the plan's day is today. It owns the minute tick, so the
 * timeline around it does not re-render with it.
 */
export function NowLine({
  date,
  timezone,
  offsetOf,
}: PlanClock & { offsetOf: (minutes: number) => number }) {
  const now = useMinuteClock(null);
  if (now === null || dateInTimezone(new Date(now), timezone) !== date) return null;

  const minutes = minutesNowInTimezone(now, timezone);
  return (
    <div
      data-slot="now-line"
      className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-destructive"
      style={{ top: offsetOf(minutes) }}
    >
      <span aria-hidden="true" className="absolute -top-[5px] -left-1 size-2 rounded-full bg-destructive" />
      {/* Sits in the hour gutter, over the hour label it may run into. */}
      <span className="absolute top-0 right-full mr-1.5 -mt-px -translate-y-1/2 rounded-full bg-destructive px-1.5 text-xs font-semibold tabular-nums text-destructive-foreground">
        <span className="sr-only">Current time </span>
        {minutesToTime(minutes)}
      </span>
    </div>
  );
}
