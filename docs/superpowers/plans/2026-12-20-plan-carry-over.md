# Carry-over Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When planning a day, pre-fill the main focus from the previous evening's Evening Review answer and offer the previous day's still-open task priorities as one-tap suggestions.

**Architecture:**
- **`src/lib/carry-over.ts`** holds pure helpers plus one fail-safe reader (`fetchCarryOver`).
- **`TodayPlanScreen`** decides the source day after `plannerEntryFor`, reads the carry-over and passes it as a `carryOver` prop.
- **`TodayPlanner`** folds the focus into its initial metadata and hands the open tasks to `TodayPriorities`, which renders a hint and a chip row.
- **A migration** marks the Evening Review's focus field with `config.tomorrowFocus`.

**Tech Stack:** Next.js 16 App Router (server component screen), React 19 client components, Supabase JS, Postgres migration, Vitest and Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-20-plan-carry-over-design.md`

## Global Constraints

- **Workspace:** worktree `C:\Users\patri\Projekte\LifeQuest\lifequest-plan-carry-over`, branch `feat/plan-carry-over`, based on `feat/plan-tomorrow`. Windows, Git Bash available. Quote paths containing `(`, `)`, `[`, `]`.
- **Commits:** `git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit`. Every message ends with a blank line and exactly `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Use this trailer even if your environment names another model.
- **Field flag:** `template_fields.config.tomorrowFocus === true`, on `text` or `textarea` fields only.
- **Source day:**

| Case | Source day |
| --- | --- |
| `flow: 'tomorrow'` without `startAt` | `calendarToday` |
| `flow: 'today'` without `startAt` and without `planned_ahead_at` | `addDays(planDate, -1)` |
| Any `startAt: 'timeline'`, `flow: 'checkin'`, or `flow: 'today'` with `planned_ahead_at` | `null` (nothing read) |

- **Copy, verbatim:**
  - "From your Evening Review"
  - "Still open from today" (`source: 'today'`)
  - "Still open from yesterday" (`source: 'yesterday'`)
- **Carry-over content:**
  - Pre-filled focus: role `must_win`, `task_id: null`, `duration_minutes: 90`, only when the main focus is empty. A restored draft wins.
  - Open priorities: only `must_win` / `progress` outcomes with a `task_id` whose task is `is_completed = false` and `status <> 'cancelled'`.
  - A chip fills `must_win`, then `progress`, never `health`.
- **Failure handling:** any read error means no carry-over. Log only a fixed message, never user data.
- **Writes and scope:** nothing is written before the user saves. No new dependencies. Reuse `src/components/ui/*`.
- **Docs:** every change is documented in `docs/` in the same task. Never touch the "Last verified" line in `docs/README.md`.
- **Verify each task before committing:** `npx vitest run <task test files>`, `npx tsc --noEmit`, `npx eslint <changed ts/tsx files>`.

---

### Task 1: Carry-over helpers, reader and field flag

**Files:**
- Create: `src/lib/carry-over.ts`
- Create: `src/lib/carry-over.test.ts`
- Create: `supabase/migrations/20261220120000_evening_review_tomorrow_focus.sql`
- Docs: `docs/backend/data-model.md`, `docs/features/journal.md`, `docs/operations/testing.md`

**Interfaces (produced, used by Tasks 3 and 4):**

```ts
export const CARRIED_FOCUS_MINUTES = 90
export interface CarryOver { focus: string | null; openTasks: TodayPlannerTask[] }
export type CarryOverSource = 'today' | 'yesterday'
export function carryOverSourceDay(input: { flow: PlannerFlow; startAt: 'timeline' | undefined; planDate: string; calendarToday: string; plannedAhead: boolean }): string | null
export function tomorrowFocusField<T extends { id: string; field_type: string; config: unknown; sort_order?: number | null }>(fields: readonly T[]): T | null
export function openCarryOverTaskIds(metadata: TodayPlanMetadata | null): string[]
export function withCarriedFocus(metadata: TodayPlanMetadata, focus: string | null): TodayPlanMetadata
export function toPlannerTask(row: TaskRow, planDate: string): TodayPlannerTask   // TaskRow: { id; title; due_date: string | null; priority: 'low'|'medium'|'high'|null; estimate_minutes: number | null }
export async function fetchCarryOver(supabase: SupabaseClient, userId: string, input: { sourceDay: string; planDate: string; eveningReviewTemplateId: string | null }): Promise<CarryOver>
```

- [ ] **Step 1: Write the failing tests**

