# JARVIS – Personal Command Center (v1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A dark, touch-first kiosk dashboard at `/jarvis` inside LifeQuest (1024×600). It shows the clock, a background of the day, LifeQuest tasks with daily progress and check-off, and a LifeQuest focus timer.

**Architecture:**
- A top-level segment `src/app/jarvis/` outside `(app)` with its own layout (no `AppShell`).
- Server components load one per-request snapshot through a cached helper. Client components handle the clock, check-off, the focus countdown and auto-refresh.
- All data goes through the signed-in user's Supabase session, the existing task helpers and the existing focus RPCs. No schema changes.

**Tech Stack:** Next.js 16.2 (App Router, `src/proxy.ts`), React 19, TypeScript, Tailwind CSS v4, the shadcn/base-ui primitives in `src/components/ui/`, Supabase (`@supabase/ssr`), sonner, lucide-react, Vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-11-27-jarvis-command-center-design.md`

## Global Constraints

- **Viewport and touch:**
  - Design canvas exactly 1024×600 landscape. Larger viewports centre the canvas.
  - Touch targets ≥ 56 px, primary actions ≥ 72 px. Navigation entries ≥ 96×96 px. Task rows 72 px. Body text ≥ 18 px.
- **Copy:** UI copy is German.
- **Motion and rendering:**
  - Only `transform`/`opacity` animations.
  - No `backdrop-filter`, no WebGL, no framer-motion, no continuous animation on JARVIS routes.
- **Browser floor:** the code must run on Chromium 116 (no CSS/JS features newer than Chrome 116).
- **Theming:**
  - All JARVIS colours as CSS custom properties on the element with `data-jarvis-theme="cyan"`.
  - Background `#05080d`, panel `rgba(8,14,22,0.72)`, accent `#4fd8eb`, text `#e6f1f5`, muted `#8aa0ad`, overdue a muted amber.
- **Fonts:** Inter (global) plus Space Grotesk via `next/font/google`, loaded only in the JARVIS layout.
- **Focus:**
  - durations clamped to 1–240 minutes, default 90, presets 25 / 50 / 90 / 120, ±5-minute steps
  - no pause
- **Tasks:**
  - check-off uses `completeTaskWithReward` (5 XP once per task); undo for 5 seconds via `toggleTask(false)`
  - no create/edit
- **Data access:** no service-role key, no RLS bypass, no database schema changes.
- **Backgrounds:** 8 curated, freely licensed photos in `public/jarvis/backgrounds/`, one per calendar day, with credits in `THIRD_PARTY_NOTICES.md`.
- **Docs:** every change is documented in `docs/` in the same commit (see `AGENTS.md`, `docs/reference/maintenance.md`).
- **Next.js:** read the relevant guide in `node_modules/next/dist/docs/` before writing Next-specific code. `error.tsx` receives `unstable_retry` in this version.

---

## File structure

| File | Responsibility |
|---|---|
| `src/lib/jarvis/time.ts` | Pure focus/clock helpers: clamping, remaining time with clock offset, countdown format, minute alignment, greeting |
| `src/lib/jarvis/day.ts` | Timezone day helpers: UTC bounds of a local day, ms until local midnight |
| `src/lib/jarvis/progress.ts` | Daily progress ratio |
| `src/lib/jarvis/backgrounds.ts` | Background list and the image of the day |
| `src/lib/jarvis/data.ts` | `loadJarvisSnapshot`: every query the JARVIS screens need |
| `src/lib/jarvis/server.ts` | Request-cached `getJarvisContext()` (user + snapshot), `server-only` |
| `src/lib/auth-redirect.ts` | + `loginNextFor(pathname)` |
| `src/lib/supabase/middleware.ts` | Adds `?next=` to the login redirect for `/jarvis` |
| `src/proxy.ts` | Matcher gets `/jarvis/:path*` |
| `src/app/login/page.tsx`, `src/components/auth/login-form.tsx` | Honour a safe `next` path after sign-in |
| `src/app/jarvis/jarvis.css` | Theme tokens and JARVIS-only base rules |
| `src/app/jarvis/layout.tsx` | Auth check, fonts, `JarvisShell` |
| `src/app/jarvis/error.tsx` | Styled error boundary with a 30 s auto-retry |
| `src/app/jarvis/page.tsx`, `focus/page.tsx`, `tasks/page.tsx`, `automations/page.tsx`, `assistant/page.tsx` | Screens |
| `src/components/jarvis/JarvisShell.tsx` | Canvas, background, nav rail, toaster, auto-refresh |
| `src/components/jarvis/NavRail.tsx` | Left navigation |
| `src/components/jarvis/Panel.tsx` | Panel surface with HUD corners |
| `src/components/jarvis/Clock.tsx` | Clock, date, greeting |
| `src/components/jarvis/DailyProgress.tsx` | Progress ring and labels |
| `src/components/jarvis/useTaskCheckOff.ts`, `TaskCheckRow.tsx` | Optimistic check-off with undo |
| `src/components/jarvis/TaskBoard.tsx` | Tasks screen tabs |
| `src/components/jarvis/useFocusSession.ts`, `FocusTimer.tsx`, `FocusTaskPicker.tsx`, `FocusTile.tsx` | Focus timer |
| `src/components/jarvis/AutoRefresh.tsx` | 5-minute/visibility/midnight refresh and offline badge |
| `src/components/jarvis/ComingSoon.tsx` | Placeholder panel |
| `docs/features/jarvis.md` + updates to `docs/routes.md`, `docs/backend/auth-security.md`, `docs/reference/repository-map.md`, `docs/operations/testing.md`, `THIRD_PARTY_NOTICES.md` | Documentation |

---

### Task 1: Pure time, day, progress and background helpers

**Files:**
- Create: `src/lib/jarvis/time.ts`, `src/lib/jarvis/day.ts`, `src/lib/jarvis/progress.ts`, `src/lib/jarvis/backgrounds.ts`
- Test: `src/lib/jarvis/time.test.ts`, `src/lib/jarvis/day.test.ts`, `src/lib/jarvis/progress.test.ts`, `src/lib/jarvis/backgrounds.test.ts`

**Interfaces:**
- Consumes:
  - `dateInTimezone(date: Date, timezone: string): string`, `addDays(dateKey: string, amount: number): string`, `dayNumber(dateKey: string): number` from `@/lib/dates`
  - `FocusSessionRow` from `@/lib/supabase/database.types`
- Produces:
  - `FOCUS_MIN = 1`, `FOCUS_MAX = 240`, `FOCUS_DEFAULT = 90`, `FOCUS_PRESETS: readonly [25, 50, 90, 120]`
  - `clampFocusMinutes(value: number): number`
  - `remainingSeconds(session: Pick<FocusSessionRow, 'started_at' | 'planned_minutes'>, clientNowMs: number, offsetMs?: number): number`
  - `formatCountdown(seconds: number): string`
  - `msUntilNextMinute(nowMs: number): number`
  - `greetingFor(hour: number): string`
  - `localMidnightUtc(dateKey: string, timezone: string): number`
  - `dayBoundsUtc(dateKey: string, timezone: string): { start: string; end: string }`
  - `msUntilNextLocalMidnight(nowMs: number, timezone: string): number`
  - `interface DailyProgress { done: number; total: number; ratio: number }`, `dailyProgress(completedToday: number, openDue: number): DailyProgress`
  - `interface JarvisBackground { src: string; alt: string; credit: string }`, `JARVIS_BACKGROUNDS: JarvisBackground[]`, `backgroundForDate(dateKey: string, list?: JarvisBackground[]): JarvisBackground | null`

- [ ] **Step 1: Write the failing tests**

`src/lib/jarvis/time.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import {
  FOCUS_DEFAULT,
  clampFocusMinutes,
  formatCountdown,
  greetingFor,
  msUntilNextMinute,
  remainingSeconds,
} from './time'

const session = { started_at: '2026-11-27T10:00:00.000Z', planned_minutes: 90 }
const at = (iso: string) => Date.parse(iso)

describe('clampFocusMinutes', () => {
  it('keeps values inside 1–240 and rounds', () => {
    expect(clampFocusMinutes(0)).toBe(1)
    expect(clampFocusMinutes(241)).toBe(240)
    expect(clampFocusMinutes(44.6)).toBe(45)
  })
  it('falls back to the default for non-numbers', () => {
    expect(clampFocusMinutes(Number.NaN)).toBe(FOCUS_DEFAULT)
  })
})

describe('remainingSeconds', () => {
  it('counts down from the planned end', () => {
    expect(remainingSeconds(session, at('2026-11-27T10:30:00.000Z'))).toBe(60 * 60)
  })
  it('applies the server clock offset', () => {
    // Client clock is 2 minutes behind the server.
    expect(remainingSeconds(session, at('2026-11-27T10:28:00.000Z'), 120_000)).toBe(60 * 60)
  })
  it('never goes below zero', () => {
    expect(remainingSeconds(session, at('2026-11-27T13:00:00.000Z'))).toBe(0)
  })
  it('rounds a partial second up so 0 only shows at the end', () => {
    expect(remainingSeconds(session, at('2026-11-27T11:29:59.500Z'))).toBe(1)
  })
})

describe('formatCountdown', () => {
  it('uses MM:SS below an hour and H:MM:SS from an hour', () => {
    expect(formatCountdown(65)).toBe('01:05')
    expect(formatCountdown(5400)).toBe('1:30:00')
    expect(formatCountdown(-3)).toBe('00:00')
  })
})

describe('msUntilNextMinute', () => {
  it('returns the time to the next full minute', () => {
    expect(msUntilNextMinute(at('2026-11-27T10:00:45.250Z'))).toBe(14_750)
    expect(msUntilNextMinute(at('2026-11-27T10:01:00.000Z'))).toBe(60_000)
  })
})

describe('greetingFor', () => {
  it('greets by local hour', () => {
    expect(greetingFor(6)).toBe('Guten Morgen')
    expect(greetingFor(13)).toBe('Guten Tag')
    expect(greetingFor(19)).toBe('Guten Abend')
    expect(greetingFor(2)).toBe('Gute Nacht')
  })
})
```

