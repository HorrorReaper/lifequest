import { minutesFromTime, splitPlanByTime } from '@/lib/dashboard-plan'
import type { DayPlanBlock } from '@/lib/types'
import { clampFocusMinutes } from './time'

export interface JarvisPlanBlock {
  id: string
  /** "HH:mm" in the profile timezone. */
  startTime: string
  /** "HH:mm"; "24:00" when the block runs past midnight. */
  endTime: string
  title: string
  /** The linked task when the block was planned from one. */
  taskId: string | null
  /** Filled by the Tag loader only; undefined when unknown. */
  taskCompleted?: boolean
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/** LifeQuest day-plan blocks → JARVIS blocks; broken entries are dropped. */
export function toPlanBlocks(raw: unknown): JarvisPlanBlock[] {
  if (!Array.isArray(raw)) return []
  const blocks: JarvisPlanBlock[] = []
  for (const value of raw) {
    if (!value || typeof value !== 'object') continue
    const block = value as Partial<DayPlanBlock>
    const start = block.start_time
    const end = block.end_time
    if (typeof start !== 'string' || typeof end !== 'string' || !TIME.test(start) || !TIME.test(end)) continue
    if (end === start) continue
    blocks.push({
      id: String(block.id ?? `${start}-${block.title ?? ''}`),
      startTime: start,
      endTime: end < start ? '24:00' : end,
      title: String(block.title ?? '').trim() || 'Ohne Titel',
      taskId: block.source_type === 'task' && typeof block.source_id === 'string' ? block.source_id : null,
    })
  }
  return blocks
}

export interface PlanNow {
  ordered: JarvisPlanBlock[]
  past: JarvisPlanBlock[]
  current: JarvisPlanBlock | null
  next: JarvisPlanBlock | null
  minutesLeft: number | null
  /** 0–1 through the current block; null without one. */
  progress: number | null
  /** True once every block of a non-empty plan has ended. */
  finished: boolean
}

/** Same classification as the LifeQuest dashboard, plus the next block. */
export function planNow(blocks: JarvisPlanBlock[], nowMinutes: number): PlanNow {
  const { ordered, past, current, upcoming } = splitPlanByTime(blocks, nowMinutes)
  const next = upcoming[0] ?? null
  let minutesLeft: number | null = null
  let progress: number | null = null
  if (current) {
    const start = minutesFromTime(current.startTime)
    const end = minutesFromTime(current.endTime)
    minutesLeft = end - nowMinutes
    progress = (nowMinutes - start) / (end - start)
  }
  return {
    ordered,
    past,
    current,
    next,
    minutesLeft,
    progress,
    finished: ordered.length > 0 && !current && upcoming.length === 0,
  }
}

/** Minutes since local midnight in `timezone`. */
export function minutesNowInTimezone(nowMs: number, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(nowMs))
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0)
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0)
  return hour * 60 + minute
}

/** Focus length for a block: the time left once it has started, its full length before. Clamped to 1–240. */
export function focusMinutesFor(block: JarvisPlanBlock, nowMinutes: number): number {
  const start = minutesFromTime(block.startTime)
  const end = minutesFromTime(block.endTime)
  return clampFocusMinutes(start <= nowMinutes ? end - nowMinutes : end - start)
}

/** Link to the focus screen, pre-filled with the block's duration and linked task. */
export function focusHref(block: JarvisPlanBlock, nowMinutes: number): string {
  const task = block.taskId ? `&aufgabe=${encodeURIComponent(block.taskId)}` : ''
  return `/jarvis/focus?dauer=${focusMinutesFor(block, nowMinutes)}${task}`
}

export function formatMinutesLeft(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes))
  if (safe < 60) return `noch ${safe} Min`
  const hours = Math.floor(safe / 60)
  const rest = safe % 60
  return rest === 0 ? `noch ${hours} Std` : `noch ${hours} Std ${rest} Min`
}
