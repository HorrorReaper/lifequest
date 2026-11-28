import type { FocusSessionRow } from '@/lib/supabase/database.types'

export const FOCUS_MIN = 1
export const FOCUS_MAX = 240
export const FOCUS_DEFAULT = 90
export const FOCUS_PRESETS = [25, 50, 90, 120] as const

/** The RPCs accept 1–240 minutes; anything else is pulled into range. */
export function clampFocusMinutes(value: number): number {
  if (!Number.isFinite(value)) return FOCUS_DEFAULT
  return Math.min(FOCUS_MAX, Math.max(FOCUS_MIN, Math.round(value)))
}

/**
 * Seconds left in a focus block. `offsetMs` is server time minus client
 * time, so a Pi whose clock drifts still counts down to the server's end.
 */
export function remainingSeconds(
  session: Pick<FocusSessionRow, 'started_at' | 'planned_minutes'>,
  clientNowMs: number,
  offsetMs = 0,
): number {
  const endMs = Date.parse(session.started_at) + session.planned_minutes * 60_000
  return Math.max(0, Math.ceil((endMs - (clientNowMs + offsetMs)) / 1000))
}

export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const h = Math.floor(safe / 3600)
  const m = Math.floor((safe % 3600) / 60)
  const s = safe % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export function msUntilNextMinute(nowMs: number): number {
  return 60_000 - (nowMs % 60_000)
}

export function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 11) return 'Guten Morgen'
  if (hour >= 11 && hour < 18) return 'Guten Tag'
  if (hour >= 18 && hour < 23) return 'Guten Abend'
  return 'Gute Nacht'
}

/**
 * Duration and linked task pre-filled from a focus link (`?dauer=70&aufgabe=…`,
 * built by the Tag plan). Only a single numeric `dauer` counts, clamped to
 * 1–240; `aufgabe` only when it is one of the open tasks.
 */
export function focusPrefill(
  params: { dauer?: string | string[]; aufgabe?: string | string[] },
  openTaskIds: readonly string[],
): { minutes: number; taskIds: string[] } {
  const dauer = typeof params.dauer === 'string' && /^\d+$/.test(params.dauer) ? Number(params.dauer) : null
  const aufgabe = typeof params.aufgabe === 'string' && openTaskIds.includes(params.aufgabe) ? params.aufgabe : null
  return {
    minutes: dauer === null ? FOCUS_DEFAULT : clampFocusMinutes(dauer),
    taskIds: aufgabe ? [aufgabe] : [],
  }
}
