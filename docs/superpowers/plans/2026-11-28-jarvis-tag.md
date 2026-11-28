# JARVIS "Tag" (day plan and calendar) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Jetzt im Plan" panel to the JARVIS Home screen, a new "Tag" screen (Plan timeline and 7-day agenda), and merge Automationen and Assistent into one "Systeme" entry, so the rail keeps five entries.

**Architecture:**
- Pure modules `src/lib/jarvis/plan.ts` and `src/lib/jarvis/agenda.ts` turn LifeQuest data into display models.
- The existing per-request snapshot gains today's plan.
- A new request-cached `getJarvisDay()` loads plan, calendar and contact occasions, for `/jarvis/tag` only.
- Client components seed "now" from `serverNow` and tick once per minute.

**Tech Stack:** Next.js 16.2 (App Router, async `searchParams`), React 19, TypeScript, Tailwind v4, Supabase (`@supabase/ssr`), lucide-react, Vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-11-28-jarvis-tag-design.md`

## Global Constraints

- **Navigation:** five entries at 120 px: Home (`/jarvis`), Tag (`/jarvis/tag`), Fokus (`/jarvis/focus`), Aufgaben (`/jarvis/tasks`), Systeme (`/jarvis/systeme`).
- **Old routes:** `/jarvis/automations` and `/jarvis/assistant` redirect to `/jarvis/systeme`.
- **Tag tabs:** Plan (default) and Kalender, kept in the URL as `?ansicht=plan` or `?ansicht=kalender`. Any other value means plan.
- **Display only:** no editing, no check-off, no focus start from the Tag screen.
- **Agenda:** exactly 7 days, today to today + 6, in `profiles.timezone`.
  - Labels are "Heute", "Morgen", then "Mo, 30.11.". Today and tomorrow also carry "Sa, 28.11." as secondary text.
  - Order within a day: plan, then occasions, then tasks (open before done, then by title, German collation).
- **Occasion label:** kind word + " · " + event title. The kind words are Geburtstag (birthday), Jahrestag (anniversary), Gedenktag (memorial), Termin (custom).
- **Plan block edge cases:**
  - An end earlier than its start counts as "24:00".
  - An end equal to the start, or an unparsable time, drops the block.
  - The past / current / upcoming split reuses `splitPlanByTime` from `src/lib/dashboard-plan.ts`.
- **Failures:** a contact-occasions failure only sets `occasionsAvailable=false` (footer "Anlässe gerade nicht verfügbar"). Every other load failure throws, and `src/app/jarvis/error.tsx` handles it.
- **Time:** client "now" is seeded from `serverNow` and then re-rendered once per minute on the minute.
- **No database schema changes.** No new dependencies.
- **UI:** German copy. Existing `--jv-*` tokens only. Primary text ≥ 18 px, secondary captions 13–14 px, touch targets ≥ 56 px. No new animation. Must run on Chromium 116.
- **AGENTS.md:** extend components rather than copying them; document every change in `docs/`; read `node_modules/next/dist/docs/` for Next-specific APIs.
- **Lint gate:** `npx eslint` must be clean on touched files. `npm run lint` already fails on pre-existing files elsewhere.
- **Commits:** each commit message ends with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push.

---

## File structure

| File | Responsibility |
|---|---|
| `src/lib/jarvis/plan.ts` | `JarvisPlanBlock`, `toPlanBlocks`, `planNow`, `minutesNowInTimezone`, `formatMinutesLeft` |
| `src/lib/jarvis/agenda.ts` | `AgendaDay`, `AgendaEntry`, `shortDayLabel`, `buildAgenda` |
| `src/lib/jarvis/data.ts` | Snapshot gains `todayPlan` |
| `src/lib/jarvis/day-data.ts` | `JarvisDay`, `loadJarvisDay` |
| `src/lib/jarvis/server.ts` | + `getJarvisDay()` |
| `src/components/jarvis/NavRail.tsx` | Five entries incl. Tag and Systeme |
| `src/components/jarvis/ComingSoon.tsx` | Extract `ComingSoonPanel`, keep `ComingSoon` |
| `src/app/jarvis/systeme/page.tsx` | Both "Demnächst" panels |
| `src/app/jarvis/automations/page.tsx`, `src/app/jarvis/assistant/page.tsx` | Redirect to `/jarvis/systeme` |
| `src/components/jarvis/useLocalMinutes.ts` | Minutes since local midnight, seeded from `serverNow`, ticking per minute |
| `src/components/jarvis/PlanNowPanel.tsx` | Home panel (four states) + `PlanEmptyState` |
| `src/app/jarvis/page.tsx` | Mounts `PlanNowPanel` |
| `src/components/jarvis/TagTabs.tsx` | Link-based Plan / Kalender tabs |
| `src/components/jarvis/PlanTimeline.tsx` | Plan view |
| `src/components/jarvis/AgendaList.tsx` | Kalender view |
| `src/app/jarvis/tag/page.tsx` | Tag screen |
| `docs/...` | Feature, routes, testing, limitations |

---

### Task 1: Pure plan and agenda models

**Files:**
- Create: `src/lib/jarvis/plan.ts`, `src/lib/jarvis/agenda.ts`
- Test: `src/lib/jarvis/plan.test.ts`, `src/lib/jarvis/agenda.test.ts`

**Interfaces:**
- Consumes:
  - `minutesFromTime(time: string): number`, `splitPlanByTime<T extends PlanStatusBlock>(blocks, nowMinutes): { ordered; past; current; upcoming }` from `@/lib/dashboard-plan`
  - `DayPlanBlock` from `@/lib/types`
  - `addDays(dateKey: string, amount: number): string` from `@/lib/dates`
  - `CalendarPlan { plan_date: string; blocks: DayPlanBlock[] }`, `CalendarTask { id; title; due_date: string; is_completed: boolean; project_id }` from `@/lib/calendar/calendar-data`
  - `ContactOccurrence` (fields used: `id`, `title`, `kind: 'birthday'|'anniversary'|'memorial'|'custom'`, `occurrence_date`) from `@/lib/contacts/types`
- Produces:
  - `interface JarvisPlanBlock { id: string; startTime: string; endTime: string; title: string; taskId: string | null; taskCompleted?: boolean }`
  - `toPlanBlocks(raw: unknown): JarvisPlanBlock[]`
  - `interface PlanNow { ordered: JarvisPlanBlock[]; past: JarvisPlanBlock[]; current: JarvisPlanBlock | null; next: JarvisPlanBlock | null; minutesLeft: number | null; progress: number | null; finished: boolean }`
  - `planNow(blocks: JarvisPlanBlock[], nowMinutes: number): PlanNow`
  - `minutesNowInTimezone(nowMs: number, timezone: string): number`
  - `formatMinutesLeft(minutes: number): string`
  - `type AgendaEntry = { kind: 'plan'; id: string; label: string } | { kind: 'occasion'; id: string; label: string } | { kind: 'task'; id: string; label: string; done: boolean }`
  - `interface AgendaDay { date: string; label: string; secondary: string | null; entries: AgendaEntry[] }`
  - `shortDayLabel(date: string): string`
  - `buildAgenda(input: { today: string; plans: CalendarPlan[]; tasks: CalendarTask[]; occasions: ContactOccurrence[] }): AgendaDay[]`

- [ ] **Step 1: Write the failing tests**

`src/lib/jarvis/plan.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { formatMinutesLeft, minutesNowInTimezone, planNow, toPlanBlocks } from './plan'

const raw = [
  { id: 'b2', start_time: '10:30', end_time: '12:00', title: 'Mails', category: 'work' },
  { id: 'b1', start_time: '09:00', end_time: '10:30', title: 'Bericht', category: 'work', source_type: 'task', source_id: 't1' },
  { id: 'b3', start_time: '14:00', end_time: '15:00', title: 'Sport', category: 'health', source_type: 'habit', source_id: 'h1' },
]