`src/lib/jarvis/day.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { dayBoundsUtc, localMidnightUtc, msUntilNextLocalMidnight } from './day'

describe('localMidnightUtc', () => {
  it('handles winter time in Berlin', () => {
    expect(new Date(localMidnightUtc('2026-11-27', 'Europe/Berlin')).toISOString()).toBe(
      '2026-11-26T23:00:00.000Z',
    )
  })
  it('handles summer time in Berlin', () => {
    expect(new Date(localMidnightUtc('2026-07-01', 'Europe/Berlin')).toISOString()).toBe(
      '2026-06-30T22:00:00.000Z',
    )
  })
  it('is midnight itself in UTC', () => {
    expect(new Date(localMidnightUtc('2026-11-27', 'UTC')).toISOString()).toBe(
      '2026-11-27T00:00:00.000Z',
    )
  })
})

describe('dayBoundsUtc', () => {
  it('spans one local day, including the DST switch day', () => {
    expect(dayBoundsUtc('2026-10-25', 'Europe/Berlin')).toEqual({
      start: '2026-10-24T22:00:00.000Z',
      end: '2026-10-25T23:00:00.000Z',
    })
  })
})

describe('msUntilNextLocalMidnight', () => {
  it('counts to the next local midnight', () => {
    const now = Date.parse('2026-11-27T22:30:00.000Z') // 23:30 in Berlin
    expect(msUntilNextLocalMidnight(now, 'Europe/Berlin')).toBe(30 * 60_000)
  })
})
```

`src/lib/jarvis/progress.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { dailyProgress } from './progress'

describe('dailyProgress', () => {
  it('divides completed by completed + still due', () => {
    expect(dailyProgress(3, 1)).toEqual({ done: 3, total: 4, ratio: 0.75 })
  })
  it('is 0 of 0 when nothing is due', () => {
    expect(dailyProgress(0, 0)).toEqual({ done: 0, total: 0, ratio: 0 })
  })
})
```

`src/lib/jarvis/backgrounds.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { JARVIS_BACKGROUNDS, backgroundForDate } from './backgrounds'

const list = [
  { src: '/a.jpg', alt: 'A', credit: 'a' },
  { src: '/b.jpg', alt: 'B', credit: 'b' },
  { src: '/c.jpg', alt: 'C', credit: 'c' },
]

describe('backgroundForDate', () => {
  it('is stable for a date and changes with the next day', () => {
    const today = backgroundForDate('2026-11-27', list)
    expect(backgroundForDate('2026-11-27', list)).toBe(today)
    expect(backgroundForDate('2026-11-28', list)).not.toBe(today)
  })
  it('cycles through every image', () => {
    const seen = new Set(['2026-11-27', '2026-11-28', '2026-11-29'].map((d) => backgroundForDate(d, list)?.src))
    expect(seen.size).toBe(3)
  })
  it('returns null for an empty list', () => {
    expect(backgroundForDate('2026-11-27', [])).toBeNull()
  })
  it('ships eight backgrounds', () => {
    expect(JARVIS_BACKGROUNDS).toHaveLength(8)
  })
})
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `npx vitest run src/lib/jarvis`
Expected: FAIL. The modules `./time`, `./day`, `./progress` and `./backgrounds` cannot be resolved.

- [ ] **Step 3: Implement**

`src/lib/jarvis/time.ts`:
```ts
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
```

`src/lib/jarvis/day.ts`:
```ts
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
```

`src/lib/jarvis/progress.ts`:
```ts
export interface DailyProgress {
  done: number
  total: number
  /** 0–1; 0 when nothing is due today. */
  ratio: number
}

/** Completed today divided by completed today plus what is still due. */
export function dailyProgress(completedToday: number, openDue: number): DailyProgress {
  const total = completedToday + openDue
  return { done: completedToday, total, ratio: total === 0 ? 0 : completedToday / total }
}
```

`src/lib/jarvis/backgrounds.ts`. The `alt` and `credit` values below are filled in with the real photo data in Task 9. Until then they describe the slot:
```ts
import { dayNumber } from '@/lib/dates'

export interface JarvisBackground {
  src: string
  /** German description for screen readers. */
  alt: string
  /** "Photographer / Source", also listed in THIRD_PARTY_NOTICES.md. */
  credit: string
}

export const JARVIS_BACKGROUNDS: JarvisBackground[] = [
  { src: '/jarvis/backgrounds/01.jpg', alt: 'Hintergrund 1', credit: 'siehe THIRD_PARTY_NOTICES.md' },
  { src: '/jarvis/backgrounds/02.jpg', alt: 'Hintergrund 2', credit: 'siehe THIRD_PARTY_NOTICES.md' },
  { src: '/jarvis/backgrounds/03.jpg', alt: 'Hintergrund 3', credit: 'siehe THIRD_PARTY_NOTICES.md' },
  { src: '/jarvis/backgrounds/04.jpg', alt: 'Hintergrund 4', credit: 'siehe THIRD_PARTY_NOTICES.md' },
  { src: '/jarvis/backgrounds/05.jpg', alt: 'Hintergrund 5', credit: 'siehe THIRD_PARTY_NOTICES.md' },
  { src: '/jarvis/backgrounds/06.jpg', alt: 'Hintergrund 6', credit: 'siehe THIRD_PARTY_NOTICES.md' },
  { src: '/jarvis/backgrounds/07.jpg', alt: 'Hintergrund 7', credit: 'siehe THIRD_PARTY_NOTICES.md' },
  { src: '/jarvis/backgrounds/08.jpg', alt: 'Hintergrund 8', credit: 'siehe THIRD_PARTY_NOTICES.md' },
]

/** The same image all day; the next image tomorrow. */
export function backgroundForDate(
  dateKey: string,
  list: JarvisBackground[] = JARVIS_BACKGROUNDS,
): JarvisBackground | null {
  if (list.length === 0) return null
  const index = ((dayNumber(dateKey) % list.length) + list.length) % list.length
  return list[index]
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npx vitest run src/lib/jarvis`
Expected: PASS (4 files).

- [ ] **Step 5: Commit**

```bash
git add src/lib/jarvis
git commit -m "feat(jarvis): add pure time, day, progress and background helpers"
```

---

### Task 2: JARVIS snapshot loader

**Files:**
- Create: `src/lib/jarvis/data.ts`, `src/lib/jarvis/server.ts`
- Test: `src/lib/jarvis/data.test.ts`

**Interfaces:**
- Consumes:
  - `dateInTimezone`, `hourInTimezone` from `@/lib/dates`
  - `dayBoundsUtc`, `dailyProgress`, `DailyProgress` (Task 1)
  - `TaskPriority` from `@/lib/tasks`
  - `FocusSessionRow`
  - `createClient` from `@/lib/supabase/server`
- Produces:
  - `interface JarvisTask { id: string; title: string; due_date: string | null; priority: TaskPriority }`
  - `interface JarvisSnapshot { userId: string; displayName: string | null; timezone: string; today: string; localHour: number; serverNow: number; dueTasks: JarvisTask[]; openTasks: JarvisTask[]; progress: DailyProgress; xpToday: number; activeFocus: FocusSessionRow | null }`
  - `loadJarvisSnapshot(supabase: SupabaseClient, userId: string, now?: Date): Promise<JarvisSnapshot>`
  - `getJarvisContext(): Promise<JarvisSnapshot>` (request-cached, redirects to `/login` without a user)

- [ ] **Step 1: Write the failing test**

`src/lib/jarvis/data.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadJarvisSnapshot } from './data'

type Result = { data?: unknown; count?: number | null; error?: unknown }

/** A chainable fake: every builder call returns itself; awaiting resolves the table's result. */
function fakeSupabase(results: Record<string, Result | Result[]>) {
  const calls: { table: string; ops: [string, unknown[]][] }[] = []
  const used: Record<string, number> = {}
  const client = {
    from(table: string) {
      const entry = { table, ops: [] as [string, unknown[]][] }
      calls.push(entry)
      const builder: Record<string, unknown> = {}
      for (const op of ['select', 'eq', 'is', 'neq', 'gte', 'lt', 'order', 'limit', 'maybeSingle']) {
        builder[op] = (...args: unknown[]) => {
          entry.ops.push([op, args])
          return builder
        }
      }
      builder.then = (resolve: (value: Result) => void) => {
        const configured = results[table]
        const index = used[table] ?? 0
        used[table] = index + 1
        const value = Array.isArray(configured) ? configured[index] : configured
        resolve({ data: null, count: null, error: null, ...value })
      }
      return builder
    },
  }
  return { client: client as unknown as SupabaseClient, calls }
}

const NOW = new Date('2026-11-27T09:15:00.000Z') // 10:15 in Berlin

describe('loadJarvisSnapshot', () => {
  it('combines profile, tasks, progress, XP and the active focus session', async () => {
    const { client, calls } = fakeSupabase({
      profiles: { data: { username: 'Patrick', timezone: 'Europe/Berlin' } },
      tasks: [
        {
          data: [
            { id: 't1', title: 'Überfällig', due_date: '2026-11-25', priority: 'high' },
            { id: 't2', title: 'Heute', due_date: '2026-11-27', priority: 'medium' },
            { id: 't3', title: 'Morgen', due_date: '2026-11-28', priority: 'low' },
            { id: 't4', title: 'Ohne Datum', due_date: null, priority: 'medium' },
          ],
        },
        { count: 2 },
      ],
      xp_events: { data: [{ xp_amount: 5 }, { xp_amount: 90 }] },
      focus_sessions: { data: null },
    })

    const snapshot = await loadJarvisSnapshot(client, 'user-1', NOW)

    expect(snapshot.displayName).toBe('Patrick')
    expect(snapshot.today).toBe('2026-11-27')
    expect(snapshot.localHour).toBe(10)
    expect(snapshot.serverNow).toBe(NOW.getTime())
    expect(snapshot.dueTasks.map((t) => t.id)).toEqual(['t1', 't2'])
    expect(snapshot.openTasks).toHaveLength(4)
    expect(snapshot.progress).toEqual({ done: 2, total: 4, ratio: 0.5 })
    expect(snapshot.xpToday).toBe(95)
    expect(snapshot.activeFocus).toBeNull()

    const completed = calls.filter((c) => c.table === 'tasks')[1]
    expect(completed.ops).toContainEqual(['gte', ['completed_at', '2026-11-26T23:00:00.000Z']])
    expect(completed.ops).toContainEqual(['lt', ['completed_at', '2026-11-27T23:00:00.000Z']])
    const focus = calls.find((c) => c.table === 'focus_sessions')!
    expect(focus.ops).toContainEqual(['eq', ['user_id', 'user-1']])
  })

  it('falls back to UTC without a profile timezone', async () => {
    const { client } = fakeSupabase({
      profiles: { data: null },
      tasks: [{ data: [] }, { count: 0 }],
      xp_events: { data: [] },
      focus_sessions: { data: null },
    })
    const snapshot = await loadJarvisSnapshot(client, 'user-1', NOW)
    expect(snapshot.timezone).toBe('UTC')
    expect(snapshot.displayName).toBeNull()
  })

  it('throws when a query fails', async () => {
    const { client } = fakeSupabase({
      profiles: { data: { username: null, timezone: 'UTC' } },
      tasks: [{ error: new Error('boom') }, { count: 0 }],
      xp_events: { data: [] },
      focus_sessions: { data: null },
    })
    await expect(loadJarvisSnapshot(client, 'user-1', NOW)).rejects.toThrow('boom')
  })
})
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest run src/lib/jarvis/data.test.ts`
Expected: FAIL. `./data` cannot be resolved.

- [ ] **Step 3: Implement**

`src/lib/jarvis/data.ts`:
```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import { dateInTimezone, hourInTimezone } from '@/lib/dates'
import type { TaskPriority } from '@/lib/tasks'
import type { FocusSessionRow } from '@/lib/supabase/database.types'
import { dayBoundsUtc } from './day'
import { dailyProgress, type DailyProgress } from './progress'