Create `src/lib/carry-over.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  CARRIED_FOCUS_MINUTES,
  carryOverSourceDay,
  fetchCarryOver,
  openCarryOverTaskIds,
  tomorrowFocusField,
  toPlannerTask,
  withCarriedFocus,
} from '@/lib/carry-over'
import { createDefaultTodayPlanMetadata, serializeTodayPlanNotes } from '@/lib/today-plan'

afterEach(() => vi.restoreAllMocks())

const outcome = (role: 'must_win' | 'progress' | 'health', title: string, task_id: string | null) => ({
  id: `o-${role}`, role, title, task_id, duration_minutes: 60,
})

describe('carryOverSourceDay', () => {
  const base = { planDate: '2026-12-21', calendarToday: '2026-12-20', plannedAhead: false }
  it('reads today when planning tomorrow, yesterday in the morning ritual', () => {
    expect(carryOverSourceDay({ ...base, flow: 'tomorrow', startAt: undefined })).toBe('2026-12-20')
    expect(carryOverSourceDay({ ...base, planDate: '2026-12-20', flow: 'today', startAt: undefined })).toBe('2026-12-19')
  })
  it('reads nothing for the editor, the check-in, or a ritual over a plan made ahead', () => {
    expect(carryOverSourceDay({ ...base, flow: 'tomorrow', startAt: 'timeline' })).toBeNull()
    expect(carryOverSourceDay({ ...base, flow: 'today', startAt: 'timeline' })).toBeNull()
    expect(carryOverSourceDay({ ...base, flow: 'checkin', startAt: undefined })).toBeNull()
    expect(carryOverSourceDay({ ...base, flow: 'today', startAt: undefined, plannedAhead: true })).toBeNull()
  })
})

describe('tomorrowFocusField', () => {
  it('takes the first flagged text or textarea field by sort order', () => {
    const fields = [
      { id: 'b', field_type: 'textarea', config: { tomorrowFocus: true }, sort_order: 5 },
      { id: 'a', field_type: 'text', config: { tomorrowFocus: true }, sort_order: 2 },
      { id: 'c', field_type: 'rating', config: { tomorrowFocus: true }, sort_order: 1 },
    ]
    expect(tomorrowFocusField(fields)?.id).toBe('a')
  })
  it('ignores unflagged fields, other types and odd configs', () => {
    expect(tomorrowFocusField([
      { id: 'a', field_type: 'text', config: {}, sort_order: 1 },
      { id: 'b', field_type: 'slider', config: { tomorrowFocus: true }, sort_order: 2 },
      { id: 'c', field_type: 'text', config: { tomorrowFocus: 'true' }, sort_order: 3 },
      { id: 'd', field_type: 'text', config: null, sort_order: 4 },
    ])).toBeNull()
  })
})

describe('openCarryOverTaskIds', () => {
  it('returns the task ids of the main focus and second task, in role order, once each', () => {
    const metadata = {
      ...createDefaultTodayPlanMetadata(),
      outcomes: [
        outcome('progress', 'Invoice', 'task-2'),
        outcome('health', 'Walk', 'task-3'),
        outcome('must_win', 'Brief', 'task-1'),
      ],
    }
    expect(openCarryOverTaskIds(metadata)).toEqual(['task-1', 'task-2'])
    expect(openCarryOverTaskIds({ ...metadata, outcomes: [outcome('must_win', 'A', 't'), outcome('progress', 'A again', 't')] })).toEqual(['t'])
  })
  it('leaves out text priorities, empty titles and a missing plan', () => {
    const metadata = { ...createDefaultTodayPlanMetadata(), outcomes: [outcome('must_win', 'Just text', null), outcome('progress', '  ', 'task-2')] }
    expect(openCarryOverTaskIds(metadata)).toEqual([])
    expect(openCarryOverTaskIds(null)).toEqual([])
  })
})

describe('withCarriedFocus', () => {
  it('fills an empty main focus with the focus as a text priority', () => {
    const result = withCarriedFocus(createDefaultTodayPlanMetadata(), '  Ship the release ')
    expect(result.outcomes).toEqual([
      { id: 'outcome-must_win', role: 'must_win', title: 'Ship the release', task_id: null, duration_minutes: CARRIED_FOCUS_MINUTES },
    ])
  })
  it('replaces a main focus with an empty title but keeps the other priorities', () => {
    const metadata = { ...createDefaultTodayPlanMetadata(), outcomes: [outcome('must_win', ' ', null), outcome('progress', 'Invoice', 'task-2')] }
    const result = withCarriedFocus(metadata, 'Ship')
    expect(result.outcomes.map((o) => [o.role, o.title])).toEqual([['progress', 'Invoice'], ['must_win', 'Ship']])
  })
  it('keeps a chosen main focus, and changes nothing without a focus', () => {
    const metadata = { ...createDefaultTodayPlanMetadata(), outcomes: [outcome('must_win', 'Brief', 'task-1')] }
    expect(withCarriedFocus(metadata, 'Ship')).toBe(metadata)
    const empty = createDefaultTodayPlanMetadata()
    expect(withCarriedFocus(empty, null)).toBe(empty)
    expect(withCarriedFocus(empty, '   ')).toBe(empty)
  })
})

describe('toPlannerTask', () => {
  it('maps a task row and flags it overdue against the planned day', () => {
    expect(toPlannerTask({ id: 't', title: 'Brief', due_date: '2026-12-20', priority: null, estimate_minutes: 45 }, '2026-12-21')).toEqual({
      id: 't', title: 'Brief', dueDate: '2026-12-20', priority: 'medium', isOverdue: true, estimateMinutes: 45,
    })
    expect(toPlannerTask({ id: 't', title: 'Brief', due_date: null, priority: 'high', estimate_minutes: null }, '2026-12-21').isOverdue).toBe(false)
  })
})

type Result = { data: unknown; error: unknown }
function fakeClient(tables: Record<string, Result>, calls: unknown[][] = []) {
  return {
    from: (table: string) => {
      const result = tables[table] ?? { data: null, error: null }
      const record = (method: string) => (...args: unknown[]) => { calls.push([table, method, ...args]); return builder }
      const builder = {
        select: record('select'), eq: record('eq'), in: record('in'), is: record('is'), neq: record('neq'),
        order: record('order'), limit: record('limit'),
        maybeSingle: async () => result,
        then: (resolve: (value: Result) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result).then(resolve, reject),
      }
      return builder
    },
  } as unknown as SupabaseClient
}

describe('fetchCarryOver', () => {
  const input = { sourceDay: '2026-12-20', planDate: '2026-12-21', eveningReviewTemplateId: 'tpl-evening' }
  const notes = serializeTodayPlanNotes({
    ...createDefaultTodayPlanMetadata(),
    outcomes: [outcome('must_win', 'Brief', 'task-1'), outcome('progress', 'Invoice', 'task-2')],
  })

  it('reads the focus from the source day\'s complete Evening Review and the still-open priority tasks', async () => {
    const calls: unknown[][] = []
    const client = fakeClient({
      template_fields: { data: [{ id: 'f-focus', field_type: 'text', config: { tomorrowFocus: true }, sort_order: 5 }], error: null },
      journal_entries: { data: { id: 'entry-1' }, error: null },
      journal_responses: { data: { value_text: '  Ship the release  ' }, error: null },
      day_plans: { data: { notes }, error: null },
      // The query filters out done and cancelled tasks; only task-2 is still open.
      tasks: { data: [{ id: 'task-2', title: 'Invoice', due_date: null, priority: 'low', estimate_minutes: 30 }], error: null },
    }, calls)

    const result = await fetchCarryOver(client, 'user-1', input)

    expect(result.focus).toBe('Ship the release')
    expect(result.openTasks.map((task) => task.id)).toEqual(['task-2'])
    expect(calls).toContainEqual(['template_fields', 'eq', 'template_id', 'tpl-evening'])
    expect(calls).toContainEqual(['journal_entries', 'eq', 'entry_date', '2026-12-20'])
    expect(calls).toContainEqual(['journal_entries', 'eq', 'is_complete', true])
    expect(calls).toContainEqual(['journal_entries', 'eq', 'user_id', 'user-1'])
    expect(calls).toContainEqual(['journal_responses', 'eq', 'field_id', 'f-focus'])
    expect(calls).toContainEqual(['day_plans', 'eq', 'plan_date', '2026-12-20'])
    expect(calls).toContainEqual(['tasks', 'in', 'id', ['task-1', 'task-2']])
    expect(calls).toContainEqual(['tasks', 'eq', 'is_completed', false])
    expect(calls).toContainEqual(['tasks', 'neq', 'status', 'cancelled'])
    expect(calls).toContainEqual(['tasks', 'eq', 'user_id', 'user-1'])
  })

  it('has no focus without a template, a flagged field, an entry or text', async () => {
    expect((await fetchCarryOver(fakeClient({}), 'u', { ...input, eveningReviewTemplateId: null })).focus).toBeNull()
    expect((await fetchCarryOver(fakeClient({ template_fields: { data: [{ id: 'f', field_type: 'text', config: {}, sort_order: 1 }], error: null } }), 'u', input)).focus).toBeNull()
    expect((await fetchCarryOver(fakeClient({
      template_fields: { data: [{ id: 'f', field_type: 'text', config: { tomorrowFocus: true }, sort_order: 1 }], error: null },
      journal_entries: { data: null, error: null },
    }), 'u', input)).focus).toBeNull()
    expect((await fetchCarryOver(fakeClient({
      template_fields: { data: [{ id: 'f', field_type: 'text', config: { tomorrowFocus: true }, sort_order: 1 }], error: null },
      journal_entries: { data: { id: 'e' }, error: null },
      journal_responses: { data: { value_text: '   ' }, error: null },
    }), 'u', input)).focus).toBeNull()
  })

  it('reads no tasks when the source day has no task priorities', async () => {
    const calls: unknown[][] = []
    const result = await fetchCarryOver(fakeClient({ day_plans: { data: null, error: null } }, calls), 'u', input)
    expect(result.openTasks).toEqual([])
    expect(calls.some((call) => call[0] === 'tasks')).toBe(false)
  })

  it('returns nothing and logs a fixed message when a read fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await fetchCarryOver(fakeClient({ day_plans: { data: null, error: { message: 'offline' } } }), 'u', input)
    expect(result).toEqual({ focus: null, openTasks: [] })
    expect(log).toHaveBeenCalledWith('Carry-over could not be loaded')
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/lib/carry-over.test.ts`
Expected: FAIL, because the module does not exist.