describe('toPlanBlocks', () => {
  it('maps blocks and links only task sources', () => {
    const blocks = toPlanBlocks(raw)
    expect(blocks).toHaveLength(3)
    expect(blocks.find((b) => b.id === 'b1')).toEqual({
      id: 'b1', startTime: '09:00', endTime: '10:30', title: 'Bericht', taskId: 't1',
    })
    expect(blocks.find((b) => b.id === 'b3')?.taskId).toBeNull()
  })

  it('treats an end before the start as midnight and drops broken blocks', () => {
    const blocks = toPlanBlocks([
      { id: 'late', start_time: '23:00', end_time: '01:00', title: 'Nachtschicht' },
      { id: 'zero', start_time: '08:00', end_time: '08:00', title: 'Nichts' },
      { id: 'bad', start_time: '8 Uhr', end_time: '09:00', title: 'Kaputt' },
      'not a block',
    ])
    expect(blocks.map((b) => [b.id, b.endTime])).toEqual([['late', '24:00']])
  })

  it('returns an empty list for anything but an array', () => {
    expect(toPlanBlocks(null)).toEqual([])
    expect(toPlanBlocks({})).toEqual([])
  })
})

describe('planNow', () => {
  const blocks = toPlanBlocks(raw)

  it('finds the running block, its remaining time and the next block', () => {
    const now = planNow(blocks, 10 * 60) // 10:00
    expect(now.current?.id).toBe('b1')
    expect(now.next?.id).toBe('b2')
    expect(now.minutesLeft).toBe(30)
    expect(now.progress).toBeCloseTo(60 / 90)
    expect(now.finished).toBe(false)
  })

  it('reports the next block between blocks', () => {
    const now = planNow(blocks, 13 * 60) // 13:00
    expect(now.current).toBeNull()
    expect(now.next?.id).toBe('b3')
    expect(now.minutesLeft).toBeNull()
    expect(now.past.map((b) => b.id)).toEqual(['b1', 'b2'])
  })

  it('is finished after the last block', () => {
    const now = planNow(blocks, 16 * 60)
    expect(now.finished).toBe(true)
    expect(now.next).toBeNull()
  })

  it('is neither running nor finished without blocks', () => {
    expect(planNow([], 600)).toMatchObject({ current: null, next: null, finished: false, ordered: [] })
  })
})

describe('minutesNowInTimezone', () => {
  it('counts minutes since local midnight', () => {
    expect(minutesNowInTimezone(Date.parse('2026-11-28T09:15:00.000Z'), 'Europe/Berlin')).toBe(10 * 60 + 15)
    expect(minutesNowInTimezone(Date.parse('2026-11-28T23:30:00.000Z'), 'Europe/Berlin')).toBe(30)
  })
})

describe('formatMinutesLeft', () => {
  it('uses minutes below an hour and hours plus minutes above', () => {
    expect(formatMinutesLeft(35)).toBe('noch 35 Min')
    expect(formatMinutesLeft(80)).toBe('noch 1 Std 20 Min')
    expect(formatMinutesLeft(120)).toBe('noch 2 Std')
  })
})
```

`src/lib/jarvis/agenda.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import type { ContactOccurrence } from '@/lib/contacts/types'
import { buildAgenda, shortDayLabel } from './agenda'

const occ = (over: Partial<ContactOccurrence>): ContactOccurrence =>
  ({ id: 'o1', title: 'Anna', kind: 'birthday', occurrence_date: '2026-11-29', ...over }) as ContactOccurrence

describe('shortDayLabel', () => {
  it('formats German short weekday and date', () => {
    expect(shortDayLabel('2026-11-28')).toBe('Sa, 28.11.')
    expect(shortDayLabel('2026-11-30')).toBe('Mo, 30.11.')
  })
})

describe('buildAgenda', () => {
  const days = buildAgenda({
    today: '2026-11-28',
    plans: [
      {
        plan_date: '2026-11-28',
        blocks: [
          { id: 'a', start_time: '08:00', end_time: '09:00', title: 'A', category: 'work' },
          { id: 'b', start_time: '16:00', end_time: '18:00', title: 'B', category: 'work' },
        ] as never,
      },
    ],
    tasks: [
      { id: 't2', title: 'zahnarzt', due_date: '2026-11-28', is_completed: false, project_id: null },
      { id: 't1', title: 'Ärzte anrufen', due_date: '2026-11-28', is_completed: false, project_id: null },
      { id: 't3', title: 'Altes', due_date: '2026-11-28', is_completed: true, project_id: null },
      { id: 't4', title: 'Später', due_date: '2026-12-10', is_completed: false, project_id: null },
    ],
    occasions: [occ({}), occ({ id: 'o2', title: 'Hochzeitstag', kind: 'anniversary' }), occ({ id: 'o3', title: 'Team', kind: 'custom', occurrence_date: '2026-11-30' })],
  })

  it('always covers seven days with German labels', () => {
    expect(days.map((d) => d.date)).toEqual([
      '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04',
    ])
    expect(days[0]).toMatchObject({ label: 'Heute', secondary: 'Sa, 28.11.' })
    expect(days[1]).toMatchObject({ label: 'Morgen', secondary: 'So, 29.11.' })
    expect(days[2]).toMatchObject({ label: 'Mo, 30.11.', secondary: null })
  })

  it('orders plan, occasions, then open tasks before done ones', () => {
    expect(days[0].entries.map((e) => e.label)).toEqual([
      'Tagesplan · 2 Blöcke · 08:00–18:00',
      'Ärzte anrufen',
      'zahnarzt',
      'Altes',
    ])
    expect(days[0].entries[3]).toMatchObject({ kind: 'task', done: true })
  })

  it('labels occasions by kind and sorts them by title', () => {
    expect(days[1].entries.map((e) => e.label)).toEqual(['Geburtstag · Anna', 'Jahrestag · Hochzeitstag'])
    expect(days[2].entries.map((e) => e.label)).toEqual(['Termin · Team'])
  })

  it('leaves empty days empty and ignores entries outside the window', () => {
    expect(days[5].entries).toEqual([])
    expect(days.flatMap((d) => d.entries).some((e) => e.label === 'Später')).toBe(false)
  })

  it('uses the singular for one block', () => {
    const [day] = buildAgenda({
      today: '2026-11-28',
      plans: [{ plan_date: '2026-11-28', blocks: [{ id: 'a', start_time: '08:00', end_time: '09:00', title: 'A', category: 'work' }] as never }],
      tasks: [],
      occasions: [],
    })
    expect(day.entries[0].label).toBe('Tagesplan · 1 Block · 08:00–09:00')
  })
})
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `npx vitest run src/lib/jarvis/plan.test.ts src/lib/jarvis/agenda.test.ts`
Expected: FAIL, because `./plan` and `./agenda` cannot be resolved.

- [ ] **Step 3: Implement**

`src/lib/jarvis/plan.ts`:
```ts
import { minutesFromTime, splitPlanByTime } from '@/lib/dashboard-plan'
import type { DayPlanBlock } from '@/lib/types'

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

export function formatMinutesLeft(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes))
  if (safe < 60) return `noch ${safe} Min`
  const hours = Math.floor(safe / 60)
  const rest = safe % 60
  return rest === 0 ? `noch ${hours} Std` : `noch ${hours} Std ${rest} Min`
}
```