export interface JarvisTask {
  id: string
  title: string
  due_date: string | null
  priority: TaskPriority
}

export interface JarvisSnapshot {
  userId: string
  displayName: string | null
  timezone: string
  today: string
  localHour: number
  /** Server time when the snapshot was taken; clients derive their clock offset from it. */
  serverNow: number
  /** Open tasks due today or overdue, earliest first. */
  dueTasks: JarvisTask[]
  /** Every open top-level task, earliest due first, undated last. */
  openTasks: JarvisTask[]
  progress: DailyProgress
  xpToday: number
  activeFocus: FocusSessionRow | null
}

const OPEN_TASK_LIMIT = 50

function toTask(value: unknown): JarvisTask {
  const row = value as Partial<JarvisTask>
  return {
    id: String(row.id ?? ''),
    title: String(row.title ?? ''),
    due_date: typeof row.due_date === 'string' ? row.due_date : null,
    priority: row.priority === 'high' || row.priority === 'low' ? row.priority : 'medium',
  }
}

export async function loadJarvisSnapshot(
  supabase: SupabaseClient,
  userId: string,
  now: Date = new Date(),
): Promise<JarvisSnapshot> {
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('username, timezone')
    .eq('id', userId)
    .maybeSingle()
  if (profileError) throw profileError

  const timezone = (profile as { timezone?: string } | null)?.timezone || 'UTC'
  const today = dateInTimezone(now, timezone)
  const { start, end } = dayBoundsUtc(today, timezone)

  // The same task filters as the LifeQuest dashboard: top-level, not cancelled.
  const [openRes, completedRes, xpRes, focusRes] = await Promise.all([
    supabase
      .from('tasks')
      .select('id, title, due_date, priority')
      .eq('user_id', userId)
      .is('parent_task_id', null)
      .neq('status', 'cancelled')
      .eq('is_completed', false)
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(OPEN_TASK_LIMIT),
    supabase
      .from('tasks')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('parent_task_id', null)
      .neq('status', 'cancelled')
      .eq('is_completed', true)
      .gte('completed_at', start)
      .lt('completed_at', end),
    supabase
      .from('xp_events')
      .select('xp_amount')
      .eq('user_id', userId)
      .gte('created_at', start)
      .lt('created_at', end),
    // Filtered by owner explicitly: an older admin policy can expose other users' sessions.
    supabase
      .from('focus_sessions')
      .select('*')
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle(),
  ])
  for (const res of [openRes, completedRes, xpRes, focusRes]) if (res.error) throw res.error

  const openTasks = ((openRes.data ?? []) as unknown[]).map(toTask)
  const dueTasks = openTasks.filter((task) => task.due_date !== null && task.due_date <= today)
  const xpToday = ((xpRes.data ?? []) as { xp_amount: number }[]).reduce(
    (sum, row) => sum + (Number(row.xp_amount) || 0),
    0,
  )

  return {
    userId,
    displayName: (profile as { username?: string | null } | null)?.username ?? null,
    timezone,
    today,
    localHour: hourInTimezone(now, timezone),
    serverNow: now.getTime(),
    dueTasks,
    openTasks,
    progress: dailyProgress(completedRes.count ?? 0, dueTasks.length),
    xpToday,
    activeFocus: (focusRes.data as FocusSessionRow | null) ?? null,
  }
}
```

`src/lib/jarvis/server.ts`:
```ts
import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { loadJarvisSnapshot, type JarvisSnapshot } from './data'

/** One snapshot per request, shared by the JARVIS layout and page. */
export const getJarvisContext = cache(async (): Promise<JarvisSnapshot> => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/jarvis')
  return loadJarvisSnapshot(supabase, user.id)
})
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `npx vitest run src/lib/jarvis/data.test.ts`
Expected: PASS (3 tests). If `hourInTimezone` returns 10 for `NOW`, `localHour` passes. Confirm its signature in `src/lib/dates.ts:40` first.

- [ ] **Step 5: Commit**

```bash
git add src/lib/jarvis/data.ts src/lib/jarvis/data.test.ts src/lib/jarvis/server.ts
git commit -m "feat(jarvis): load one dashboard snapshot per request"
```

---

### Task 3: Protect `/jarvis` and return there after login

**Files:**
- Modify:
  - `src/lib/auth-redirect.ts`
  - `src/lib/supabase/middleware.ts:66-70`
  - `src/proxy.ts` (matcher)
  - `src/app/login/page.tsx`
  - `src/components/auth/login-form.tsx:55-66,149-151,158-165`
- Test: `src/lib/auth-redirect.test.ts`, `src/components/auth/login-form.test.tsx`
- Docs: `docs/backend/auth-security.md` (matcher list, login `next`)

**Interfaces:**
- Consumes: `safeNextPath(value: string | null | undefined): string | null`
- Produces:
  - `loginNextFor(pathname: string): string | null`
  - `LoginForm` prop `nextPath?: string | null`

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/auth-redirect.test.ts`:
```ts
import { loginNextFor } from './auth-redirect'

describe('loginNextFor', () => {
  it('returns JARVIS paths so the kiosk lands back on its screen', () => {
    expect(loginNextFor('/jarvis')).toBe('/jarvis')
    expect(loginNextFor('/jarvis/focus')).toBe('/jarvis/focus')
  })
  it('leaves every other route on the default flow', () => {
    expect(loginNextFor('/dashboard')).toBeNull()
    expect(loginNextFor('/jarvisx')).toBeNull()
  })
})
```

Append inside `describe('LoginForm sign-in transition', ...)` in `src/components/auth/login-form.test.tsx`:
```ts
  it('goes to a safe next path after sign-in', async () => {
    signInWithPassword.mockResolvedValue({ error: null })
    render(<LoginForm nextPath="/jarvis" />)

    await submitSignIn()

    await waitFor(() => expect(push).toHaveBeenCalledWith('/jarvis'))
  })
```

- [ ] **Step 2: Run and confirm failure**

Run: `npx vitest run src/lib/auth-redirect.test.ts src/components/auth/login-form.test.tsx`
Expected: FAIL. `loginNextFor` is not exported, and the push goes to `/dashboard`.

- [ ] **Step 3: Implement**

Append to `src/lib/auth-redirect.ts`:
```ts
/**
 * Where to send a signed-out visitor after login, for routes that must not
 * fall back to the dashboard. Only the JARVIS kiosk needs this today.
 */
export function loginNextFor(pathname: string): string | null {
  return pathname === '/jarvis' || pathname.startsWith('/jarvis/') ? pathname : null
}
```

In `src/lib/supabase/middleware.ts`, import it and extend the login redirect:
```ts
import { loginNextFor } from '@/lib/auth-redirect'
// ...
  if (!user && !isPublicRoute) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    const next = loginNextFor(request.nextUrl.pathname)
    if (next) url.searchParams.set('next', next)
    return NextResponse.redirect(url)
  }
```

In `src/proxy.ts`, add `'/jarvis/:path*'` to `config.matcher` after `'/analytics/:path*'`. Next's `:path*` also matches `/jarvis` itself.

In `src/app/login/page.tsx`:
```tsx
import { safeNextPath } from '@/lib/auth-redirect'

interface LoginPageProps {
  searchParams: Promise<{ account?: string; mode?: string; error?: string; challenge?: string; next?: string }>
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { account, mode, error, challenge, next } = await searchParams
  // ...existing JSX, with one new prop on LoginForm:
  //   nextPath={safeNextPath(next)}
}
```

In `src/components/auth/login-form.tsx`:
- add `nextPath = null,` to the destructured props, and `nextPath?: string | null` to the prop type
- replace `router.push('/dashboard')` in the sign-in branch with `router.push(nextPath ?? '/dashboard')`
- in `handleGoogleAuth`, make the redirect carry it:
```ts
        redirectTo: `${window.location.origin}/auth/callback${
          nextPath ? `?next=${encodeURIComponent(nextPath)}` : ''
        }`,
```

The sign-up branch keeps `/onboarding`.

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npx vitest run src/lib/auth-redirect.test.ts src/components/auth/login-form.test.tsx`
Expected: PASS, including the existing tests.

- [ ] **Step 5: Document**

In `docs/backend/auth-security.md`:
- add `/jarvis/:path*` to the proxy matcher description
- add one paragraph: "A signed-out request to `/jarvis` or below is redirected to `/login?next=<path>` (`loginNextFor` in `src/lib/auth-redirect.ts`). `/login` passes the path through `safeNextPath` to `LoginForm`, which returns there after a password sign-in and forwards it to `/auth/callback` for Google sign-in."

- [ ] **Step 6: Commit**

```bash
git add src/lib/auth-redirect.ts src/lib/auth-redirect.test.ts src/lib/supabase/middleware.ts src/proxy.ts src/app/login/page.tsx src/components/auth/login-form.tsx src/components/auth/login-form.test.tsx docs/backend/auth-security.md
git commit -m "feat(jarvis): protect /jarvis and return there after login"
```

---

### Task 4: JARVIS shell: layout, theme, navigation, error boundary, placeholders

**Files:**
- Create:
  - `src/app/jarvis/jarvis.css`, `src/app/jarvis/layout.tsx`, `src/app/jarvis/error.tsx`
  - `src/app/jarvis/automations/page.tsx`, `src/app/jarvis/assistant/page.tsx`, a temporary `src/app/jarvis/page.tsx`
  - `src/components/jarvis/JarvisShell.tsx`, `NavRail.tsx`, `Panel.tsx`, `ComingSoon.tsx`
- Test: `src/components/jarvis/NavRail.test.tsx`

**Interfaces:**
- Consumes:
  - `getJarvisContext()` (Task 2)
  - `backgroundForDate` (Task 1)
  - `Toaster` from `@/components/ui/sonner`
  - `cn` from `@/lib/utils`
- Produces:
  - `<JarvisShell background: JarvisBackground | null; timezone: string>{children}</JarvisShell>`
  - `<NavRail />`
  - `<Panel className?>{children}</Panel>`
  - `<ComingSoon title: string; description: string />`
  - `JARVIS_NAV: { href: string; label: string; icon: LucideIcon }[]`
  - CSS tokens `--jv-bg`, `--jv-panel`, `--jv-edge`, `--jv-accent`, `--jv-text`, `--jv-muted`, `--jv-warn`
  - font variable `--font-jarvis-display` and utility class `jv-display`