- [ ] **Step 3: Implement `src/lib/carry-over.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { PlannerFlow } from '@/components/planning/planner-steps'
import type { TodayPlannerTask } from '@/components/planning/TodayPlanner'
import { addDays } from '@/lib/dates'
import { parseTodayPlanNotes, type TodayPlanMetadata } from '@/lib/today-plan'

/**
 * Carry-over into a day's plan: the main focus the Evening Review named for
 * the next day, and the priorities whose task was left open. Read when the
 * planner opens; nothing is written before the user saves.
 */

/** The main focus default in the planner (OUTCOME_META.must_win). */
export const CARRIED_FOCUS_MINUTES = 90

export interface CarryOver {
  focus: string | null
  openTasks: TodayPlannerTask[]
}

/** Which day the carry-over came from, for the suggestions' label. */
export type CarryOverSource = 'today' | 'yesterday'

const EMPTY: CarryOver = { focus: null, openTasks: [] }

/**
 * The day to carry over from, or null when nothing is carried: the evening
 * flow carries today into tomorrow, the morning ritual without a plan made
 * the evening before carries yesterday into today. The editor and the
 * check-in already have a plan, so they get nothing.
 */
export function carryOverSourceDay({
  flow,
  startAt,
  planDate,
  calendarToday,
  plannedAhead,
}: {
  flow: PlannerFlow
  startAt: 'timeline' | undefined
  planDate: string
  calendarToday: string
  plannedAhead: boolean
}): string | null {
  if (startAt === 'timeline') return null
  if (flow === 'tomorrow') return calendarToday
  if (flow === 'today' && !plannedAhead) return addDays(planDate, -1)
  return null
}

/** The field whose answer names the next day's main focus: the first text or textarea field with `config.tomorrowFocus === true`. */
export function tomorrowFocusField<T extends { id: string; field_type: string; config: unknown; sort_order?: number | null }>(
  fields: readonly T[]
): T | null {
  const flagged = fields.filter(
    (field) =>
      (field.field_type === 'text' || field.field_type === 'textarea') &&
      typeof field.config === 'object' &&
      field.config !== null &&
      (field.config as Record<string, unknown>).tomorrowFocus === true
  )
  flagged.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  return flagged[0] ?? null
}

/** Task ids of a plan's main focus and second task, in that order and once each. Text priorities have no done state, so they are not carried. */
export function openCarryOverTaskIds(metadata: TodayPlanMetadata | null): string[] {
  if (!metadata) return []
  const ids: string[] = []
  for (const role of ['must_win', 'progress'] as const) {
    for (const outcome of metadata.outcomes) {
      if (outcome.role !== role || !outcome.title.trim() || !outcome.task_id) continue
      if (!ids.includes(outcome.task_id)) ids.push(outcome.task_id)
    }
  }
  return ids
}

/** The plan with `focus` as its main focus when it has none yet; otherwise the same plan. */
export function withCarriedFocus(metadata: TodayPlanMetadata, focus: string | null): TodayPlanMetadata {
  const title = focus?.trim() ?? ''
  if (!title) return metadata
  if (metadata.outcomes.some((outcome) => outcome.role === 'must_win' && outcome.title.trim())) return metadata
  return {
    ...metadata,
    outcomes: [
      ...metadata.outcomes.filter((outcome) => outcome.role !== 'must_win'),
      { id: 'outcome-must_win', role: 'must_win', title, task_id: null, duration_minutes: CARRIED_FOCUS_MINUTES },
    ],
  }
}

type TaskRow = {
  id: string
  title: string
  due_date: string | null
  priority: 'low' | 'medium' | 'high' | null
  estimate_minutes: number | null
}

/** A task row as the planner lists it, overdue against the planned day. */
export function toPlannerTask(row: TaskRow, planDate: string): TodayPlannerTask {
  return {
    id: row.id,
    title: row.title,
    dueDate: row.due_date,
    priority: row.priority ?? 'medium',
    isOverdue: row.due_date !== null && row.due_date < planDate,
    estimateMinutes: row.estimate_minutes,
  }
}

async function readFocus(
  supabase: SupabaseClient,
  userId: string,
  sourceDay: string,
  templateId: string | null
): Promise<string | null> {
  if (!templateId) return null
  const { data: fields, error: fieldsError } = await supabase
    .from('template_fields')
    .select('id,field_type,config,sort_order')
    .eq('template_id', templateId)
  if (fieldsError) throw fieldsError
  const field = tomorrowFocusField((fields ?? []) as Array<{ id: string; field_type: string; config: unknown; sort_order: number | null }>)
  if (!field) return null

  const { data: entry, error: entryError } = await supabase
    .from('journal_entries')
    .select('id')
    .eq('user_id', userId)
    .eq('template_id', templateId)
    .eq('entry_date', sourceDay)
    .eq('is_complete', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (entryError) throw entryError
  if (!entry) return null

  const { data: response, error: responseError } = await supabase
    .from('journal_responses')
    .select('value_text')
    .eq('entry_id', (entry as { id: string }).id)
    .eq('field_id', field.id)
    .maybeSingle()
  if (responseError) throw responseError
  const text = ((response as { value_text: string | null } | null)?.value_text ?? '').trim()
  return text || null
}

async function readOpenTasks(
  supabase: SupabaseClient,
  userId: string,
  sourceDay: string,
  planDate: string
): Promise<TodayPlannerTask[]> {
  const { data: plan, error: planError } = await supabase
    .from('day_plans')
    .select('notes')
    .eq('user_id', userId)
    .eq('plan_date', sourceDay)
    .maybeSingle()
  if (planError) throw planError
  const ids = openCarryOverTaskIds(parseTodayPlanNotes((plan as { notes: string | null } | null)?.notes ?? null).metadata)
  if (ids.length === 0) return []

  const { data: rows, error: tasksError } = await supabase
    .from('tasks')
    .select('id,title,due_date,priority,estimate_minutes')
    .eq('user_id', userId)
    .in('id', ids)
    .is('parent_task_id', null)
    .eq('is_completed', false)
    .neq('status', 'cancelled')
  if (tasksError) throw tasksError
  const byId = new Map(((rows ?? []) as TaskRow[]).map((row) => [row.id, row]))
  return ids.flatMap((id) => {
    const row = byId.get(id)
    return row ? [toPlannerTask(row, planDate)] : []
  })
}

/**
 * The carry-over from `sourceDay` into the plan for `planDate`. Never throws:
 * any failed read means no carry-over, and planning works as without it.
 */
export async function fetchCarryOver(
  supabase: SupabaseClient,
  userId: string,
  { sourceDay, planDate, eveningReviewTemplateId }: { sourceDay: string; planDate: string; eveningReviewTemplateId: string | null }
): Promise<CarryOver> {
  try {
    const [focus, openTasks] = await Promise.all([
      readFocus(supabase, userId, sourceDay, eveningReviewTemplateId),
      readOpenTasks(supabase, userId, sourceDay, planDate),
    ])
    return { focus, openTasks }
  } catch {
    console.error('Carry-over could not be loaded')
    return EMPTY
  }
}
```