`src/lib/jarvis/agenda.ts`:
```ts
import { addDays } from '@/lib/dates'
import type { CalendarPlan, CalendarTask } from '@/lib/calendar/calendar-data'
import type { ContactOccurrence } from '@/lib/contacts/types'
import { toPlanBlocks } from './plan'

export type AgendaEntry =
  | { kind: 'plan'; id: string; label: string }
  | { kind: 'occasion'; id: string; label: string }
  | { kind: 'task'; id: string; label: string; done: boolean }

export interface AgendaDay {
  date: string
  /** "Heute", "Morgen" or "Mo, 30.11.". */
  label: string
  /** "Sa, 28.11." for today and tomorrow; null otherwise. */
  secondary: string | null
  entries: AgendaEntry[]
}

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const
const OCCASION_KIND: Record<string, string> = {
  birthday: 'Geburtstag',
  anniversary: 'Jahrestag',
  memorial: 'Gedenktag',
  custom: 'Termin',
}
const DAYS = 7

export function shortDayLabel(date: string): string {
  const [year, month, day] = date.split('-').map(Number)
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return `${WEEKDAYS[weekday]}, ${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}.`
}

export function buildAgenda(input: {
  today: string
  plans: CalendarPlan[]
  tasks: CalendarTask[]
  occasions: ContactOccurrence[]
}): AgendaDay[] {
  const collator = new Intl.Collator('de', { sensitivity: 'base' })
  return Array.from({ length: DAYS }, (_, offset) => {
    const date = addDays(input.today, offset)
    const entries: AgendaEntry[] = []

    const blocks = input.plans.filter((plan) => plan.plan_date === date).flatMap((plan) => toPlanBlocks(plan.blocks))
    if (blocks.length > 0) {
      const starts = blocks.map((b) => b.startTime).sort()
      const ends = blocks.map((b) => b.endTime).sort()
      entries.push({
        kind: 'plan',
        id: `plan-${date}`,
        label: `Tagesplan · ${blocks.length} ${blocks.length === 1 ? 'Block' : 'Blöcke'} · ${starts[0]}–${ends[ends.length - 1]}`,
      })
    }

    input.occasions
      .filter((occasion) => occasion.occurrence_date === date)
      .sort((a, b) => collator.compare(a.title, b.title))
      .forEach((occasion) =>
        entries.push({
          kind: 'occasion',
          id: `occasion-${occasion.id}-${date}`,
          label: `${OCCASION_KIND[occasion.kind] ?? 'Termin'} · ${occasion.title}`,
        }),
      )

    input.tasks
      .filter((task) => task.due_date === date)
      .sort((a, b) => Number(a.is_completed) - Number(b.is_completed) || collator.compare(a.title, b.title))
      .forEach((task) => entries.push({ kind: 'task', id: `task-${task.id}`, label: task.title, done: task.is_completed }))

    return {
      date,
      label: offset === 0 ? 'Heute' : offset === 1 ? 'Morgen' : shortDayLabel(date),
      secondary: offset < 2 ? shortDayLabel(date) : null,
      entries,
    }
  })
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npx vitest run src/lib/jarvis/plan.test.ts src/lib/jarvis/agenda.test.ts`
Expected: PASS. Then run `npx eslint src/lib/jarvis`, which must be clean.

- [ ] **Step 5: Commit**

```bash
git add src/lib/jarvis/plan.ts src/lib/jarvis/plan.test.ts src/lib/jarvis/agenda.ts src/lib/jarvis/agenda.test.ts
git commit -m "feat(jarvis): plan and agenda display models

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Loaders (snapshot plan + Tag day loader)

**Files:**
- Modify: `src/lib/jarvis/data.ts` (add the `day_plans` query and `todayPlan`), `src/lib/jarvis/server.ts` (add `getJarvisDay`)
- Create: `src/lib/jarvis/day-data.ts`
- Test: `src/lib/jarvis/data.test.ts` (extend), `src/lib/jarvis/day-data.test.ts`

**Interfaces:**
- Consumes:
  - `toPlanBlocks`, `JarvisPlanBlock`, `buildAgenda`, `AgendaDay` (Task 1)
  - `loadCalendarData(supabase, userId, start, end)` from `@/lib/calendar/calendar-data`
  - `loadContactOccurrences(client, start, end)` from `@/lib/contacts/data` (throws on RPC error)
  - `dateInTimezone`, `addDays` from `@/lib/dates`
- Produces:
  - `JarvisSnapshot.todayPlan: JarvisPlanBlock[]`
  - `interface JarvisDay { today: string; timezone: string; serverNow: number; plan: JarvisPlanBlock[]; agenda: AgendaDay[]; occasionsAvailable: boolean }`
  - `loadJarvisDay(supabase: SupabaseClient, userId: string, now?: Date): Promise<JarvisDay>`
  - `getJarvisDay(): Promise<JarvisDay>` (request-cached, redirects to `/login?next=/jarvis/tag` without a user)

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/jarvis/data.test.ts`, inside `describe('loadJarvisSnapshot', ...)`. It reuses that file's `fakeSupabase` and `NOW`:
```ts
  it("adds today's plan blocks from day_plans", async () => {
    const { client, calls } = fakeSupabase({
      profiles: { data: { username: null, timezone: 'Europe/Berlin' } },
      tasks: [{ data: [] }, { count: 0 }],
      xp_events: { data: [] },
      focus_sessions: { data: null },
      day_plans: { data: { blocks: [{ id: 'b1', start_time: '09:00', end_time: '10:00', title: 'Bericht', category: 'work' }] } },
    })
    const snapshot = await loadJarvisSnapshot(client, 'user-1', NOW)
    expect(snapshot.todayPlan).toEqual([{ id: 'b1', startTime: '09:00', endTime: '10:00', title: 'Bericht', taskId: null }])
    const plan = calls.find((c) => c.table === 'day_plans')!
    expect(plan.ops).toContainEqual(['eq', ['plan_date', '2026-11-27']])
    expect(plan.ops).toContainEqual(['eq', ['user_id', 'user-1']])
  })

  it('has an empty plan without a day_plans row', async () => {
    const { client } = fakeSupabase({
      profiles: { data: { username: null, timezone: 'UTC' } },
      tasks: [{ data: [] }, { count: 0 }],
      xp_events: { data: [] },
      focus_sessions: { data: null },
      day_plans: { data: null },
    })
    expect((await loadJarvisSnapshot(client, 'user-1', NOW)).todayPlan).toEqual([])
  })
```