`JarvisShell` mounts `AutoRefresh` from Task 8. Until Task 8 exists, the shell omits it, and Task 8 adds it.

- [ ] **Step 1: Read the Next.js guides used here**

Run: `ls node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/` and read `layout.md`, `error.md`. Also read `node_modules/next/dist/docs/01-app/03-api-reference/02-components/font.md`.

- [ ] **Step 2: Write the failing test**

`src/components/jarvis/NavRail.test.tsx`:
```tsx
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NavRail } from './NavRail'

const pathname = vi.hoisted(() => ({ value: '/jarvis' }))
vi.mock('next/navigation', () => ({ usePathname: () => pathname.value }))

afterEach(cleanup)

describe('NavRail', () => {
  it('lists the five screens in German', () => {
    render(<NavRail />)
    for (const label of ['Home', 'Fokus', 'Aufgaben', 'Automationen', 'Assistent']) {
      expect(screen.getByRole('link', { name: label })).toBeTruthy()
    }
  })

  it('marks only Home as current on /jarvis', () => {
    pathname.value = '/jarvis'
    render(<NavRail />)
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Fokus' }).getAttribute('aria-current')).toBeNull()
  })

  it('marks a nested screen as current', () => {
    pathname.value = '/jarvis/tasks'
    render(<NavRail />)
    expect(screen.getByRole('link', { name: 'Aufgaben' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBeNull()
  })
})
```

- [ ] **Step 3: Run it and confirm it fails**

Run: `npx vitest run src/components/jarvis/NavRail.test.tsx`
Expected: FAIL. `./NavRail` cannot be resolved.

- [ ] **Step 4: Implement**

`src/app/jarvis/jarvis.css`:
```css
/* JARVIS theme tokens. A new theme is a new [data-jarvis-theme] block. */
[data-jarvis-theme='cyan'] {
  --jv-bg: #05080d;
  --jv-panel: rgba(8, 14, 22, 0.72);
  --jv-edge: rgba(79, 216, 235, 0.25);
  --jv-accent: #4fd8eb;
  --jv-text: #e6f1f5;
  --jv-muted: #8aa0ad;
  --jv-warn: #e0b45c;
}

[data-jarvis-theme] {
  background: var(--jv-bg);
  color: var(--jv-text);
  font-size: 18px;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
}

[data-jarvis-theme] .jv-display {
  font-family: var(--font-jarvis-display), var(--font-inter), sans-serif;
  font-variant-numeric: tabular-nums;
}

/* Touch kiosk: no cursor, no overscroll bounce. */
@media (pointer: coarse) {
  [data-jarvis-theme],
  [data-jarvis-theme] * {
    cursor: none !important;
  }
}
[data-jarvis-theme] {
  overscroll-behavior: none;
}

@keyframes jv-fade-in {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: none; }
}
.jv-screen {
  animation: jv-fade-in 180ms ease-out both;
}
@media (prefers-reduced-motion: reduce) {
  .jv-screen { animation: none; }
}
```

`src/components/jarvis/NavRail.tsx`:
```tsx
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Bot, CheckSquare, Home, Timer, Workflow, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export const JARVIS_NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/jarvis', label: 'Home', icon: Home },
  { href: '/jarvis/focus', label: 'Fokus', icon: Timer },
  { href: '/jarvis/tasks', label: 'Aufgaben', icon: CheckSquare },
  { href: '/jarvis/automations', label: 'Automationen', icon: Workflow },
  { href: '/jarvis/assistant', label: 'Assistent', icon: Bot },
]

function isActive(pathname: string, href: string) {
  return href === '/jarvis' ? pathname === '/jarvis' : pathname === href || pathname.startsWith(`${href}/`)
}

export function NavRail() {
  const pathname = usePathname()
  return (
    <nav aria-label="JARVIS" className="flex h-full w-24 shrink-0 flex-col border-r border-[var(--jv-edge)] bg-black/40">
      {JARVIS_NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href)
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex h-[120px] w-24 flex-col items-center justify-center gap-2 text-[13px] font-medium tracking-wide transition-colors',
              active ? 'text-[var(--jv-accent)]' : 'text-[var(--jv-muted)] active:text-[var(--jv-text)]',
            )}
          >
            <Icon className="size-8" aria-hidden="true" strokeWidth={1.6} />
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
```

`src/components/jarvis/Panel.tsx`:
```tsx
import { cn } from '@/lib/utils'

/** A JARVIS surface: translucent panel with thin cyan HUD corners (no blur). */
export function Panel({ className, children, ...props }: React.ComponentProps<'section'>) {
  return (
    <section
      className={cn('relative rounded-2xl border border-[var(--jv-edge)] bg-[var(--jv-panel)] p-5', className)}
      {...props}
    >
      <span aria-hidden="true" className="pointer-events-none absolute left-2 top-2 size-3 border-l border-t border-[var(--jv-accent)]/70" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 size-3 border-b border-r border-[var(--jv-accent)]/70" />
      {children}
    </section>
  )
}
```

`src/components/jarvis/ComingSoon.tsx`:
```tsx
import { Panel } from './Panel'

export function ComingSoon({ title, description }: { title: string; description: string }) {
  return (
    <div className="jv-screen grid h-full place-items-center p-8">
      <Panel className="max-w-xl p-10 text-center">
        <p className="text-sm uppercase tracking-[0.3em] text-[var(--jv-accent)]">Demnächst</p>
        <h1 className="jv-display mt-3 text-4xl font-semibold">{title}</h1>
        <p className="mt-4 text-[var(--jv-muted)]">{description}</p>
      </Panel>
    </div>
  )
}
```

`src/components/jarvis/JarvisShell.tsx`:
```tsx
import Image from 'next/image'
import { Toaster } from '@/components/ui/sonner'
import type { JarvisBackground } from '@/lib/jarvis/backgrounds'
import { NavRail } from './NavRail'

export function JarvisShell({
  background,
  children,
}: {
  background: JarvisBackground | null
  timezone: string
  children: React.ReactNode
}) {
  return (
    <div data-jarvis-theme="cyan" className="flex min-h-svh items-center justify-center">
      <div className="relative flex h-[600px] w-[1024px] overflow-hidden">
        {background && (
          <Image src={background.src} alt={background.alt} fill priority sizes="1024px" className="object-cover" />
        )}
        {/* Readability: dark from the left (text side) and the bottom. */}
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-[#05080d]/95 via-[#05080d]/70 to-[#05080d]/40" />
        <div className="relative z-10 flex h-full w-full">
          <NavRail />
          <main className="relative h-full flex-1 overflow-hidden">{children}</main>
        </div>
        <Toaster position="top-center" />
      </div>
    </div>
  )
}
```

`src/app/jarvis/layout.tsx`:
```tsx
import type { Metadata, Viewport } from 'next'
import { Space_Grotesk } from 'next/font/google'
import { JarvisShell } from '@/components/jarvis/JarvisShell'
import { backgroundForDate } from '@/lib/jarvis/backgrounds'
import { getJarvisContext } from '@/lib/jarvis/server'
import './jarvis.css'

const display = Space_Grotesk({ subsets: ['latin'], variable: '--font-jarvis-display' })

export const metadata: Metadata = { title: 'JARVIS – Personal Command Center' }
export const viewport: Viewport = { themeColor: '#05080d' }

export default async function JarvisLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getJarvisContext()
  return (
    <div lang="de" className={display.variable}>
      <JarvisShell background={backgroundForDate(ctx.today)} timezone={ctx.timezone}>
        {children}
      </JarvisShell>
    </div>
  )
}
```

`src/app/jarvis/error.tsx`:
```tsx
'use client'

import { useEffect } from 'react'
import { RefreshCcw } from 'lucide-react'

const RETRY_MS = 30_000

export default function JarvisError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  useEffect(() => {
    console.error(error)
    // A kiosk has nobody to press "retry"; try again on its own.
    const timer = window.setTimeout(unstable_retry, RETRY_MS)
    return () => window.clearTimeout(timer)
  }, [error, unstable_retry])

  return (
    <div className="grid h-full place-items-center p-8 text-center">
      <div>
        <p className="jv-display text-3xl font-semibold">Verbindung wird wiederhergestellt …</p>
        <p className="mt-3 text-[var(--jv-muted)]">Neuer Versuch in 30 Sekunden.</p>
        <button
          type="button"
          onClick={unstable_retry}
          className="mt-8 inline-flex h-[72px] items-center gap-3 rounded-2xl border border-[var(--jv-edge)] px-8 text-[var(--jv-accent)]"
        >
          <RefreshCcw className="size-6" aria-hidden="true" /> Jetzt neu laden
        </button>
      </div>
    </div>
  )
}
```

`src/app/jarvis/automations/page.tsx`:
```tsx
import { ComingSoon } from '@/components/jarvis/ComingSoon'

export default function AutomationsPage() {
  return <ComingSoon title="Automationen" description="Hier steuerst du später deine n8n-Workflows direkt vom Dashboard." />
}
```

`src/app/jarvis/assistant/page.tsx`:
```tsx
import { ComingSoon } from '@/components/jarvis/ComingSoon'

export default function AssistantPage() {
  return <ComingSoon title="Assistent" description="Dein KI-Assistent für Fragen, Planung und Notizen zieht hier bald ein." />
}
```

Temporary `src/app/jarvis/page.tsx` (Task 7 replaces it):
```tsx
import { ComingSoon } from '@/components/jarvis/ComingSoon'

export default function JarvisHomePage() {
  return <ComingSoon title="JARVIS" description="Home wird gerade aufgebaut." />
}
```

- [ ] **Step 5: Run the test, lint and build**

Run: `npx vitest run src/components/jarvis/NavRail.test.tsx`
Expected: PASS.

Run: `npm run lint && npm run build`
Expected: both succeed. The build lists `/jarvis`, `/jarvis/automations` and `/jarvis/assistant` as dynamic (ƒ) routes.

- [ ] **Step 6: Commit**

```bash
git add src/app/jarvis src/components/jarvis
git commit -m "feat(jarvis): add the kiosk shell, navigation and placeholder screens"
```

---

### Task 5: Task check-off with undo, and the Tasks screen

**Files:**
- Create: `src/components/jarvis/useTaskCheckOff.ts`, `TaskCheckRow.tsx`, `TaskBoard.tsx`, `DailyProgress.tsx`, `src/app/jarvis/tasks/page.tsx`
- Test: `src/components/jarvis/TaskCheckRow.test.tsx`

**Interfaces:**
- Consumes:
  - `completeTaskWithReward(supabase, userId, task): Promise<TaskXpAwardResult>`, `toggleTask(supabase, taskId, isCompleted)` from `@/lib/tasks`
  - `createClient` from `@/lib/supabase/client`
  - `toast` from `sonner`
  - `JarvisTask`, `DailyProgress`, `getJarvisContext`
  - `ProgressRing` from `@/components/ui/progress-ring`
  - `Tabs, TabsList, TabsTrigger, TabsContent` from `@/components/ui/tabs`
  - `Panel`
