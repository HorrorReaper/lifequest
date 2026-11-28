/** Night mode window in minutes since local midnight: 20:00 to 06:00. */
export const NIGHT_START_MINUTES = 20 * 60
export const NIGHT_END_MINUTES = 6 * 60
/** How long a tap wakes the kiosk before night mode returns. */
export const NIGHT_WAKE_MS = 2 * 60_000
/** The dimmed clock moves this often, so nothing burns into the panel. */
export const NIGHT_SHIFT_MINUTES = 5

const OFFSETS = [
  { x: 0, y: 0 },
  { x: -60, y: -40 },
  { x: 70, y: 30 },
  { x: -40, y: 50 },
  { x: 50, y: -50 },
  { x: -70, y: 10 },
] as const

/** True inside [start, end); a start after the end wraps across midnight. */
export function isNight(minutes: number, start = NIGHT_START_MINUTES, end = NIGHT_END_MINUTES): boolean {
  return start > end ? minutes >= start || minutes < end : minutes >= start && minutes < end
}

/** Pixel offset of the night clock; constant within each 5-minute slot. */
export function nightClockOffset(minutes: number): { x: number; y: number } {
  const slot = Math.floor(minutes / NIGHT_SHIFT_MINUTES)
  return OFFSETS[slot % OFFSETS.length]
}