`src/lib/jarvis/day-data.test.ts`:
```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadJarvisDay } from './day-data'

const mocks = vi.hoisted(() => ({ loadCalendarData: vi.fn(), loadContactOccurrences: vi.fn() }))
vi.mock('@/lib/calendar/calendar-data', () => ({ loadCalendarData: mocks.loadCalendarData }))
vi.mock('@/lib/contacts/data', () => ({ loadContactOccurrences: mocks.loadContactOccurrences }))

type Result = { data?: unknown; error?: unknown }

function fakeSupabase(results: Record<string, Result>) {
  const calls: { table: string; ops: [string, unknown[]][] }[] = []
  const client = {
    from(table: string) {
      const entry = { table, ops: [] as [string, unknown[]][] }
      calls.push(entry)
      const builder: Record<string, unknown> = {}
      for (const op of ['select', 'eq', 'in', 'maybeSingle']) {
        builder[op] = (...args: unknown[]) => {
          entry.ops.push([op, args])
          return builder
        }
      }
      builder.then = (resolve: (value: Result) => void) => resolve({ data: null, error: null, ...results[table] })
      return builder
    },
  }
  return { client: client as unknown as SupabaseClient, calls }
}

const NOW = new Date('2026-11-28T09:15:00.000Z') // Saturday, 10:15 in Berlin
const base = {
  profiles: { data: { timezone: 'Europe/Berlin' } },
  day_plans: {
    data: {
      blocks: [
        { id: 'b1', start_time: '09:00', end_time: '10:00', title: 'Bericht', category: 'work', source_type: 'task', source_id: 't1' },
        { id: 'b2', start_time: '11:00', end_time: '12:00', title: 'Lesen', category: 'learning' },
      ],
    },
  },
  tasks: { data: [{ id: 't1', is_completed: true }] },
}

beforeEach(() => {
  mocks.loadCalendarData.mockResolvedValue({ plans: [], tasks: [{ id: 't9', title: 'Steuer', due_date: '2026-11-30', is_completed: false, project_id: null }] })
  mocks.loadContactOccurrences.mockResolvedValue([{ id: 'o1', title: 'Anna', kind: 'birthday', occurrence_date: '2026-11-29' }])
})

describe('loadJarvisDay', () => {
  it('loads the plan with task status and a seven-day agenda', async () => {
    const { client, calls } = fakeSupabase(base)
    const day = await loadJarvisDay(client, 'user-1', NOW)

    expect(day.today).toBe('2026-11-28')
    expect(day.timezone).toBe('Europe/Berlin')
    expect(day.serverNow).toBe(NOW.getTime())
    expect(day.plan.map((b) => [b.id, b.taskCompleted])).toEqual([['b1', true], ['b2', undefined]])
    expect(mocks.loadCalendarData).toHaveBeenCalledWith(client, 'user-1', '2026-11-28', '2026-12-04')
    expect(mocks.loadContactOccurrences).toHaveBeenCalledWith(client, '2026-11-28', '2026-12-04')
    expect(day.agenda).toHaveLength(7)
    expect(day.agenda[1].entries[0].label).toBe('Geburtstag · Anna')
    expect(day.agenda[2].entries[0].label).toBe('Steuer')
    expect(day.occasionsAvailable).toBe(true)

    const tasks = calls.find((c) => c.table === 'tasks')!
    expect(tasks.ops).toContainEqual(['in', ['id', ['t1']]])
    expect(tasks.ops).toContainEqual(['eq', ['user_id', 'user-1']])
  })

  it('keeps the agenda when contact occasions fail', async () => {
    mocks.loadContactOccurrences.mockRejectedValue(new Error('rpc down'))
    const day = await loadJarvisDay(fakeSupabase(base).client, 'user-1', NOW)
    expect(day.occasionsAvailable).toBe(false)
    expect(day.agenda[2].entries[0].label).toBe('Steuer')
  })

  it('skips the task lookup when no block links a task', async () => {
    const { client, calls } = fakeSupabase({ ...base, day_plans: { data: null } })
    const day = await loadJarvisDay(client, 'user-1', NOW)
    expect(day.plan).toEqual([])
    expect(calls.some((c) => c.table === 'tasks')).toBe(false)
  })

  it('throws when the calendar fails', async () => {
    mocks.loadCalendarData.mockRejectedValue(new Error('Calendar tasks could not be loaded: boom'))
    await expect(loadJarvisDay(fakeSupabase(base).client, 'user-1', NOW)).rejects.toThrow('boom')
  })
})
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `npx vitest run src/lib/jarvis/data.test.ts src/lib/jarvis/day-data.test.ts`
Expected: FAIL, because `todayPlan` is undefined and `./day-data` cannot be resolved.

- [ ] **Step 3: Implement**

In `src/lib/jarvis/data.ts`:
- Add `import { toPlanBlocks, type JarvisPlanBlock } from './plan'`.
- Add the field to `JarvisSnapshot`:
  ```ts
  /** Today's day-plan blocks (profile timezone), for the Home "Jetzt im Plan" panel. */
  todayPlan: JarvisPlanBlock[]
  ```
- Add a fifth query to the `Promise.all`, rename the destructuring to `[openRes, completedRes, xpRes, focusRes, planRes]`, and include `planRes` in the error loop:
  ```ts
    supabase
      .from('day_plans')
      .select('blocks')
      .eq('user_id', userId)
      .eq('plan_date', today)
      .maybeSingle(),
  ```
- Return:
  ```ts
    todayPlan: toPlanBlocks((planRes.data as { blocks?: unknown } | null)?.blocks),
  ```

`src/lib/jarvis/day-data.ts`:
```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays, dateInTimezone } from '@/lib/dates'
import { loadCalendarData } from '@/lib/calendar/calendar-data'
import { loadContactOccurrences } from '@/lib/contacts/data'
import type { ContactOccurrence } from '@/lib/contacts/types'
import { buildAgenda, type AgendaDay } from './agenda'
import { toPlanBlocks, type JarvisPlanBlock } from './plan'

export interface JarvisDay {
  today: string
  timezone: string
  /** Server time of the load; seeds the client clock. */
  serverNow: number
  plan: JarvisPlanBlock[]
  agenda: AgendaDay[]
  /** False when contact occasions could not be loaded; the rest of the agenda still shows. */
  occasionsAvailable: boolean
}

const AGENDA_DAYS = 7

export async function loadJarvisDay(
  supabase: SupabaseClient,
  userId: string,
  now: Date = new Date(),
): Promise<JarvisDay> {
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('timezone')
    .eq('id', userId)
    .maybeSingle()
  if (profileError) throw profileError

  const timezone = (profile as { timezone?: string } | null)?.timezone || 'UTC'
  const today = dateInTimezone(now, timezone)
  const end = addDays(today, AGENDA_DAYS - 1)

  const [planRes, calendar, occasions] = await Promise.all([
    supabase.from('day_plans').select('blocks').eq('user_id', userId).eq('plan_date', today).maybeSingle(),
    loadCalendarData(supabase, userId, today, end),
    loadContactOccurrences(supabase, today, end).then(
      (value) => ({ available: true, value }),
      // Occasions are a nice-to-have on the kiosk: a failure must not blank the agenda.
      () => ({ available: false, value: [] as ContactOccurrence[] }),
    ),
  ])
  if (planRes.error) throw planRes.error

  let plan = toPlanBlocks((planRes.data as { blocks?: unknown } | null)?.blocks)
  const taskIds = [...new Set(plan.map((block) => block.taskId).filter((id): id is string => Boolean(id)))]
  if (taskIds.length > 0) {
    const { data, error } = await supabase.from('tasks').select('id, is_completed').eq('user_id', userId).in('id', taskIds)
    if (error) throw error
    const done = new Map(((data ?? []) as { id: string; is_completed: boolean }[]).map((row) => [row.id, row.is_completed === true]))
    plan = plan.map((block) => (block.taskId && done.has(block.taskId) ? { ...block, taskCompleted: done.get(block.taskId) } : block))
  }

  return {
    today,
    timezone,
    serverNow: now.getTime(),
    plan,
    agenda: buildAgenda({ today, plans: calendar.plans, tasks: calendar.tasks, occasions: occasions.value }),
    occasionsAvailable: occasions.available,
  }
}
```

In `src/lib/jarvis/server.ts`, add after `getJarvisContext`:
```ts
import { loadJarvisDay, type JarvisDay } from './day-data'

/** Day plan and seven-day agenda for /jarvis/tag; loaded only there. */
export const getJarvisDay = cache(async (): Promise<JarvisDay> => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/jarvis/tag')
  return loadJarvisDay(supabase, user.id)
})
```
Move the new import to the top with the other imports.

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npx vitest run src/lib/jarvis`
Expected: PASS, including the existing snapshot tests. Their fakes return `{ data: null }` for the unconfigured `day_plans`, so `todayPlan` is `[]`. Then run `npx eslint src/lib/jarvis`, which must be clean.

- [ ] **Step 5: Commit**