- Produces:
  - `useTaskCheckOff(userId: string): { isDone(id: string): boolean; check(task: JarvisTask): Promise<void> }`
  - `<TaskCheckRow task: JarvisTask; today: string; done: boolean; onCheck(task): void />`
  - `<TaskList tasks: JarvisTask[]; today: string; userId: string; emptyText: string />` (exported from `TaskCheckRow.tsx`, reused by Home)
  - `<DailyProgressPanel progress: DailyProgress; xpToday: number; size?: number />`

- [ ] **Step 1: Write the failing test**

`src/components/jarvis/TaskCheckRow.test.tsx`:
```tsx
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TaskList } from './TaskCheckRow'

const mocks = vi.hoisted(() => ({
  completeTaskWithReward: vi.fn(),
  toggleTask: vi.fn(),
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}))

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ client: true }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('@/lib/tasks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/tasks')>()),
  completeTaskWithReward: mocks.completeTaskWithReward,
  toggleTask: mocks.toggleTask,
}))

const TODAY = '2026-11-27'
const tasks = [
  { id: 't1', title: 'Bericht abgeben', due_date: '2026-11-25', priority: 'high' as const },
  { id: 't2', title: 'Sport', due_date: TODAY, priority: 'medium' as const },
]

beforeEach(() => {
  mocks.completeTaskWithReward.mockResolvedValue({ awarded: true, previousTotal: 100, newTotal: 105 })
  mocks.toggleTask.mockResolvedValue({})
})
afterEach(cleanup)

describe('TaskList check-off', () => {
  it('marks the task done at once and pays the reward', async () => {
    render(<TaskList tasks={tasks} today={TODAY} userId="user-1" emptyText="Nichts offen" />)
    await userEvent.click(screen.getByRole('button', { name: 'Bericht abgeben erledigen' }))

    expect(screen.getByRole('button', { name: 'Bericht abgeben erledigt' })).toBeTruthy()
    await waitFor(() =>
      expect(mocks.completeTaskWithReward).toHaveBeenCalledWith({ client: true }, 'user-1', { id: 't1', title: 'Bericht abgeben' }),
    )
    expect(mocks.toast).toHaveBeenCalledWith('Erledigt · +5 XP', expect.objectContaining({ duration: 5000 }))
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('reverts the row and shows an error when saving fails', async () => {
    mocks.completeTaskWithReward.mockRejectedValue(new Error('offline'))
    render(<TaskList tasks={tasks} today={TODAY} userId="user-1" emptyText="Nichts offen" />)
    await userEvent.click(screen.getByRole('button', { name: 'Sport erledigen' }))

    await waitFor(() => expect(mocks.toast.error).toHaveBeenCalledWith('Aufgabe konnte nicht gespeichert werden.'))
    expect(screen.getByRole('button', { name: 'Sport erledigen' })).toBeTruthy()
  })

  it('reopens the task from the toast’s undo action', async () => {
    render(<TaskList tasks={tasks} today={TODAY} userId="user-1" emptyText="Nichts offen" />)
    await userEvent.click(screen.getByRole('button', { name: 'Sport erledigen' }))
    await waitFor(() => expect(mocks.toast).toHaveBeenCalled())

    const options = mocks.toast.mock.calls[0][1] as { action: { label: string; onClick: () => void } }
    expect(options.action.label).toBe('Rückgängig')
    options.action.onClick()

    await waitFor(() => expect(mocks.toggleTask).toHaveBeenCalledWith({ client: true }, 't2', false))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sport erledigen' })).toBeTruthy())
  })

  it('shows the empty text without tasks', () => {
    render(<TaskList tasks={[]} today={TODAY} userId="user-1" emptyText="Nichts offen" />)
    expect(screen.getByText('Nichts offen')).toBeTruthy()
  })
})
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest run src/components/jarvis/TaskCheckRow.test.tsx`
Expected: FAIL. `./TaskCheckRow` cannot be resolved.

- [ ] **Step 3: Implement**

`src/components/jarvis/useTaskCheckOff.ts`:
```ts
'use client'

import { useCallback, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { completeTaskWithReward, toggleTask } from '@/lib/tasks'
import type { JarvisTask } from '@/lib/jarvis/data'

const UNDO_MS = 5000

export function useTaskCheckOff(userId: string) {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()
  const [doneIds, setDoneIds] = useState<ReadonlySet<string>>(new Set())

  const setDone = useCallback((id: string, done: boolean) => {
    setDoneIds((current) => {
      const next = new Set(current)
      if (done) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])

  const undo = useCallback(
    async (task: JarvisTask) => {
      try {
        // Reopening keeps the XP: completeTaskWithReward never pays twice.
        await toggleTask(supabase, task.id, false)
        setDone(task.id, false)
        router.refresh()
      } catch {
        toast.error('Rückgängig hat nicht geklappt.')
      }
    },
    [router, setDone, supabase],
  )

  const check = useCallback(
    async (task: JarvisTask) => {
      setDone(task.id, true)
      try {
        const result = await completeTaskWithReward(supabase, userId, { id: task.id, title: task.title })
        const xp = result.awarded ? result.newTotal - result.previousTotal : 0
        toast(xp > 0 ? `Erledigt · +${xp} XP` : 'Erledigt', {
          duration: UNDO_MS,
          action: { label: 'Rückgängig', onClick: () => void undo(task) },
        })
        router.refresh()
      } catch {
        setDone(task.id, false)
        toast.error('Aufgabe konnte nicht gespeichert werden.')
      }
    },
    [router, setDone, supabase, undo, userId],
  )

  return { isDone: (id: string) => doneIds.has(id), check }
}
```

`src/components/jarvis/TaskCheckRow.tsx`:
```tsx
'use client'

import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { JarvisTask } from '@/lib/jarvis/data'
import { useTaskCheckOff } from './useTaskCheckOff'

const PRIORITY_LABEL = { high: 'Hoch', medium: 'Mittel', low: 'Niedrig' } as const

function dueLabel(due: string | null, today: string) {
  if (!due) return null
  if (due < today) return { text: 'Überfällig', overdue: true }
  if (due === today) return { text: 'Heute', overdue: false }
  const [, m, d] = due.split('-')
  return { text: `${d}.${m}.`, overdue: false }
}

export function TaskCheckRow({
  task,
  today,
  done,
  onCheck,
}: {
  task: JarvisTask
  today: string
  done: boolean
  onCheck: (task: JarvisTask) => void
}) {
  const due = dueLabel(task.due_date, today)
  return (
    <li className={cn('flex h-[72px] items-center gap-4 border-b border-white/5 px-2 transition-opacity', done && 'opacity-50')}>
      <button
        type="button"
        disabled={done}
        onClick={() => onCheck(task)}
        aria-label={`${task.title} ${done ? 'erledigt' : 'erledigen'}`}
        className={cn(
          'grid size-14 shrink-0 place-items-center rounded-xl border-2 transition-transform active:scale-95',
          done ? 'border-[var(--jv-accent)] bg-[var(--jv-accent)]/20' : 'border-[var(--jv-edge)]',
        )}
      >
        {done && <Check className="size-7 text-[var(--jv-accent)]" aria-hidden="true" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn('truncate text-lg', done && 'line-through')}>{task.title}</p>
        <p className="text-sm text-[var(--jv-muted)]">
          {due && <span className={cn(due.overdue && 'text-[var(--jv-warn)]')}>{due.text} · </span>}
          {PRIORITY_LABEL[task.priority]}
        </p>
      </div>
    </li>
  )
}

export function TaskList({
  tasks,
  today,
  userId,
  emptyText,
}: {
  tasks: JarvisTask[]
  today: string
  userId: string
  emptyText: string
}) {
  const { isDone, check } = useTaskCheckOff(userId)
  if (tasks.length === 0) return <p className="py-6 text-center text-[var(--jv-muted)]">{emptyText}</p>
  return (
    <ul>
      {tasks.map((task) => (
        <TaskCheckRow key={task.id} task={task} today={today} done={isDone(task.id)} onCheck={(t) => void check(t)} />
      ))}
    </ul>
  )
}
```

`src/components/jarvis/DailyProgress.tsx`:
```tsx
import { ProgressRing } from '@/components/ui/progress-ring'
import type { DailyProgress } from '@/lib/jarvis/progress'

export function DailyProgressPanel({
  progress,
  xpToday,
  size = 132,
}: {
  progress: DailyProgress
  xpToday: number
  size?: number
}) {
  const label = progress.total === 0 ? 'Heute ist nichts fällig' : `${progress.done} von ${progress.total} erledigt`
  return (
    <div className="flex items-center gap-5">
      <ProgressRing value={progress.ratio} size={size} strokeWidth={8} className="text-[var(--jv-accent)]">
        <span className="jv-display text-3xl font-semibold">{Math.round(progress.ratio * 100)}%</span>
      </ProgressRing>
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-[var(--jv-muted)]">Tagesfortschritt</p>
        <p className="mt-1 text-xl">{label}</p>
        <p className="jv-display mt-1 text-[var(--jv-accent)]">+{xpToday} XP heute</p>
      </div>
    </div>
  )
}
```

`src/components/jarvis/TaskBoard.tsx`:
```tsx
'use client'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { JarvisTask } from '@/lib/jarvis/data'
import { TaskList } from './TaskCheckRow'

export function TaskBoard({
  dueTasks,
  openTasks,
  today,
  userId,
}: {
  dueTasks: JarvisTask[]
  openTasks: JarvisTask[]
  today: string
  userId: string
}) {
  return (
    <Tabs defaultValue="due" className="flex min-h-0 flex-1 flex-col">
      <TabsList className="h-14 bg-black/30">
        <TabsTrigger value="due" className="h-12 px-6 text-base">Heute &amp; überfällig ({dueTasks.length})</TabsTrigger>
        <TabsTrigger value="open" className="h-12 px-6 text-base">Alle offenen ({openTasks.length})</TabsTrigger>
      </TabsList>
      <TabsContent value="due" className="mt-3 min-h-0 flex-1 overflow-y-auto">
        <TaskList tasks={dueTasks} today={today} userId={userId} emptyText="Für heute ist alles erledigt." />
      </TabsContent>
      <TabsContent value="open" className="mt-3 min-h-0 flex-1 overflow-y-auto">
        <TaskList tasks={openTasks} today={today} userId={userId} emptyText="Keine offenen Aufgaben." />
      </TabsContent>
    </Tabs>
  )
}
```