The type-only imports from `planner-steps` and `TodayPlanner` keep this module free of client code at runtime. Check with `npx tsc --noEmit` that `import type` from a `"use client"` file compiles. It does elsewhere in this repo (`TodayPriorities.tsx` imports `type TodayPlannerTask` the same way).

- [ ] **Step 4: Write the migration**

Create `supabase/migrations/20261220120000_evening_review_tomorrow_focus.sql`:

```sql
-- Marks the Evening Review's "Tomorrow I will focus on..." field so the
-- planner can carry its answer into the next day's main focus
-- (config.tomorrowFocus, read by src/lib/carry-over.ts).
--
-- The Evening Review template was made by hand, so the field is found by the
-- template set in ritual_settings and by its label. Idempotent: a field that
-- already carries the flag is left alone, and nothing changes when there is
-- no such field.
update public.template_fields as field
set config = coalesce(field.config, '{}'::jsonb) || '{"tomorrowFocus": true}'::jsonb
from public.ritual_settings as setting
where setting.ritual = 'evening_review'
  and setting.template_id is not null
  and field.template_id = setting.template_id
  and field.field_type in ('text', 'textarea')
  and lower(trim(field.label)) like 'tomorrow i will focus on%'
  and coalesce(field.config ->> 'tomorrowFocus', 'false') <> 'true';
```

Before committing, check the column type of `template_fields.config` in an earlier migration (`grep -rn "template_fields" supabase/migrations | head`). If it is `json` rather than `jsonb`, cast: `coalesce(field.config::jsonb, '{}'::jsonb) || ...`, and report it.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/lib/carry-over.test.ts`
Expected: PASS.

- [ ] **Step 6: Document**

1. `docs/backend/data-model.md`: after the paragraph starting "`template_fields.config` is free-form jsonb per field type.", add:

```markdown
The key `tomorrowFocus: true` on a `text` or `textarea` field marks the answer that names the next day's main focus. The planner pre-fills it from the Evening Review template (`ritual_settings.evening_review`) through `src/lib/carry-over.ts`. Migration `20261220120000_evening_review_tomorrow_focus.sql` sets it on that template's "Tomorrow I will focus on..." field. It is idempotent and changes nothing where the field does not exist. There is no switch for it in the builder; the builder and the admin insight-defaults route keep it, because they save or merge the whole `config`.
```

   In the numbered migration list near the end of the same file, append an entry with the next number:

```markdown
N. Carry-over flag: `20261220120000_evening_review_tomorrow_focus.sql` sets `config.tomorrowFocus` on the Evening Review's focus field.
```

   Replace `N` with the next number in that list.

2. `docs/features/journal.md`: after the paragraph starting "In the field editor (`src/components/template-builder/field-config-editor.tsx`), `text`, `textarea` and `markdown` fields have an "Automatically mark as" select", add:

```markdown
A `text` or `textarea` field can also carry `config.tomorrowFocus: true`. The answer of such a field in the Evening Review then pre-fills the next day's main focus in the planner (see [Carry-over](./planning-tasks-habits.md#carry-over)). The flag is set by migration on the Evening Review's "Tomorrow I will focus on..." field and has no control in the builder.
```

3. `docs/operations/testing.md`, section "### Planning, tasks, and habits": add a bullet at the end of the list:

```markdown
- Carry-over: `src/lib/carry-over.test.ts` covers the source day for every planner entry, finding the `tomorrowFocus` field, the open task ids of the main focus and second task, pre-filling an empty main focus, the task mapping, and `fetchCarryOver`: the focus from the complete Evening Review, the still-open priority tasks, no focus without a template, field, entry or text, no task read without task priorities, and an empty result with a fixed log line when a read fails.
```

- [ ] **Step 7: Verify and commit**

Run:
- `npx vitest run src/lib/carry-over.test.ts`
- `npx tsc --noEmit`
- `npx eslint src/lib/carry-over.ts src/lib/carry-over.test.ts`

```bash
git add src/lib/carry-over.ts src/lib/carry-over.test.ts supabase/migrations/20261220120000_evening_review_tomorrow_focus.sql docs/backend/data-model.md docs/features/journal.md docs/operations/testing.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(planning): carry-over helpers and the Evening Review focus flag

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Hint and suggestion row in `TodayPriorities`