```bash
git add src/lib/jarvis/data.ts src/lib/jarvis/data.test.ts src/lib/jarvis/day-data.ts src/lib/jarvis/day-data.test.ts src/lib/jarvis/server.ts
git commit -m "feat(jarvis): load today's plan and the seven-day agenda

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Navigation and Systeme

**Files:**
- Modify: `src/components/jarvis/NavRail.tsx`, `src/components/jarvis/NavRail.test.tsx`, `src/components/jarvis/ComingSoon.tsx`, `src/app/jarvis/automations/page.tsx`, `src/app/jarvis/assistant/page.tsx`
- Create: `src/app/jarvis/systeme/page.tsx`, `src/app/jarvis/redirects.test.tsx`

**Interfaces:**
- Consumes: `Panel` from `./Panel`
- Produces:
  - `JARVIS_NAV` with five entries
  - `ComingSoonPanel({ title, description, className? })`
  - `ComingSoon({ title, description })`, with unchanged behaviour

- [ ] **Step 1: Write the failing tests**

In `src/components/jarvis/NavRail.test.tsx`:
- Replace the label loop in the first test with:
  ```ts
  it('lists the five screens in German', () => {
    render(<NavRail />)
    for (const label of ['Home', 'Tag', 'Fokus', 'Aufgaben', 'Systeme']) {
      expect(screen.getByRole('link', { name: label })).toBeTruthy()
    }
    expect(screen.getAllByRole('link')).toHaveLength(5)
  })
  ```
- Append:
  ```ts
  it('marks Tag and Systeme as current on their routes', () => {
    pathname.value = '/jarvis/tag'
    render(<NavRail />)
    expect(screen.getByRole('link', { name: 'Tag' }).getAttribute('aria-current')).toBe('page')
    cleanup()
    pathname.value = '/jarvis/systeme'
    render(<NavRail />)
    expect(screen.getByRole('link', { name: 'Systeme' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Systeme' }).getAttribute('href')).toBe('/jarvis/systeme')
  })
  ```

`src/app/jarvis/redirects.test.tsx`:
```tsx
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const redirect = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ redirect }))

afterEach(cleanup)