`src/app/jarvis/tasks/page.tsx`:
```tsx
import { DailyProgressPanel } from '@/components/jarvis/DailyProgress'
import { Panel } from '@/components/jarvis/Panel'
import { TaskBoard } from '@/components/jarvis/TaskBoard'
import { getJarvisContext } from '@/lib/jarvis/server'

export default async function JarvisTasksPage() {
  const ctx = await getJarvisContext()
  return (
    <div className="jv-screen flex h-full flex-col gap-4 p-6">
      <DailyProgressPanel progress={ctx.progress} xpToday={ctx.xpToday} size={88} />
      <Panel className="flex min-h-0 flex-1 flex-col">
        <TaskBoard dueTasks={ctx.dueTasks} openTasks={ctx.openTasks} today={ctx.today} userId={ctx.userId} />
      </Panel>
    </div>
  )
}
```

Before relying on them, check the props of `Tabs`/`TabsTrigger` in `src/components/ui/tabs.tsx` (base-ui: `defaultValue`, `value`). If the trigger height cannot be raised through `className`, add a `size="touch"` variant there instead of overriding styles. `AGENTS.md` asks for extending primitives, not copying them.

- [ ] **Step 4: Run the tests, lint and build**

Run: `npx vitest run src/components/jarvis`
Expected: PASS.

Run: `npm run lint && npm run build`
Expected: success.

- [ ] **Step 5: Commit**

```bash
git add src/components/jarvis src/app/jarvis/tasks
git commit -m "feat(jarvis): check off LifeQuest tasks with undo on the Tasks screen"
```

---

### Task 6: Focus timer on LifeQuest focus sessions

**Files:**
- Create: `src/components/jarvis/useFocusSession.ts`, `FocusTimer.tsx`, `FocusTaskPicker.tsx`, `FocusTile.tsx`, `src/app/jarvis/focus/page.tsx`
- Test: `src/components/jarvis/FocusTimer.test.tsx`

**Interfaces:**
- Consumes:
  - `startFocusSession(supabase, minutes, taskId?)`, `startCommittedFocusSession(supabase, minutes, taskIds)`, `finishFocusSession(supabase, sessionId, status)` from `@/lib/focus-session-actions`
  - `remainingSeconds`, `formatCountdown`, `clampFocusMinutes`, `FOCUS_DEFAULT`, `FOCUS_PRESETS` (Task 1)
  - `JarvisTask`, `FocusSessionRow`
  - `Dialog*` from `@/components/ui/dialog`
  - `ProgressRing`
  - `toast`
- Produces:
  - `useFocusSession({ userId, initialSession, serverNow }): { session: FocusSessionRow | null; remaining: number; busy: boolean; start(minutes: number, taskIds: string[]): Promise<void>; finish(status: 'completed' | 'cancelled'): Promise<void> }`
  - `<FocusTimer userId; initialSession; serverNow; openTasks: JarvisTask[] />`
  - `<FocusTile session: FocusSessionRow | null; serverNow: number />`

- [ ] **Step 1: Write the failing test**

`src/components/jarvis/FocusTimer.test.tsx`:
```tsx
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FocusSessionRow } from '@/lib/supabase/database.types'
import { FocusTimer } from './FocusTimer'

const mocks = vi.hoisted(() => ({
  startFocusSession: vi.fn(),
  startCommittedFocusSession: vi.fn(),
  finishFocusSession: vi.fn(),
  maybeSingle: vi.fn(),
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}))

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => {
    const chain = { select: () => chain, eq: () => chain, maybeSingle: mocks.maybeSingle }
    return { from: () => chain }
  },
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('@/lib/focus-session-actions', () => ({
  startFocusSession: mocks.startFocusSession,
  startCommittedFocusSession: mocks.startCommittedFocusSession,
  finishFocusSession: mocks.finishFocusSession,
}))

const NOW = Date.parse('2026-11-27T10:00:00.000Z')
const session = (over: Partial<FocusSessionRow> = {}): FocusSessionRow => ({
  id: 's1', user_id: 'user-1', task_id: null, committed_task_ids: [], planned_minutes: 90, status: 'active',
  started_at: '2026-11-27T10:00:00.000Z', ended_at: null, actual_seconds: null,
  created_at: '2026-11-27T10:00:00.000Z', updated_at: '2026-11-27T10:00:00.000Z', ...over,
})
const tasks = [{ id: 't1', title: 'Bericht', due_date: null, priority: 'medium' as const }]

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(NOW)
  mocks.startFocusSession.mockResolvedValue(session())
  mocks.finishFocusSession.mockResolvedValue({ awarded: true, xpAwarded: 90, previousTotal: 0, newTotal: 90 })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('FocusTimer', () => {
  it('defaults to 90 minutes and steps by 5 within 1–240', async () => {
    render(<FocusTimer userId="user-1" initialSession={null} serverNow={NOW} openTasks={tasks} />)
    expect(screen.getByText('90 Min')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: '5 Minuten mehr' }))
    expect(screen.getByText('95 Min')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: '25' }))
    expect(screen.getByText('25 Min')).toBeTruthy()
  })

  it('starts a plain session with the chosen duration', async () => {
    render(<FocusTimer userId="user-1" initialSession={null} serverNow={NOW} openTasks={tasks} />)
    await userEvent.click(screen.getByRole('button', { name: 'Fokus starten' }))
    await waitFor(() => expect(mocks.startFocusSession).toHaveBeenCalledWith(expect.anything(), 90, undefined))
    expect(await screen.findByText('1:30:00')).toBeTruthy()
  })

  it('finishes automatically at zero and shows the XP', async () => {
    render(
      <FocusTimer userId="user-1" initialSession={session({ planned_minutes: 1 })} serverNow={NOW} openTasks={tasks} />,
    )
    await act(async () => {
      vi.advanceTimersByTime(61_000)
    })
    await waitFor(() => expect(mocks.finishFocusSession).toHaveBeenCalledWith(expect.anything(), 's1', 'completed'))
    expect(mocks.finishFocusSession).toHaveBeenCalledTimes(1)
    expect(mocks.toast).toHaveBeenCalledWith('Fokus abgeschlossen · +90 XP')
  })

  it('closes an already expired session on load', async () => {
    render(
      <FocusTimer
        userId="user-1"
        initialSession={session({ started_at: '2026-11-27T07:00:00.000Z' })}
        serverNow={NOW}
        openTasks={tasks}
      />,
    )
    await waitFor(() => expect(mocks.finishFocusSession).toHaveBeenCalledWith(expect.anything(), 's1', 'completed'))
  })

  it('cancels only after confirmation', async () => {
    render(<FocusTimer userId="user-1" initialSession={session()} serverNow={NOW} openTasks={tasks} />)
    await userEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
    expect(mocks.finishFocusSession).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Ja, abbrechen' }))
    await waitFor(() => expect(mocks.finishFocusSession).toHaveBeenCalledWith(expect.anything(), 's1', 'cancelled'))
  })
})
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest run src/components/jarvis/FocusTimer.test.tsx`
Expected: FAIL. `./FocusTimer` cannot be resolved.

- [ ] **Step 3: Implement**

`src/components/jarvis/useFocusSession.ts`:
```ts
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { finishFocusSession, startCommittedFocusSession, startFocusSession } from '@/lib/focus-session-actions'
import { clampFocusMinutes, remainingSeconds } from '@/lib/jarvis/time'
import type { FocusSessionRow } from '@/lib/supabase/database.types'

export function useFocusSession({
  userId,
  initialSession,
  serverNow,
}: {
  userId: string
  initialSession: FocusSessionRow | null
  serverNow: number
}) {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()
  const [offsetMs] = useState(() => serverNow - Date.now())
  const [session, setSession] = useState(initialSession)
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const finishing = useRef(false)

  useEffect(() => {
    if (!session) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [session])

  const remaining = session ? remainingSeconds(session, now, offsetMs) : 0

  const finish = useCallback(
    async (status: 'completed' | 'cancelled') => {
      if (!session || finishing.current) return
      finishing.current = true
      setBusy(true)
      try {
        const result = await finishFocusSession(supabase, session.id, status)
        setSession(null)
        if (status === 'completed') {
          toast(result.awarded ? `Fokus abgeschlossen · +${result.xpAwarded} XP` : 'Fokus abgeschlossen')
        } else {
          toast('Fokus abgebrochen')
        }
        router.refresh()
      } catch {
        toast.error('Die Fokus-Sitzung konnte nicht beendet werden.')
      } finally {
        finishing.current = false
        setBusy(false)
      }
    },
    [router, session, supabase],
  )

  // At zero, or when an expired session is found on load: close it once.
  useEffect(() => {
    if (session && remaining === 0) void finish('completed')
  }, [finish, remaining, session])

  const start = useCallback(
    async (minutes: number, taskIds: string[]) => {
      setBusy(true)
      try {
        const planned = clampFocusMinutes(minutes)
        let started: FocusSessionRow | null
        if (taskIds.length > 0) {
          await startCommittedFocusSession(supabase, planned, taskIds.slice(0, 3))
          const { data, error } = await supabase
            .from('focus_sessions')
            .select('*')
            .eq('user_id', userId)
            .eq('status', 'active')
            .maybeSingle()
          if (error) throw error
          started = data as FocusSessionRow | null
        } else {
          // Returns the already running session instead of a new one, if there is one.
          started = await startFocusSession(supabase, planned, undefined)
        }
        setNow(Date.now())
        setSession(started)
      } catch {
        toast.error('Fokus konnte nicht gestartet werden.')
      } finally {
        setBusy(false)
      }
    },
    [supabase, userId],
  )

  return { session, remaining, busy, start, finish }
}
```

`src/components/jarvis/FocusTaskPicker.tsx`:
```tsx
'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import type { JarvisTask } from '@/lib/jarvis/data'

const MAX = 3

export function FocusTaskPicker({
  tasks,
  selected,
  onChange,
}: {
  tasks: JarvisTask[]
  selected: string[]
  onChange: (ids: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : selected.length < MAX ? [...selected, id] : selected)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <button type="button" className="h-14 rounded-xl border border-[var(--jv-edge)] px-5 text-[var(--jv-text)]" />
        }
      >
        {selected.length === 0 ? 'Aufgaben verknüpfen' : `${selected.length} Aufgabe${selected.length > 1 ? 'n' : ''} verknüpft`}
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Bis zu drei Aufgaben für diesen Block</DialogTitle>
        </DialogHeader>
        <ul className="max-h-80 overflow-y-auto">
          {tasks.map((task) => (
            <li key={task.id}>
              <button
                type="button"
                aria-pressed={selected.includes(task.id)}
                onClick={() => toggle(task.id)}
                className={cn('flex h-14 w-full items-center px-3 text-left', selected.includes(task.id) && 'text-[var(--jv-accent)]')}
              >
                {task.title}
              </button>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <button type="button" onClick={() => setOpen(false)} className="h-14 rounded-xl px-6">
            Fertig
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
```