**Files:**
- Modify: `src/components/planning/TodayPriorities.tsx`
- Create: `src/components/planning/TodayPriorities.test.tsx`
- Docs: `docs/operations/testing.md`

**Interfaces:**
- Produces (used by Task 3): new optional props on `TodayPriorities`:
  - `focusHint?: boolean`: shows "From your Evening Review" under a filled main focus.
  - `carryOverTasks?: TodayPlannerTask[]`
  - `carryOverLabel?: string`
- A chip calls the existing `onSelectTask(role, task)`.

- [ ] **Step 1: Write the failing test**

Create `src/components/planning/TodayPriorities.test.tsx`:

```tsx
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TodayPriorities } from "@/components/planning/TodayPriorities";

afterEach(cleanup);

const brief = { id: "task-1", title: "Write launch brief", dueDate: null, priority: "high" as const, isOverdue: false, estimateMinutes: 60 };
const invoice = { id: "task-2", title: "Fix the invoice bug", dueDate: null, priority: "medium" as const, isOverdue: false, estimateMinutes: 30 };
const outcome = (role: "must_win" | "progress", title: string, task_id: string | null) => ({ id: `o-${role}`, role, title, task_id, duration_minutes: 60 });

function renderPriorities(props: Partial<React.ComponentProps<typeof TodayPriorities>> = {}) {
  const onSelectTask = vi.fn();
  render(
    <TodayPriorities
      outcomes={[]}
      tasks={[brief, invoice]}
      today="2026-07-25"
      mainMissing={false}
      creatingRole={null}
      createError={null}
      onSelectTask={onSelectTask}
      onCreateTask={vi.fn(async () => true)}
      onUseText={vi.fn()}
      onDurationChange={vi.fn()}
      onRemove={vi.fn()}
      carryOverTasks={[brief, invoice]}
      carryOverLabel="Still open from today"
      {...props}
    />
  );
  return { onSelectTask };
}

const row = () => screen.getByRole("region", { name: "Still open from today" });

describe("TodayPriorities carry-over", () => {
  it("offers the open tasks under their label and fills the main focus first", () => {
    const { onSelectTask } = renderPriorities();
    expect(within(row()).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Write launch brief",
      "Fix the invoice bug",
    ]);
    fireEvent.click(within(row()).getByRole("button", { name: "Fix the invoice bug" }));
    expect(onSelectTask).toHaveBeenCalledWith("must_win", invoice);
  });

  it("fills the second task once the main focus is set, and leaves out chosen tasks", () => {
    const { onSelectTask } = renderPriorities({ outcomes: [outcome("must_win", "Write launch brief", "task-1")] });
    expect(within(row()).getAllByRole("button").map((button) => button.textContent)).toEqual(["Fix the invoice bug"]);
    fireEvent.click(within(row()).getByRole("button", { name: "Fix the invoice bug" }));
    expect(onSelectTask).toHaveBeenCalledWith("progress", invoice);
  });

  it("hides the row when both slots are filled or nothing is left", () => {
    renderPriorities({ outcomes: [outcome("must_win", "Ship", null), outcome("progress", "Call", null)] });
    expect(screen.queryByRole("region", { name: "Still open from today" })).toBeNull();
    cleanup();
    renderPriorities({ carryOverTasks: [] });
    expect(screen.queryByRole("region", { name: "Still open from today" })).toBeNull();
  });

  it("says where a pre-filled main focus came from", () => {
    renderPriorities({ outcomes: [outcome("must_win", "Ship the release", null)], focusHint: true });
    expect(screen.getByText("From your Evening Review")).toBeTruthy();
    cleanup();
    renderPriorities({ outcomes: [outcome("must_win", "Ship the release", null)] });
    expect(screen.queryByText("From your Evening Review")).toBeNull();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/planning/TodayPriorities.test.tsx`
Expected: FAIL. There is no row and no hint.

- [ ] **Step 3: Implement**

In `src/components/planning/TodayPriorities.tsx`:

1. In `TodayPrioritiesProps`, after `onRemove`, add:

```tsx
  /** The main focus was pre-filled from the Evening Review; says so under it. */
  focusHint?: boolean;
  /** Tasks left open in the day carried over from, offered as one-tap priorities. */
  carryOverTasks?: TodayPlannerTask[];
  /** The suggestions' heading, e.g. "Still open from today". */
  carryOverLabel?: string;
```

2. Destructure `focusHint = false, carryOverTasks = [], carryOverLabel = ""` after `onRemove,`.

3. After `const recharge = outcomeFor("health");`, add:

```tsx
  // A carried-over task fills the first open slot of the two that hold
  // tasks; recharging is never filled from here.
  const carryOverRole: DayPlanOutcomeRole | null = !main
    ? "must_win"
    : !second
      ? "progress"
      : null;
  const carryOverOffers = carryOverTasks.filter(
    (task) => !outcomes.some((outcome) => outcome.task_id === task.id)
  );
```

4. In the main focus button, inside the `main ?` branch, after the `<span className="mt-1.5 block text-sm text-muted-foreground">{details(main)}</span>`, add:

```tsx
              {focusHint && (
                <span className="mt-1 block text-xs font-medium text-primary">
                  From your Evening Review
                </span>
              )}
```

5. Between the closing `</section>` of the "Also worth doing" section and the opening `<section aria-labelledby="priority-recharge-label"`, add:

```tsx
      {carryOverRole && carryOverOffers.length > 0 && (
        <section
          aria-labelledby="priority-carry-over-label"
          className="mt-5 pl-[23px] sm:pl-[27px]"
        >
          <h2
            id="priority-carry-over-label"
            className="text-xs font-medium text-muted-foreground"
          >
            {carryOverLabel}
          </h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {carryOverOffers.map((task) => (
              <Button
                key={task.id}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  onSelectTask(carryOverRole, task);
                  setAnnouncement(`${task.title} is your ${SLOT_NAMES[carryOverRole]}.`);
                }}
                className="max-w-full"
              >
                <span className="min-w-0 truncate">{task.title}</span>
              </Button>
            ))}
          </div>
        </section>
      )}
```

The chip's accessible name must be exactly the task title (the test reads `textContent` and the role name). Add no icon or extra text inside the button.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/components/planning`
Expected: PASS, the new file plus all existing planning tests.

