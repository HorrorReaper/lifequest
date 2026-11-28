import { addDays, dateInTimezone } from '@/lib/dates'

/** Local wall-clock time minus UTC at `utcMs`, in milliseconds. */
function timezoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs))
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0)
  const wallAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  return wallAsUtc - Math.floor(utcMs / 1000) * 1000
}

/** The UTC instant at which `dateKey` (YYYY-MM-DD) starts in `timezone`. */
export function localMidnightUtc(dateKey: string, timezone: string): number {
  const [year, month, day] = dateKey.split('-').map(Number)
  const guess = Date.UTC(year, month - 1, day)
  // Two passes: the offset at the guess can differ from the offset at the
  // real midnight on a daylight-saving switch day.
  const first = guess - timezoneOffsetMs(guess, timezone)
  return guess - timezoneOffsetMs(first, timezone)
}

/** ISO bounds of a local day, for `gte(start)` / `lt(end)` queries. */
export function dayBoundsUtc(dateKey: string, timezone: string): { start: string; end: string } {
  return {
    start: new Date(localMidnightUtc(dateKey, timezone)).toISOString(),
    end: new Date(localMidnightUtc(addDays(dateKey, 1), timezone)).toISOString(),
  }
}

export function msUntilNextLocalMidnight(nowMs: number, timezone: string): number {
  const today = dateInTimezone(new Date(nowMs), timezone)
  return localMidnightUtc(addDays(today, 1), timezone) - nowMs
}