Check how `DialogTrigger` composes a custom element in `src/components/ui/dialog.tsx` (base-ui uses `render`). Follow `TaskEditorDialog.tsx` if it differs.

`src/components/jarvis/FocusTimer.tsx`:
```tsx
'use client'

import { useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { ProgressRing } from '@/components/ui/progress-ring'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FOCUS_DEFAULT, FOCUS_PRESETS, clampFocusMinutes, formatCountdown } from '@/lib/jarvis/time'
import type { JarvisTask } from '@/lib/jarvis/data'
import type { FocusSessionRow } from '@/lib/supabase/database.types'
import { cn } from '@/lib/utils'
import { FocusTaskPicker } from './FocusTaskPicker'
import { useFocusSession } from './useFocusSession'

const bigButton = 'h-[72px] rounded-2xl px-8 text-lg font-medium transition-transform active:scale-[0.98] disabled:opacity-50'

export function FocusTimer({
  userId,
  initialSession,
  serverNow,
  openTasks,
}: {
  userId: string
  initialSession: FocusSessionRow | null
  serverNow: number
  openTasks: JarvisTask[]
}) {
  const { session, remaining, busy, start, finish } = useFocusSession({ userId, initialSession, serverNow })
  const [minutes, setMinutes] = useState(FOCUS_DEFAULT)
  const [taskIds, setTaskIds] = useState<string[]>([])
  const [confirmCancel, setConfirmCancel] = useState(false)

  if (session) {
    const total = session.planned_minutes * 60
    const linked = openTasks.filter((t) => session.committed_task_ids.includes(t.id) || t.id === session.task_id)
    return (
      <div className="flex h-full items-center justify-center gap-12">
        <ProgressRing value={total ? (total - remaining) / total : 0} size={340} strokeWidth={10} className="text-[var(--jv-accent)]">
          <span className="jv-display text-6xl font-semibold">{formatCountdown(remaining)}</span>
        </ProgressRing>
        <div className="flex w-80 flex-col gap-4">
          <p className="text-sm uppercase tracking-[0.2em] text-[var(--jv-muted)]">Fokus · {session.planned_minutes} Min</p>
          {linked.map((t) => (
            <p key={t.id} className="truncate text-lg">{t.title}</p>
          ))}
          <button type="button" disabled={busy} onClick={() => void finish('completed')} className={cn(bigButton, 'bg-[var(--jv-accent)] text-[#05080d]')}>
            Abschließen
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirmCancel(true)} className={cn(bigButton, 'border border-[var(--jv-edge)]')}>
            Abbrechen
          </button>
        </div>
        <Dialog open={confirmCancel} onOpenChange={setConfirmCancel}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Fokus wirklich abbrechen? Abgebrochene Blöcke bringen keine XP.</DialogTitle>
            </DialogHeader>
            <DialogFooter>
              <button type="button" onClick={() => setConfirmCancel(false)} className="h-14 rounded-xl px-6">
                Weiter fokussieren
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmCancel(false)
                  void finish('cancelled')
                }}
                className="h-14 rounded-xl px-6 text-[var(--jv-warn)]"
              >
                Ja, abbrechen
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col items-center justify-center gap-8">
      <div className="flex items-center gap-6">
        <button type="button" aria-label="5 Minuten weniger" onClick={() => setMinutes((m) => clampFocusMinutes(m - 5))} className="grid size-[72px] place-items-center rounded-2xl border border-[var(--jv-edge)]">
          <Minus className="size-8" aria-hidden="true" />
        </button>
        <p className="jv-display w-64 text-center text-7xl font-semibold">{minutes} Min</p>
        <button type="button" aria-label="5 Minuten mehr" onClick={() => setMinutes((m) => clampFocusMinutes(m + 5))} className="grid size-[72px] place-items-center rounded-2xl border border-[var(--jv-edge)]">
          <Plus className="size-8" aria-hidden="true" />
        </button>
      </div>
      <div className="flex gap-3">
        {FOCUS_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={minutes === preset}
            onClick={() => setMinutes(preset)}
            className={cn('h-14 w-24 rounded-xl border text-lg', minutes === preset ? 'border-[var(--jv-accent)] text-[var(--jv-accent)]' : 'border-[var(--jv-edge)]')}
          >
            {preset}
          </button>
        ))}
      </div>
      <div className="flex gap-4">
        <FocusTaskPicker tasks={openTasks} selected={taskIds} onChange={setTaskIds} />
        <button type="button" disabled={busy} onClick={() => void start(minutes, taskIds)} className={cn(bigButton, 'bg-[var(--jv-accent)] text-[#05080d]')}>
          Fokus starten
        </button>
      </div>
    </div>
  )
}
```

`src/components/jarvis/FocusTile.tsx`:
```tsx
'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Timer } from 'lucide-react'
import { formatCountdown, remainingSeconds } from '@/lib/jarvis/time'
import type { FocusSessionRow } from '@/lib/supabase/database.types'

/** Home tile: start a 90-minute block, or show the running one. */
export function FocusTile({ session, serverNow }: { session: FocusSessionRow | null; serverNow: number }) {
  const [offsetMs] = useState(() => serverNow - Date.now())
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!session) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [session])

  return (
    <Link
      href="/jarvis/focus"
      className="flex h-[96px] items-center gap-4 rounded-2xl border border-[var(--jv-accent)]/60 bg-[var(--jv-accent)]/10 px-6 transition-transform active:scale-[0.99]"
    >
      <Timer className="size-9 text-[var(--jv-accent)]" aria-hidden="true" />
      {session ? (
        <span>
          <span className="block text-sm text-[var(--jv-muted)]">Fokus läuft</span>
          <span className="jv-display text-3xl font-semibold">{formatCountdown(remainingSeconds(session, now, offsetMs))}</span>
        </span>
      ) : (
        <span className="text-xl font-medium">90-Min-Fokus starten</span>
      )}
    </Link>
  )
}
```

`src/app/jarvis/focus/page.tsx`:
```tsx
import { FocusTimer } from '@/components/jarvis/FocusTimer'
import { getJarvisContext } from '@/lib/jarvis/server'

export default async function JarvisFocusPage() {
  const ctx = await getJarvisContext()
  return (
    <div className="jv-screen h-full p-6">
      <FocusTimer userId={ctx.userId} initialSession={ctx.activeFocus} serverNow={ctx.serverNow} openTasks={ctx.openTasks} />
    </div>
  )
}
```

- [ ] **Step 4: Run the tests, lint and build**

Run: `npx vitest run src/components/jarvis`
Expected: PASS.

Run: `npm run lint && npm run build`
Expected: success.

- [ ] **Step 5: Commit**

```bash
git add src/components/jarvis src/app/jarvis/focus
git commit -m "feat(jarvis): focus timer on LifeQuest focus sessions"
```

---

### Task 7: Clock and Home screen

**Files:**
- Create: `src/components/jarvis/Clock.tsx`
- Modify: `src/app/jarvis/page.tsx` (replace the placeholder)
- Test: `src/components/jarvis/Clock.test.tsx`

**Interfaces:**
- Consumes:
  - `msUntilNextMinute`, `greetingFor` (Task 1)
  - `hourInTimezone` from `@/lib/dates`
  - `DailyProgressPanel`, `TaskList` (Task 5)
  - `FocusTile` (Task 6)
  - `Panel`, `getJarvisContext`
- Produces: `<Clock timezone: string; displayName: string | null />`

- [ ] **Step 1: Write the failing test**

`src/components/jarvis/Clock.test.tsx`:
```tsx
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Clock } from './Clock'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(Date.parse('2026-11-27T09:14:30.000Z')) // 10:14:30 in Berlin
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Clock', () => {
  it('shows local time, German date and greeting', () => {
    render(<Clock timezone="Europe/Berlin" displayName="Patrick" />)
    expect(screen.getByText('10:14')).toBeTruthy()
    expect(screen.getByText('Freitag, 27. November 2026')).toBeTruthy()
    expect(screen.getByText('Guten Morgen, Patrick')).toBeTruthy()
  })

  it('updates exactly on the next minute', () => {
    render(<Clock timezone="Europe/Berlin" displayName={null} />)
    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    expect(screen.getByText('10:15')).toBeTruthy()
    expect(screen.getByText('Guten Morgen')).toBeTruthy()
  })
})
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest run src/components/jarvis/Clock.test.tsx`
Expected: FAIL. `./Clock` cannot be resolved.

- [ ] **Step 3: Implement**

`src/components/jarvis/Clock.tsx`:
```tsx
'use client'

import { useEffect, useState } from 'react'
import { hourInTimezone } from '@/lib/dates'
import { greetingFor, msUntilNextMinute } from '@/lib/jarvis/time'

export function Clock({ timezone, displayName }: { timezone: string; displayName: string | null }) {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    // Re-render once per minute, on the minute, not every second.
    let timer = window.setTimeout(function tick() {
      setNow(new Date())
      timer = window.setTimeout(tick, msUntilNextMinute(Date.now()))
    }, msUntilNextMinute(Date.now()))
    return () => window.clearTimeout(timer)
  }, [])

  const time = new Intl.DateTimeFormat('de-DE', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)
  const date = new Intl.DateTimeFormat('de-DE', { timeZone: timezone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now)
  const greeting = greetingFor(hourInTimezone(now, timezone))

  return (
    <div>
      <p className="text-xl text-[var(--jv-muted)]">{displayName ? `${greeting}, ${displayName}` : greeting}</p>
      <p className="jv-display text-[120px] font-semibold leading-none tracking-tight">{time}</p>
      <p className="mt-3 text-2xl">{date}</p>
    </div>
  )
}
```