- [ ] **Step 5: Document tests**

In `docs/operations/testing.md`, append to the "Carry-over:" bullet from Task 1:

```markdown
 `src/components/planning/TodayPriorities.test.tsx` covers the suggestion row: the open tasks under their label, a tap filling the main focus first and the second task after it, chosen tasks left out, the row hidden when both slots are filled or nothing is left, and the "From your Evening Review" hint.
```

- [ ] **Step 6: Verify and commit**

Run:
- `npx tsc --noEmit`
- `npx eslint src/components/planning/TodayPriorities.tsx src/components/planning/TodayPriorities.test.tsx`

```bash
git add src/components/planning/TodayPriorities.tsx src/components/planning/TodayPriorities.test.tsx docs/operations/testing.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(planning): suggest priorities left open and show where the focus came from

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: `carryOver` in `TodayPlanner`

**Files:**
- Modify: `src/components/planning/TodayPlanner.tsx` (props ~108-140, the destructuring ~341-357, `initialMetadata` ~369-372, the `<TodayPriorities>` render ~1349-1368)
- Modify: `src/components/planning/TodayPlanner.test.tsx` (append a describe block before `describe("journalAnchorTitles", …)`)
- Docs: `docs/operations/testing.md`

**Interfaces:**
- Consumes (Task 1): `withCarriedFocus`, `CarryOverSource`. Consumes (Task 2): the props `focusHint`, `carryOverTasks`, `carryOverLabel` of `TodayPriorities`.
- Produces (used by Task 4): prop `carryOver?: { focus: string | null; openTasks: TodayPlannerTask[]; source: CarryOverSource }` on `TodayPlanner`.

- [ ] **Step 1: Write the failing tests**

Append to `src/components/planning/TodayPlanner.test.tsx`, before `describe("journalAnchorTitles", …)`:

```tsx
describe("TodayPlanner carry-over", () => {
  const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));
  const planMainText = (title: string) => {
    fireEvent.click(screen.getByRole("button", { name: /Change your main focus/ }));
    fireEvent.change(screen.getByRole("combobox", { name: "Search your tasks" }), {
      target: { value: title },
    });
    fireEvent.click(screen.getByRole("option", { name: /without a task/ }));
  };
  const invoice = {
    id: "task-2",
    title: "Fix the invoice bug",
    dueDate: null,
    priority: "medium" as const,
    isOverdue: false,
    estimateMinutes: 30,
  };
  const brief = defaultProps.tasks[0];
  const tomorrowProps = {
    ...defaultProps,
    tasks: [brief, invoice],
    date: "2026-07-26",
    calendarToday: "2026-07-25",
    dateLabel: "Tomorrow · Sunday, July 26",
    flow: "tomorrow" as const,
  };
  const savedMetadata = () => {
    const notes = upsertDayPlan.mock.calls[0][2].notes as string;
    return JSON.parse(notes.slice(notes.indexOf(":") + 1)).metadata;
  };
  const suggestions = () => screen.queryByRole("region", { name: "Still open from today" });

  it("pre-fills the main focus from the Evening Review and saves it as a text priority", async () => {
    render(
      <TodayPlanner
        {...tomorrowProps}
        carryOver={{ focus: "Ship the release", openTasks: [], source: "today" }}
      />
    );
    next();
    expect(screen.getByText("Ship the release")).toBeTruthy();
    expect(screen.getByText("From your Evening Review")).toBeTruthy();
    next();
    fireEvent.click(screen.getByRole("button", { name: "Save plan for tomorrow" }));

    await waitFor(() => expect(upsertDayPlan).toHaveBeenCalled());
    expect(savedMetadata().outcomes).toContainEqual(
      expect.objectContaining({ role: "must_win", title: "Ship the release", task_id: null, duration_minutes: 90 })
    );
  });

  it("drops the hint once the main focus is changed", () => {
    render(
      <TodayPlanner
        {...tomorrowProps}
        carryOver={{ focus: "Ship the release", openTasks: [], source: "today" }}
      />
    );
    next();
    planMainText("Plan the offsite");
    expect(screen.queryByText("From your Evening Review")).toBeNull();
  });

  it("keeps a stored main focus, and a restored draft wins over the review", () => {
    const stored = serializeTodayPlanNotes({
      ...createDefaultTodayPlanMetadata(),
      outcomes: [{ id: "o1", role: "must_win", title: "Write launch brief", task_id: "task-1", duration_minutes: 60 }],
    });
    render(
      <TodayPlanner
        {...tomorrowProps}
        initialNotes={stored}
        carryOver={{ focus: "Ship the release", openTasks: [], source: "today" }}
      />
    );
    next();
    expect(screen.queryByText("Ship the release")).toBeNull();
    cleanup();

    sessionStorage.setItem(
      "lifequest:today-plan:user-1:2026-07-26",
      JSON.stringify({ metadata: createDefaultTodayPlanMetadata(), blocks: [], step: "intention", flow: "tomorrow" })
    );
    render(
      <TodayPlanner
        {...tomorrowProps}
        carryOver={{ focus: "Ship the release", openTasks: [], source: "today" }}
      />
    );
    next();
    expect(screen.queryByText("Ship the release")).toBeNull();
    expect(screen.getByRole("button", { name: /Choose your main task/ })).toBeTruthy();
  });

  it("offers the tasks left open and fills the main focus, then the second task", () => {
    render(
      <TodayPlanner
        {...tomorrowProps}
        carryOver={{ focus: null, openTasks: [brief, invoice], source: "today" }}
      />
    );
    next();
    fireEvent.click(within(suggestions()!).getByRole("button", { name: "Fix the invoice bug" }));
    expect(screen.getByRole("button", { name: /Change your main focus: Fix the invoice bug/ })).toBeTruthy();
    fireEvent.click(within(suggestions()!).getByRole("button", { name: "Write launch brief" }));
    expect(screen.getByRole("button", { name: /Change your second task: Write launch brief/ })).toBeTruthy();
    expect(suggestions()).toBeNull();
  });

  it("labels yesterday's open tasks in the morning ritual", () => {
    render(
      <TodayPlanner
        {...defaultProps}
        tasks={[brief, invoice]}
        carryOver={{ focus: null, openTasks: [invoice], source: "yesterday" }}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /good/i }));
    next();
    fireEvent.change(screen.getByLabelText("I'm grateful for…"), { target: { value: "Tea" } });
    next();
    next();
    expect(screen.getByRole("region", { name: "Still open from yesterday" })).toBeTruthy();
  });
});
```

`next()` at the intention step works without an intention: the intention is optional. The morning test passes mood, gratitude and intention to reach the priorities.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/components/planning/TodayPlanner.test.tsx`
Expected: the new "TodayPlanner carry-over" tests FAIL (no `carryOver` prop). The existing tests pass.