describe('JARVIS Systeme routes', () => {
  it('redirects the old Automationen and Assistent routes to Systeme', async () => {
    const automations = (await import('./automations/page')).default
    const assistant = (await import('./assistant/page')).default
    automations()
    assistant()
    expect(redirect).toHaveBeenNthCalledWith(1, '/jarvis/systeme')
    expect(redirect).toHaveBeenNthCalledWith(2, '/jarvis/systeme')
  })

  it('shows both coming-soon panels on Systeme', async () => {
    const Systeme = (await import('./systeme/page')).default
    render(<Systeme />)
    expect(screen.getByRole('heading', { name: 'Automationen' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Assistent' })).toBeTruthy()
    expect(screen.getAllByText('Demnächst')).toHaveLength(2)
  })
})
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `npx vitest run src/components/jarvis/NavRail.test.tsx src/app/jarvis/redirects.test.tsx`
Expected: FAIL. The rail has no Tag or Systeme entries, `./systeme/page` is missing, and the old pages render instead of redirecting.

- [ ] **Step 3: Implement**

`src/components/jarvis/NavRail.tsx`:
- Change the imports to `import { CalendarDays, CheckSquare, Cpu, Home, Timer, type LucideIcon } from 'lucide-react'`.
- Replace `JARVIS_NAV` with:
  ```ts
  export const JARVIS_NAV: { href: string; label: string; icon: LucideIcon }[] = [
    { href: '/jarvis', label: 'Home', icon: Home },
    { href: '/jarvis/tag', label: 'Tag', icon: CalendarDays },
    { href: '/jarvis/focus', label: 'Fokus', icon: Timer },
    { href: '/jarvis/tasks', label: 'Aufgaben', icon: CheckSquare },
    { href: '/jarvis/systeme', label: 'Systeme', icon: Cpu },
  ]
  ```
- Leave the rest unchanged (rows stay `h-[120px]`).

`src/components/jarvis/ComingSoon.tsx`:
```tsx
import { cn } from '@/lib/utils'
import { Panel } from './Panel'

/** One "Demnächst" card; used alone or side by side. */
export function ComingSoonPanel({ title, description, className }: { title: string; description: string; className?: string }) {
  return (
    <Panel className={cn('p-10 text-center', className)}>
      <p className="text-sm uppercase tracking-[0.3em] text-[var(--jv-accent)]">Demnächst</p>
      <h1 className="jv-display mt-3 text-4xl font-semibold">{title}</h1>
      <p className="mt-4 text-[var(--jv-muted)]">{description}</p>
    </Panel>
  )
}

export function ComingSoon({ title, description }: { title: string; description: string }) {
  return (
    <div className="jv-screen grid h-full place-items-center p-8">
      <ComingSoonPanel title={title} description={description} className="max-w-xl" />
    </div>
  )
}
```

`src/app/jarvis/systeme/page.tsx`:
```tsx
import { ComingSoonPanel } from '@/components/jarvis/ComingSoon'

export default function JarvisSystemePage() {
  return (
    <div className="jv-screen grid h-full grid-cols-2 items-center gap-6 p-8">
      <ComingSoonPanel title="Automationen" description="Hier steuerst du später deine n8n-Workflows direkt vom Dashboard." />
      <ComingSoonPanel title="Assistent" description="Dein KI-Assistent für Fragen, Planung und Notizen zieht hier bald ein." />
    </div>
  )
}
```

`src/app/jarvis/automations/page.tsx`:
```tsx
import { redirect } from 'next/navigation'

export default function AutomationsPage() {
  redirect('/jarvis/systeme')
}
```

`src/app/jarvis/assistant/page.tsx`:
```tsx
import { redirect } from 'next/navigation'

export default function AssistantPage() {
  redirect('/jarvis/systeme')
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npx vitest run src/components/jarvis/NavRail.test.tsx src/app/jarvis/redirects.test.tsx`
Expected: PASS. Then run `npx eslint src/components/jarvis src/app/jarvis`, which must be clean.

- [ ] **Step 5: Commit**

```bash
git add src/components/jarvis/NavRail.tsx src/components/jarvis/NavRail.test.tsx src/components/jarvis/ComingSoon.tsx src/app/jarvis/systeme src/app/jarvis/automations/page.tsx src/app/jarvis/assistant/page.tsx src/app/jarvis/redirects.test.tsx
git commit -m "feat(jarvis): Tag and Systeme in a five-entry rail

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Home "Jetzt im Plan" panel

**Files:**
- Create: `src/components/jarvis/useLocalMinutes.ts`, `src/components/jarvis/PlanNowPanel.tsx`
- Modify: `src/app/jarvis/page.tsx`
- Test: `src/components/jarvis/PlanNowPanel.test.tsx`

**Interfaces:**
- Consumes:
  - `JarvisPlanBlock`, `planNow`, `minutesNowInTimezone`, `formatMinutesLeft` (Task 1)
  - `JarvisSnapshot.todayPlan`, `timezone`, `serverNow` (Task 2)
  - `msUntilNextMinute(nowMs)` from `@/lib/jarvis/time`
  - `Panel`
- Produces:
  - `useLocalMinutes(timezone: string, serverNow: number): number`
  - `<PlanNowPanel blocks: JarvisPlanBlock[]; timezone: string; serverNow: number />`
  - `<PlanEmptyState />`

- [ ] **Step 1: Write the failing test**

`src/components/jarvis/PlanNowPanel.test.tsx`:
```tsx
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { JarvisPlanBlock } from '@/lib/jarvis/plan'
import { PlanNowPanel } from './PlanNowPanel'

const blocks: JarvisPlanBlock[] = [
  { id: 'b1', startTime: '09:00', endTime: '10:30', title: 'Bericht schreiben', taskId: null },
  { id: 'b2', startTime: '10:30', endTime: '11:00', title: 'Mails beantworten', taskId: null },
]
// 10:00 in UTC
const AT_10 = Date.parse('2026-11-28T10:00:00.000Z')

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function renderAt(ms: number, plan = blocks) {
  vi.setSystemTime(ms)
  return render(<PlanNowPanel blocks={plan} timezone="UTC" serverNow={ms} />)
}

describe('PlanNowPanel', () => {
  it('shows the running block, the time left and what comes next', () => {
    renderAt(AT_10)
    expect(screen.getByText('09:00–10:30')).toBeTruthy()
    expect(screen.getByText('Bericht schreiben')).toBeTruthy()
    expect(screen.getByText('noch 30 Min')).toBeTruthy()
    expect(screen.getByText('Danach: 10:30 Mails beantworten')).toBeTruthy()
    expect(screen.getByRole('link').getAttribute('href')).toBe('/jarvis/tag')
  })

  it('announces the next block between blocks', () => {
    renderAt(Date.parse('2026-11-28T08:00:00.000Z'))
    expect(screen.getByText('Als Nächstes um 09:00')).toBeTruthy()
    expect(screen.getByText('Bericht schreiben')).toBeTruthy()
  })

  it('reports a finished plan', () => {
    renderAt(Date.parse('2026-11-28T12:00:00.000Z'))
    expect(screen.getByText('Tagesplan erledigt')).toBeTruthy()
  })

  it('explains where to plan when there is no plan', () => {
    renderAt(AT_10, [])
    expect(screen.getByText('Kein Tagesplan für heute')).toBeTruthy()
    expect(screen.getByText('Lege ihn in LifeQuest unter „Plan“ an.')).toBeTruthy()
  })

  it('moves on with the clock', () => {
    renderAt(Date.parse('2026-11-28T10:29:30.000Z'))
    expect(screen.getByText('Bericht schreiben')).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    // The tick lands on 10:30:00: "Bericht" has ended, "Mails" (10:30–11:00) is running.
    expect(screen.getByText('Mails beantworten')).toBeTruthy()
    expect(screen.getByText('noch 30 Min')).toBeTruthy()
  })
})
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest run src/components/jarvis/PlanNowPanel.test.tsx`
Expected: FAIL, because `./PlanNowPanel` cannot be resolved.

- [ ] **Step 3: Implement**

`src/components/jarvis/useLocalMinutes.ts`:
```ts
'use client'

import { useEffect, useState } from 'react'
import { minutesNowInTimezone } from '@/lib/jarvis/plan'
import { msUntilNextMinute } from '@/lib/jarvis/time'

/**
 * Minutes since local midnight in `timezone`. The first render uses the
 * server's clock (SSR and hydration agree); afterwards the client clock,
 * re-rendering once per minute on the minute.
 */
export function useLocalMinutes(timezone: string, serverNow: number): number {
  const [now, setNow] = useState(serverNow)

  useEffect(() => {
    setNow(Date.now())
    let timer = window.setTimeout(function tick() {
      setNow(Date.now())
      timer = window.setTimeout(tick, msUntilNextMinute(Date.now()))
    }, msUntilNextMinute(Date.now()))
    return () => window.clearTimeout(timer)
  }, [])

  return minutesNowInTimezone(now, timezone)
}
```

`src/components/jarvis/PlanNowPanel.tsx`:
```tsx
'use client'

import Link from 'next/link'
import { formatMinutesLeft, planNow, type JarvisPlanBlock } from '@/lib/jarvis/plan'
import { Panel } from './Panel'
import { useLocalMinutes } from './useLocalMinutes'

const CAPTION = 'text-sm uppercase tracking-[0.2em] text-[var(--jv-muted)]'

export function PlanEmptyState() {
  return (
    <div>
      <p className="text-xl">Kein Tagesplan für heute</p>
      <p className="mt-1 text-sm text-[var(--jv-muted)]">Lege ihn in LifeQuest unter „Plan“ an.</p>
    </div>
  )
}

export function PlanNowPanel({
  blocks,
  timezone,
  serverNow,
}: {
  blocks: JarvisPlanBlock[]
  timezone: string
  serverNow: number
}) {
  const minutes = useLocalMinutes(timezone, serverNow)
  const now = planNow(blocks, minutes)

  let body: React.ReactNode
  if (blocks.length === 0) {
    body = <PlanEmptyState />
  } else if (now.current) {
    body = (
      <div>
        <p className={CAPTION}>Jetzt im Plan</p>
        <p className="jv-display mt-1 text-lg text-[var(--jv-accent)]">
          {now.current.startTime}–{now.current.endTime}
        </p>
        <p className="truncate text-xl font-medium">{now.current.title}</p>
        <div className="mt-2 flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--jv-edge)]">
            <div className="h-full rounded-full bg-[var(--jv-accent)]" style={{ width: `${Math.round((now.progress ?? 0) * 100)}%` }} />
          </div>
          <span className="text-sm text-[var(--jv-muted)]">{formatMinutesLeft(now.minutesLeft ?? 0)}</span>
        </div>
        {now.next && (
          <p className="mt-1 truncate text-sm text-[var(--jv-muted)]">
            Danach: {now.next.startTime} {now.next.title}
          </p>
        )}
      </div>
    )
  } else if (now.next) {
    body = (
      <div>
        <p className={CAPTION}>Jetzt im Plan</p>
        <p className="mt-1 text-lg">Als Nächstes um {now.next.startTime}</p>
        <p className="truncate text-xl font-medium">{now.next.title}</p>
      </div>
    )
  } else {
    body = (
      <div>
        <p className={CAPTION}>Jetzt im Plan</p>
        <p className="mt-1 text-xl">Tagesplan erledigt</p>
      </div>
    )
  }

  return (
    <Link href="/jarvis/tag" className="block active:scale-[0.99]">
      <Panel className="p-4">{body}</Panel>
    </Link>
  )
}
```

`src/app/jarvis/page.tsx`:
- Import `PlanNowPanel` from `@/components/jarvis/PlanNowPanel`.
- In the left column, change `<div className="flex flex-col justify-between">` to `<div className="flex min-h-0 flex-col justify-between gap-4">`.
- Insert between `<Clock ... />` and `<FocusTile ... />`:
  ```tsx
        <PlanNowPanel blocks={ctx.todayPlan} timezone={ctx.timezone} serverNow={ctx.serverNow} />
  ```

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npx vitest run src/components/jarvis`
Expected: PASS. Then run `npx eslint src/components/jarvis src/app/jarvis`, which must be clean.

- [ ] **Step 5: Commit**

```bash
git add src/components/jarvis/useLocalMinutes.ts src/components/jarvis/PlanNowPanel.tsx src/components/jarvis/PlanNowPanel.test.tsx src/app/jarvis/page.tsx
git commit -m "feat(jarvis): show what is on the plan right now on Home

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Tag screen (tabs, Plan timeline, Kalender agenda)

**Files:**
- Create: `src/components/jarvis/TagTabs.tsx`, `src/components/jarvis/PlanTimeline.tsx`, `src/components/jarvis/AgendaList.tsx`, `src/app/jarvis/tag/page.tsx`
- Test: `src/components/jarvis/PlanTimeline.test.tsx`, `src/components/jarvis/AgendaList.test.tsx`, `src/components/jarvis/TagTabs.test.tsx`

**Interfaces:**
- Consumes:
  - `planNow`, `formatMinutesLeft`, `JarvisPlanBlock` (Task 1)
  - `AgendaDay` (Task 1)
  - `getJarvisDay()` / `JarvisDay` (Task 2)
  - `useLocalMinutes`, `PlanEmptyState` (Task 4)
  - `Panel`
- Produces:
  - `<TagTabs active: 'plan' | 'kalender' />`
  - `<PlanTimeline blocks timezone serverNow />`
  - `<AgendaList days: AgendaDay[]; occasionsAvailable: boolean />`
  - page `/jarvis/tag`

- [ ] **Step 1: Write the failing tests**

`src/components/jarvis/TagTabs.test.tsx`:
```tsx
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { TagTabs } from './TagTabs'

afterEach(cleanup)

describe('TagTabs', () => {
  it('links both views and marks the active one', () => {
    render(<TagTabs active="kalender" />)
    const plan = screen.getByRole('link', { name: 'Plan' })
    const kalender = screen.getByRole('link', { name: 'Kalender' })
    expect(plan.getAttribute('href')).toBe('/jarvis/tag?ansicht=plan')
    expect(kalender.getAttribute('href')).toBe('/jarvis/tag?ansicht=kalender')
    expect(kalender.getAttribute('aria-current')).toBe('page')
    expect(plan.getAttribute('aria-current')).toBeNull()
  })
})
```

`src/components/jarvis/PlanTimeline.test.tsx`:
```tsx
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { JarvisPlanBlock } from '@/lib/jarvis/plan'
import { PlanTimeline } from './PlanTimeline'

const scrollIntoView = vi.fn()
const blocks: JarvisPlanBlock[] = [
  { id: 'b1', startTime: '08:00', endTime: '09:00', title: 'Bericht', taskId: 't1', taskCompleted: true },
  { id: 'b2', startTime: '09:00', endTime: '09:30', title: 'Anruf', taskId: 't2', taskCompleted: false },
  { id: 'b3', startTime: '10:00', endTime: '11:00', title: 'Lesen', taskId: null },
  { id: 'b4', startTime: '14:00', endTime: '15:00', title: 'Sport', taskId: null },
]
const AT_1030 = Date.parse('2026-11-28T10:30:00.000Z')

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(AT_1030)
  Element.prototype.scrollIntoView = scrollIntoView
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  scrollIntoView.mockReset()
})

describe('PlanTimeline', () => {
  it('shows past, current and upcoming blocks', () => {
    render(<PlanTimeline blocks={blocks} timezone="UTC" serverNow={AT_1030} />)
    const rows = screen.getAllByRole('listitem')
    expect(rows).toHaveLength(4)
    expect(within(rows[0]).getByText('erledigt')).toBeTruthy()
    expect(within(rows[1]).getByText('offen')).toBeTruthy()
    expect(rows[2].getAttribute('aria-current')).toBe('time')
    expect(within(rows[2]).getByText('noch 30 Min')).toBeTruthy()
    expect(rows[3].getAttribute('aria-current')).toBeNull()
  })

  it('scrolls the current block into view', () => {
    render(<PlanTimeline blocks={blocks} timezone="UTC" serverNow={AT_1030} />)
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
  })

  it('shows the empty state without blocks', () => {
    render(<PlanTimeline blocks={[]} timezone="UTC" serverNow={AT_1030} />)
    expect(screen.getByText('Kein Tagesplan für heute')).toBeTruthy()
  })
})
```

`src/components/jarvis/AgendaList.test.tsx`:
```tsx
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { AgendaDay } from '@/lib/jarvis/agenda'
import { AgendaList } from './AgendaList'

afterEach(cleanup)

const days: AgendaDay[] = [
  {
    date: '2026-11-28',
    label: 'Heute',
    secondary: 'Sa, 28.11.',
    entries: [
      { kind: 'plan', id: 'p', label: 'Tagesplan · 2 Blöcke · 08:00–18:00' },
      { kind: 'occasion', id: 'o', label: 'Geburtstag · Anna' },
      { kind: 'task', id: 't1', label: 'Steuer', done: false },
      { kind: 'task', id: 't2', label: 'Altes', done: true },
    ],
  },
  { date: '2026-11-29', label: 'Morgen', secondary: 'So, 29.11.', entries: [] },
]

describe('AgendaList', () => {
  it('groups entries under day headings', () => {
    render(<AgendaList days={days} occasionsAvailable />)
    expect(screen.getByRole('heading', { name: 'Heute · Sa, 28.11.' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Morgen · So, 29.11.' })).toBeTruthy()
    expect(screen.getByText('Geburtstag · Anna')).toBeTruthy()
    expect(screen.getByText('Altes').closest('li')?.getAttribute('data-done')).toBe('true')
  })

  it('marks empty days and missing occasions', () => {
    render(<AgendaList days={days} occasionsAvailable={false} />)
    expect(screen.getByText('Nichts geplant')).toBeTruthy()
    expect(screen.getByText('Anlässe gerade nicht verfügbar')).toBeTruthy()
  })
})
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `npx vitest run src/components/jarvis/TagTabs.test.tsx src/components/jarvis/PlanTimeline.test.tsx src/components/jarvis/AgendaList.test.tsx`
Expected: FAIL, because the modules cannot be resolved.

- [ ] **Step 3: Implement**

`src/components/jarvis/TagTabs.tsx`:
```tsx
import Link from 'next/link'
import { cn } from '@/lib/utils'

const VIEWS = [
  { key: 'plan', label: 'Plan' },
  { key: 'kalender', label: 'Kalender' },
] as const

/** Link tabs: the view lives in the URL, so it survives router.refresh(). */
export function TagTabs({ active }: { active: 'plan' | 'kalender' }) {
  return (
    <nav aria-label="Tag-Ansicht" className="flex gap-2 rounded-xl bg-[var(--jv-bg)] p-1">
      {VIEWS.map(({ key, label }) => (
        <Link
          key={key}
          href={`/jarvis/tag?ansicht=${key}`}
          aria-current={active === key ? 'page' : undefined}
          className={cn(
            'flex h-14 flex-1 items-center justify-center rounded-lg text-lg font-medium',
            active === key ? 'bg-[var(--jv-accent)]/15 text-[var(--jv-accent)]' : 'text-[var(--jv-muted)]',
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}
```

`src/components/jarvis/PlanTimeline.tsx`:
```tsx
'use client'

import { useEffect, useRef } from 'react'
import { Check } from 'lucide-react'
import { formatMinutesLeft, planNow, type JarvisPlanBlock } from '@/lib/jarvis/plan'
import { cn } from '@/lib/utils'
import { PlanEmptyState } from './PlanNowPanel'
import { useLocalMinutes } from './useLocalMinutes'

export function PlanTimeline({
  blocks,
  timezone,
  serverNow,
}: {
  blocks: JarvisPlanBlock[]
  timezone: string
  serverNow: number
}) {
  const minutes = useLocalMinutes(timezone, serverNow)
  const now = planNow(blocks, minutes)
  const currentRef = useRef<HTMLLIElement | null>(null)
  const currentId = now.current?.id ?? null

  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ block: 'center' })
  }, [currentId])

  if (blocks.length === 0) return <div className="grid h-full place-items-center"><PlanEmptyState /></div>

  const pastIds = new Set(now.past.map((b) => b.id))
  return (
    <ul className="h-full overflow-y-auto">
      {now.ordered.map((block) => {
        const isCurrent = block.id === currentId
        const isPast = pastIds.has(block.id)
        return (
          <li
            key={block.id}
            ref={isCurrent ? currentRef : undefined}
            aria-current={isCurrent ? 'time' : undefined}
            className={cn(
              'flex min-h-16 items-center gap-4 border-b border-[var(--jv-edge)] px-3 py-2',
              isPast && 'opacity-50',
              isCurrent && 'rounded-xl border border-[var(--jv-accent)] bg-[var(--jv-accent)]/10',
            )}
          >
            <span className="jv-display w-32 shrink-0 text-lg">
              {block.startTime}–{block.endTime}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg">{block.title}</p>
              {isCurrent && now.progress !== null && (
                <div className="mt-1 flex items-center gap-3">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--jv-edge)]">
                    <div className="h-full rounded-full bg-[var(--jv-accent)]" style={{ width: `${Math.round(now.progress * 100)}%` }} />
                  </div>
                  <span className="text-sm text-[var(--jv-muted)]">{formatMinutesLeft(now.minutesLeft ?? 0)}</span>
                </div>
              )}
            </div>
            {isPast && block.taskId && block.taskCompleted === true && (
              <span className="flex items-center gap-1 text-sm text-[var(--jv-accent)]">
                <Check className="size-4" aria-hidden="true" />
                erledigt
              </span>
            )}
            {isPast && block.taskId && block.taskCompleted === false && <span className="text-sm text-[var(--jv-warn)]">offen</span>}
          </li>
        )
      })}
    </ul>
  )
}
```

`src/components/jarvis/AgendaList.tsx`:
```tsx
import { CalendarClock, CheckSquare, Gift, Square } from 'lucide-react'
import type { AgendaDay, AgendaEntry } from '@/lib/jarvis/agenda'
import { cn } from '@/lib/utils'

function EntryIcon({ entry }: { entry: AgendaEntry }) {
  const className = 'size-6 shrink-0 text-[var(--jv-accent)]'
  if (entry.kind === 'plan') return <CalendarClock className={className} aria-hidden="true" />
  if (entry.kind === 'occasion') return <Gift className={className} aria-hidden="true" />
  return entry.done ? <CheckSquare className={className} aria-hidden="true" /> : <Square className={className} aria-hidden="true" />
}

export function AgendaList({ days, occasionsAvailable }: { days: AgendaDay[]; occasionsAvailable: boolean }) {
  return (
    <div className="h-full overflow-y-auto pr-1">
      {days.map((day) => (
        <section key={day.date} className="mb-4">
          <h2 className="jv-display mb-1 text-xl font-semibold">
            {day.secondary ? `${day.label} · ${day.secondary}` : day.label}
          </h2>
          {day.entries.length === 0 ? (
            <p className="py-2 text-[var(--jv-muted)]">Nichts geplant</p>
          ) : (
            <ul>
              {day.entries.map((entry) => {
                const done = entry.kind === 'task' && entry.done
                return (
                  <li
                    key={entry.id}
                    data-done={done ? 'true' : undefined}
                    className={cn('flex min-h-14 items-center gap-3 border-b border-[var(--jv-edge)] py-2', done && 'opacity-50')}
                  >
                    <EntryIcon entry={entry} />
                    <span className={cn('truncate text-lg', done && 'line-through')}>{entry.label}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      ))}
      {!occasionsAvailable && <p className="mt-2 text-sm text-[var(--jv-muted)]">Anlässe gerade nicht verfügbar</p>}
    </div>
  )
}
```

`src/app/jarvis/tag/page.tsx` (check `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/page.md` for the async `searchParams` signature first):
```tsx
import { AgendaList } from '@/components/jarvis/AgendaList'
import { Panel } from '@/components/jarvis/Panel'
import { PlanTimeline } from '@/components/jarvis/PlanTimeline'
import { TagTabs } from '@/components/jarvis/TagTabs'
import { getJarvisDay } from '@/lib/jarvis/server'

export default async function JarvisTagPage({ searchParams }: { searchParams: Promise<{ ansicht?: string | string[] }> }) {
  const { ansicht } = await searchParams
  const view = ansicht === 'kalender' ? 'kalender' : 'plan'
  const day = await getJarvisDay()
  return (
    <div className="jv-screen flex h-full flex-col gap-4 p-6">
      <TagTabs active={view} />
      <Panel className="min-h-0 flex-1 overflow-hidden">
        {view === 'plan' ? (
          <PlanTimeline blocks={day.plan} timezone={day.timezone} serverNow={day.serverNow} />
        ) : (
          <AgendaList days={day.agenda} occasionsAvailable={day.occasionsAvailable} />
        )}
      </Panel>
    </div>
  )
}
```

- [ ] **Step 4: Run the tests, lint and build**

Run: `npx vitest run src/components/jarvis src/lib/jarvis src/app/jarvis`
Expected: PASS.

Run: `npx eslint src/components/jarvis src/app/jarvis src/lib/jarvis`
Expected: clean.

Run: `npm run build`
Expected: success, with `/jarvis/tag` and `/jarvis/systeme` listed as dynamic routes.

- [ ] **Step 5: Commit**

```bash
git add src/components/jarvis/TagTabs.tsx src/components/jarvis/TagTabs.test.tsx src/components/jarvis/PlanTimeline.tsx src/components/jarvis/PlanTimeline.test.tsx src/components/jarvis/AgendaList.tsx src/components/jarvis/AgendaList.test.tsx src/app/jarvis/tag
git commit -m "feat(jarvis): Tag screen with plan timeline and seven-day agenda

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Documentation and verification

**Files:**
- Modify:
  - `docs/features/jarvis.md`
  - `docs/routes.md`
  - `docs/operations/testing.md`
  - `docs/reference/known-limitations.md`
  - `docs/reference/repository-map.md`, only if it lists JARVIS files individually

- [ ] **Step 1: Update `docs/features/jarvis.md`**

Describe the behaviour that now exists, with repository-relative paths, following `docs/reference/maintenance.md`:
- **Navigation:** five entries (Home, Tag, Fokus, Aufgaben, Systeme), `src/components/jarvis/NavRail.tsx`.
- **Home panel "Jetzt im Plan":** `src/components/jarvis/PlanNowPanel.tsx`, its four states, the link to `/jarvis/tag`, data from `JarvisSnapshot.todayPlan`.
- **Tag screen:** `src/app/jarvis/tag/page.tsx`, tabs in `?ansicht`.
  - Plan view: `PlanTimeline.tsx`, display only, past / current / upcoming via `splitPlanByTime`, linked-task status, auto-scroll.
  - Kalender view: `AgendaList.tsx`, 7 days, entry kinds and order, occasion kind words, "Nichts geplant", the unavailable note.
- **Data:** `src/lib/jarvis/plan.ts`, `agenda.ts`, and `day-data.ts` (`loadJarvisDay` via `getJarvisDay()`, loaded only on `/jarvis/tag`; contact occasions tolerated to fail); the snapshot's `day_plans` query.
- **Time:** `useLocalMinutes.ts`, seeded from `serverNow`, ticking per minute.
- **Systeme:** `src/app/jarvis/systeme/page.tsx`, and that the old routes redirect.

- [ ] **Step 2: Update the other docs**

- `docs/routes.md`:
  - add rows for `/jarvis/tag` (with `?ansicht=plan|kalender`) and `/jarvis/systeme`
  - change the `/jarvis/automations` and `/jarvis/assistant` rows to "Redirects to `/jarvis/systeme`"
- `docs/operations/testing.md`: list the new test files (`plan`, `agenda`, `day-data`, `PlanNowPanel`, `PlanTimeline`, `AgendaList`, `TagTabs`, `redirects`) and the extended `data` and `NavRail` tests.
- `docs/reference/known-limitations.md`:
  - JARVIS shows no metrics
  - only LifeQuest calendar data (no Google, Outlook or ICS)
  - the Tag plan is read-only
  - contact occasions show the event title, not the contact's name
- `docs/reference/repository-map.md`: add the new files if the JARVIS section lists files individually.

- [ ] **Step 3: Full verification**

Run: `npm test`
Expected: all pass. Report the summary line.

Run: `npm run build`
Expected: success.

Run: `npx eslint $(git diff --name-only origin/master...HEAD -- '*.ts' '*.tsx')`
Expected: clean.

- [ ] **Step 4: Commit**

```bash
git add docs
git commit -m "docs(jarvis): document the Tag screen, Home plan panel and Systeme

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 5: Hand-off**

The controller does the manual 1024×600 check in the browser pane, signed in: Home panel, both Tag views, Systeme, and the redirects. Pushing, the PR and deployment each need the user's approval.