`src/app/jarvis/page.tsx`:
```tsx
import { Clock } from '@/components/jarvis/Clock'
import { DailyProgressPanel } from '@/components/jarvis/DailyProgress'
import { FocusTile } from '@/components/jarvis/FocusTile'
import { Panel } from '@/components/jarvis/Panel'
import { TaskList } from '@/components/jarvis/TaskCheckRow'
import { getJarvisContext } from '@/lib/jarvis/server'

export default async function JarvisHomePage() {
  const ctx = await getJarvisContext()
  const next = (ctx.dueTasks.length > 0 ? ctx.dueTasks : ctx.openTasks).slice(0, 3)
  return (
    <div className="jv-screen grid h-full grid-cols-[1fr_440px] gap-6 p-8">
      <div className="flex flex-col justify-between">
        <Clock timezone={ctx.timezone} displayName={ctx.displayName} />
        <FocusTile session={ctx.activeFocus} serverNow={ctx.serverNow} />
      </div>
      <div className="flex min-h-0 flex-col gap-4">
        <Panel>
          <DailyProgressPanel progress={ctx.progress} xpToday={ctx.xpToday} size={112} />
        </Panel>
        <Panel className="min-h-0 flex-1 overflow-hidden">
          <p className="mb-1 text-sm uppercase tracking-[0.2em] text-[var(--jv-muted)]">Als Nächstes</p>
          <TaskList tasks={next} today={ctx.today} userId={ctx.userId} emptyText="Alles erledigt – stark." />
        </Panel>
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Run the tests, lint and build**

Run: `npx vitest run src/components/jarvis`
Expected: PASS.

Run: `npm run lint && npm run build`
Expected: success.

- [ ] **Step 5: Commit**

```bash
git add src/components/jarvis/Clock.tsx src/components/jarvis/Clock.test.tsx src/app/jarvis/page.tsx
git commit -m "feat(jarvis): home screen with clock, progress, next tasks and focus tile"
```

---

### Task 8: Auto-refresh and offline badge

**Files:**
- Create: `src/components/jarvis/AutoRefresh.tsx`
- Modify: `src/components/jarvis/JarvisShell.tsx` (mount `<AutoRefresh timezone={timezone} />`)
- Test: `src/components/jarvis/AutoRefresh.test.tsx`

**Interfaces:**
- Consumes: `msUntilNextLocalMidnight` (Task 1)
- Produces: `<AutoRefresh timezone: string />`, which calls `router.refresh()`:
  - every 5 minutes
  - when the page becomes visible again
  - at local midnight
  - every 30 seconds while offline, until back online

  While offline it shows an "Offline" badge.

- [ ] **Step 1: Write the failing test**

`src/components/jarvis/AutoRefresh.test.tsx`:
```tsx
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AutoRefresh } from './AutoRefresh'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(Date.parse('2026-11-27T12:00:00.000Z'))
  refresh.mockReset()
  setOnline(true)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('AutoRefresh', () => {
  it('refreshes every five minutes', () => {
    render(<AutoRefresh timezone="UTC" />)
    act(() => {
      vi.advanceTimersByTime(5 * 60_000)
    })
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('refreshes at local midnight', () => {
    render(<AutoRefresh timezone="UTC" />)
    act(() => {
      vi.advanceTimersByTime(12 * 60 * 60_000 + 1000)
    })
    // 144 five-minute ticks plus the midnight refresh.
    expect(refresh).toHaveBeenCalledTimes(145)
  })

  it('shows Offline and refreshes once back online', () => {
    render(<AutoRefresh timezone="UTC" />)
    setOnline(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByText('Offline')).toBeTruthy()
    setOnline(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.queryByText('Offline')).toBeNull()
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest run src/components/jarvis/AutoRefresh.test.tsx`
Expected: FAIL. `./AutoRefresh` cannot be resolved.

- [ ] **Step 3: Implement**

`src/components/jarvis/AutoRefresh.tsx`:
```tsx
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { WifiOff } from 'lucide-react'
import { msUntilNextLocalMidnight } from '@/lib/jarvis/day'

const REFRESH_MS = 5 * 60_000
const OFFLINE_RETRY_MS = 30_000

export function AutoRefresh({ timezone }: { timezone: string }) {
  const router = useRouter()
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    const refresh = () => router.refresh()
    const interval = window.setInterval(refresh, REFRESH_MS)

    let midnight = window.setTimeout(function atMidnight() {
      refresh()
      midnight = window.setTimeout(atMidnight, msUntilNextLocalMidnight(Date.now(), timezone) + 1000)
    }, msUntilNextLocalMidnight(Date.now(), timezone) + 1000)

    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    let retry: number | undefined
    const onOffline = () => {
      setOffline(true)
      window.clearInterval(retry)
      retry = window.setInterval(() => {
        if (navigator.onLine) refresh()
      }, OFFLINE_RETRY_MS)
    }
    const onOnline = () => {
      setOffline(false)
      window.clearInterval(retry)
      refresh()
    }

    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
    return () => {
      window.clearInterval(interval)
      window.clearTimeout(midnight)
      window.clearInterval(retry)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
    }
  }, [router, timezone])

  if (!offline) return null
  return (
    <div role="status" className="absolute right-4 top-4 z-20 flex items-center gap-2 rounded-full border border-[var(--jv-warn)]/60 bg-black/60 px-4 py-2 text-[var(--jv-warn)]">
      <WifiOff className="size-5" aria-hidden="true" /> Offline
    </div>
  )
}
```

The midnight test counts both timers: 12 hours = 144 intervals plus the midnight timeout at +1 s, so 145 calls. If the count differs because of the `+1000` margin, fix the assertion to the computed value and keep the intent: exactly one extra refresh at midnight.

In `src/components/jarvis/JarvisShell.tsx`:
- import `AutoRefresh`
- destructure `timezone`
- render `<AutoRefresh timezone={timezone} />` inside the canvas div, after `<Toaster />`

- [ ] **Step 4: Run the tests, lint and build**

Run: `npx vitest run src/components/jarvis`
Expected: PASS.

Run: `npm run lint && npm run build`
Expected: success.

- [ ] **Step 5: Commit**

```bash
git add src/components/jarvis/AutoRefresh.tsx src/components/jarvis/AutoRefresh.test.tsx src/components/jarvis/JarvisShell.tsx
git commit -m "feat(jarvis): refresh every five minutes, at midnight and after reconnecting"
```

---

### Task 9: Background photos and credits

**Files:**
- Create: `public/jarvis/backgrounds/01.jpg` … `08.jpg`
- Modify: `src/lib/jarvis/backgrounds.ts` (real `alt`/`credit`), `THIRD_PARTY_NOTICES.md`

**Interfaces:**
- Consumes: `JARVIS_BACKGROUNDS` (Task 1)
- Produces: 8 bundled images

- [ ] **Step 1: Propose the photos and get approval**

Pick 8 photos from Unsplash (Unsplash License: free use, no attribution required, credit given anyway). Themes: night skylines, mountain ridges at dusk, starfields/aurora, futuristic architecture. Each needs a dark left third for the text.

**Ask the user to approve the list before downloading anything.** List the photographer, the Unsplash photo URL and the download size for each.

- [ ] **Step 2: Download and resize**

After approval, download each photo with the `w=1600&q=80&fm=jpg` parameters (about 200–400 KB) to `public/jarvis/backgrounds/NN.jpg`. `next/image` serves AVIF/WebP at 1024 px from these.

Check the file sizes:

Run: `ls -la public/jarvis/backgrounds`
Expected: 8 files, each under 500 KB.

- [ ] **Step 3: Fill in alt texts and credits**

In `src/lib/jarvis/backgrounds.ts`, replace each `alt` with a short German description, such as "Skyline bei Nacht mit Lichtern". Replace each `credit` with `Fotograf:in / Unsplash`.

Append to `THIRD_PARTY_NOTICES.md` a section "JARVIS background photos (Unsplash License)" with one line per file: `NN.jpg — <photographer> — <unsplash URL>`.

- [ ] **Step 4: Verify**

Run: `npx vitest run src/lib/jarvis/backgrounds.test.ts && npm run build`
Expected: PASS and build success.

- [ ] **Step 5: Commit**

```bash
git add public/jarvis src/lib/jarvis/backgrounds.ts THIRD_PARTY_NOTICES.md
git commit -m "feat(jarvis): add eight curated background photos with credits"
```

---

### Task 10: Documentation and final verification

**Files:**
- Create: `docs/features/jarvis.md`
- Modify:
  - `docs/routes.md`
  - `docs/reference/repository-map.md`
  - `docs/operations/testing.md`
  - `docs/reference/known-limitations.md`

- [ ] **Step 1: Write `docs/features/jarvis.md`**

Follow the style rules in `docs/reference/maintenance.md` (behaviour that exists, repository-relative paths). It covers:
- **Purpose:** the kiosk dashboard for the 1024×600 panel.
- **Screens and what each one shows:**
  - `src/app/jarvis/page.tsx`
  - `focus/page.tsx`
  - `tasks/page.tsx`
  - `automations/page.tsx`
  - `assistant/page.tsx`
- **Data:**
  - `loadJarvisSnapshot` in `src/lib/jarvis/data.ts` and the request cache in `src/lib/jarvis/server.ts`
  - "today" in `profiles.timezone`, with UTC day bounds from `src/lib/jarvis/day.ts`
  - progress = completed today ÷ (completed today + open due today/overdue)
- **Check-off:** `completeTaskWithReward`, 5 XP once, 5-second undo via `toggleTask(false)`, XP and settled bets stay.
- **Focus:**
  - existing RPCs, 1–240 minutes, default 90, presets, 1–3 linked tasks
  - auto-finish at zero and on load of an expired session
  - clock offset from `serverNow`
  - no pause
- **Refresh:** every 5 minutes, on visibility, at local midnight, offline badge with a 30 s retry.
- **Theme:** tokens in `src/app/jarvis/jarvis.css` under `[data-jarvis-theme]`. A new theme is a new block.
- **Backgrounds:** `src/lib/jarvis/backgrounds.ts`, one per day.
- **Kiosk:** open `/jarvis` on the production domain, sign in once (the session persists). The browser floor is Chromium 116.

- [ ] **Step 2: Update the other docs**

- `docs/routes.md`: rows for `/jarvis`, `/jarvis/focus`, `/jarvis/tasks`, `/jarvis/automations`, `/jarvis/assistant` (authenticated, own layout without `AppShell`).
- `docs/reference/repository-map.md`: `src/app/jarvis/`, `src/components/jarvis/`, `src/lib/jarvis/`, `public/jarvis/`.
- `docs/operations/testing.md`: the new test files under `src/lib/jarvis/` and `src/components/jarvis/`.
- `docs/reference/known-limitations.md`:
  - JARVIS has no focus pause
  - the Tasks list shows at most 50 open tasks
  - LifeQuest's dashboard counts "completed today" from UTC midnight, while JARVIS uses the profile timezone, so the two can differ by the UTC offset around midnight

- [ ] **Step 3: Full verification**

Run: `npm run lint && npm test && npm run build`
Expected: all succeed. Report the test count from the Vitest summary.

- [ ] **Step 4: Manual check at 1024×600**

1. Start the dev server in the browser pane (`npm run dev`, via `.claude/launch.json`), set the viewport to 1024×600 and open `/jarvis`.
2. The user signs in in the pane themselves.
3. Check each screen:
   - legible text
   - nothing clipped
   - navigation states correct
   - a check-off shows the toast with undo
   - a focus block starts and can be cancelled
4. Check the browser console for errors.

Report what was seen. Do not claim anything unchecked.

- [ ] **Step 5: Commit**

```bash
git add docs
git commit -m "docs(jarvis): document the JARVIS command center"
```

- [ ] **Step 6: Hand-off**

Summarise for the user and stop. Opening a PR to `staging`, deploying, and the test on the Pi (temporary Chromium window via SSH) each need their own approval.