- [ ] **Step 3: Implement**

In `src/components/planning/TodayPlanner.tsx`:

1. Import: `import { withCarriedFocus, type CarryOverSource } from "@/lib/carry-over";`

2. In `TodayPlannerProps`, after `flow?: PlannerFlow;` and its comment, add:

```tsx
  /**
   * What the day carried over from (`src/lib/carry-over.ts`): the Evening
   * Review's focus pre-fills an empty main focus, and tasks left open are
   * offered as priorities. Set by the route for the evening flow and the
   * morning ritual only.
   */
  carryOver?: {
    focus: string | null;
    openTasks: TodayPlannerTask[];
    source: CarryOverSource;
  };
```

3. Destructure `carryOver,` after `flow: initialFlow = "today",`.

4. Replace

```tsx
  const initialMetadata = useMemo(
    () => parsedNotes.metadata ?? createDefaultTodayPlanMetadata(),
    [parsedNotes.metadata]
  );
```

with

```tsx
  // The review's focus is part of the starting state, so opening and
  // closing without a change is not an unsaved edit. A stored main focus
  // and a restored draft both win over it.
  const carriedFocus = carryOver?.focus ?? null;
  const initialMetadata = useMemo(
    () =>
      withCarriedFocus(
        parsedNotes.metadata ?? createDefaultTodayPlanMetadata(),
        carriedFocus
      ),
    [parsedNotes.metadata, carriedFocus]
  );
```

5. Directly after the existing `mainOutcome` definition, add the derived hint flag. Find the existing line by searching for `const mainOutcome`.

```tsx
  // The main focus is still the text the Evening Review named.
  const focusFromReview =
    Boolean(carriedFocus?.trim()) &&
    mainOutcome?.task_id === null &&
    mainOutcome.title.trim() === carriedFocus?.trim();
```

   If `mainOutcome` is defined after a place where you need it, keep this right after its definition. It is only used in the JSX.

6. In the `<TodayPriorities …>` render, after `onRemove={removeOutcome}`, add:

```tsx
            focusHint={focusFromReview}
            carryOverTasks={carryOver?.openTasks ?? []}
            carryOverLabel={
              carryOver?.source === "today"
                ? "Still open from today"
                : "Still open from yesterday"
            }
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/components/planning`
Expected: PASS. Existing tests are unchanged, because without `carryOver` nothing changes.

- [ ] **Step 5: Document tests**

In `docs/operations/testing.md`, append to the "Carry-over:" bullet:

```markdown
 `src/components/planning/TodayPlanner.test.tsx` ("TodayPlanner carry-over") covers the review's focus pre-filling an empty main focus with its hint and being saved as a text priority, the hint dropping once the focus is changed, a stored main focus and a restored draft winning over the review, tapping left-open tasks into the main focus and then the second task, and the "yesterday" label in the morning ritual.
```

- [ ] **Step 6: Verify and commit**

Run:
- `npx tsc --noEmit`
- `npx eslint src/components/planning/TodayPlanner.tsx src/components/planning/TodayPlanner.test.tsx`

```bash
git add src/components/planning/TodayPlanner.tsx src/components/planning/TodayPlanner.test.tsx docs/operations/testing.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(planning): pre-fill the main focus from the Evening Review

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Read the carry-over in `TodayPlanScreen`

**Files:**
- Modify: `src/components/planning/TodayPlanScreen.tsx`
- Modify: `src/components/planning/TodayPlanScreen.test.tsx`
- Docs: `docs/features/planning-tasks-habits.md`, `docs/operations/testing.md`

**Interfaces:**
- Consumes (Task 1): `carryOverSourceDay`, `fetchCarryOver`, `toPlannerTask`. Consumes (Task 3): the `carryOver` prop. Also uses `normalizeRitualSettings` from `@/lib/rituals`.

- [ ] **Step 1: Write the failing tests**

In `src/components/planning/TodayPlanScreen.test.tsx`:

1. Add `fetchCarryOver: vi.fn()` to the hoisted `mocks` object.
2. Add this mock below the existing `vi.mock` lines:

```ts
vi.mock('@/lib/carry-over', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/carry-over')>()),
  fetchCarryOver: mocks.fetchCarryOver,
}))
```

3. At the start of the existing `beforeEach`, add:

```ts
  mocks.fetchCarryOver.mockReset()
  mocks.fetchCarryOver.mockResolvedValue({ focus: null, openTasks: [] })
```

4. Add these tests inside `describe('shared Daily Planner screen', …)`:

```ts
  it('carries today over into the evening plan for tomorrow', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T21:00:00Z') })
    mocks.planRow = null
    mocks.fetchCarryOver.mockResolvedValue({
      focus: 'Ship the release',
      openTasks: [{ id: 'task-9', title: 'Left open', dueDate: null, priority: 'medium', isOverdue: false, estimateMinutes: null }],
    })
    const screen = await TodayPlanScreen({ day: 'tomorrow' })

    expect(mocks.fetchCarryOver).toHaveBeenCalledWith(expect.anything(), 'user-1', {
      sourceDay: '2026-12-20',
      planDate: '2026-12-21',
      eveningReviewTemplateId: null,
    })
    expect(screen.props.carryOver).toEqual({
      focus: 'Ship the release',
      openTasks: [expect.objectContaining({ id: 'task-9' })],
      source: 'today',
    })
    expect(screen.props.tasks.map((task: { id: string }) => task.id)).toEqual(['task-1', 'task-9'])
  })

  it('carries yesterday over into the morning ritual without a plan made ahead', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T07:00:00Z') })
    mocks.planRow = null
    const screen = await TodayPlanScreen({})
    expect(mocks.fetchCarryOver).toHaveBeenCalledWith(expect.anything(), 'user-1', expect.objectContaining({ sourceDay: '2026-12-19', planDate: '2026-12-20' }))
    expect(screen.props.carryOver.source).toBe('yesterday')
  })

  it('carries nothing into the editor or the check-in', async () => {
    const editor = await TodayPlanScreen({})
    expect(editor.props.startAt).toBe('timeline')
    expect(editor.props.carryOver).toBeUndefined()

    mocks.planRow = {
      blocks: [savedBlock],
      notes: serializeTodayPlanNotes({ ...createDefaultTodayPlanMetadata(), planned_ahead_at: '2026-12-19T20:00:00Z' }),
    }
    const checkin = await TodayPlanScreen({})
    expect(checkin.props.flow).toBe('checkin')
    expect(checkin.props.carryOver).toBeUndefined()
    expect(mocks.fetchCarryOver).not.toHaveBeenCalled()
  })

  it('does not list a carried task twice', async () => {
    mocks.planRow = null
    mocks.fetchCarryOver.mockResolvedValue({
      focus: null,
      openTasks: [{ id: 'task-1', title: 'Existing task', dueDate: null, priority: 'high', isOverdue: false, estimateMinutes: 60 }],
    })
    const screen = await TodayPlanScreen({ day: 'tomorrow' })
    expect(screen.props.tasks.map((task: { id: string }) => task.id)).toEqual(['task-1'])
  })
```

The `ritual_settings` read goes through the existing fake builder and returns `[]`, so `normalizeRitualSettings` falls back to its defaults with no Evening Review template. That is why the first test expects `eveningReviewTemplateId: null`.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/components/planning/TodayPlanScreen.test.tsx`
Expected: the four new tests FAIL. `fetchCarryOver` is never called and `carryOver` is undefined.

- [ ] **Step 3: Implement**

In `src/components/planning/TodayPlanScreen.tsx`:

1. Imports: add

```tsx
import { carryOverSourceDay, fetchCarryOver, toPlannerTask, type CarryOver, type CarryOverSource } from "@/lib/carry-over";
import { normalizeRitualSettings } from "@/lib/rituals";
```

2. In the `tasks` mapping, replace the inline object built in `.map((task) => ({ id: task.id, … estimateMinutes: task.estimate_minutes }))` with `.map((task) => toPlannerTask(task, planDate))`. Keep the `.sort(…)` after it unchanged. The row type annotation already matches `toPlannerTask`'s input.

3. Replace

```tsx
  const entry = plannerEntryFor({
    day,
    metadata: parseTodayPlanNotes(plan?.notes ?? null).metadata,
    blocks,
    requestedStep,
  });
```

with

```tsx
  const storedMetadata = parseTodayPlanNotes(plan?.notes ?? null).metadata;
  const entry = plannerEntryFor({
    day,
    metadata: storedMetadata,
    blocks,
    requestedStep,
  });

  // Carry-over: the evening flow takes today's Evening Review focus and the
  // priorities left open; the morning ritual without a plan made ahead takes
  // yesterday's. Never fails the page; see fetchCarryOver.
  const sourceDay = carryOverSourceDay({
    flow: entry.flow,
    startAt: entry.startAt,
    planDate,
    calendarToday,
    plannedAhead: Boolean(storedMetadata?.planned_ahead_at),
  });
  let carryOver: (CarryOver & { source: CarryOverSource }) | undefined;
  let plannerTasks = tasks;
  if (sourceDay) {
    const { data: ritualRows } = await supabase.from("ritual_settings").select("*");
    const result = await fetchCarryOver(supabase, user.id, {
      sourceDay,
      planDate,
      eveningReviewTemplateId: normalizeRitualSettings(ritualRows).evening_review.templateId,
    });
    carryOver = { ...result, source: day === "tomorrow" ? "today" : "yesterday" };
    const listed = new Set(tasks.map((task) => task.id));
    plannerTasks = [...tasks, ...result.openTasks.filter((task) => !listed.has(task.id))];
  }
```

   If `fetchCarryOver(supabase, …)` does not type-check with the server client, pass `supabase as unknown as SupabaseClient` (import the type from `@supabase/supabase-js`) and say so in the report.

4. In the returned `<TodayPlanner …>`, change `tasks={tasks}` to `tasks={plannerTasks}`, and add `carryOver={carryOver}` after `flow={entry.flow}`.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/components/planning src/lib`
Expected: PASS, including the existing screen tests.

- [ ] **Step 5: Document**

1. `docs/features/planning-tasks-habits.md`: at the end of the "## Today Plan" section (after "### Planning tomorrow and the morning check-in", before "## Task manager"), add:

```markdown
### Carry-over

When a plan is started, `TodayPlanScreen` carries over from the day before it (`src/lib/carry-over.ts`):

| Planner opens as | Carried over from |
| --- | --- |
| Evening flow (`/plan?day=tomorrow`, tomorrow not planned yet) | Today |
| Full ritual today, no plan made the evening before | Yesterday |
| Editor, morning check-in, or `?step=ritual` over a plan made ahead | Nothing |

- **Focus from the Evening Review:**
  - The answer of the field marked `config.tomorrowFocus` in that day's complete Evening Review (the template set as `ritual_settings.evening_review`) fills an empty main focus as a text priority of 90 minutes.
  - The row shows "From your Evening Review" while the main focus is still that text.
  - A stored main focus and a restored draft win over it.
  - It is part of the starting state, so closing without a change asks nothing.
- **Priorities left open:**
  - Main focus and second task priorities of that day whose task is still open (not completed, not cancelled) appear under the priorities as "Still open from today" or "Still open from yesterday".
  - A tap makes the task the main focus, or the second task once the main focus is set. Recharge is never filled from here.
  - Chosen tasks are left out, and the row disappears once both slots are filled.
  - Text priorities are not carried over, because they have no done state.
  - The carried tasks are added to the planner's task list, which is otherwise limited to 40 open tasks.
- **No writes and no blocks:**
  - Nothing is written before the user saves.
  - Blocks and times are not carried over.
  - Any failed read means no carry-over, and the planner works as without it.
```

2. `docs/operations/testing.md`: append to the "Carry-over:" bullet:

```markdown
 `src/components/planning/TodayPlanScreen.test.tsx` covers today carried into the evening plan for tomorrow (source day, plan date, template id, merged task list), yesterday carried into the morning ritual, nothing for the editor or the check-in, and a carried task not listed twice.
```

- [ ] **Step 6: Full verification and commit**

Run:
- `npx vitest run` (whole suite)
- `npx tsc --noEmit`
- `npx eslint src/components/planning/TodayPlanScreen.tsx src/components/planning/TodayPlanScreen.test.tsx`
- `git diff feat/plan-tomorrow -- docs/README.md` (must be empty)

```bash
git add src/components/planning/TodayPlanScreen.tsx src/components/planning/TodayPlanScreen.test.tsx docs/features/planning-tasks-habits.md docs/operations/testing.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(planning): carry the Evening Review focus and open priorities into the next plan

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
