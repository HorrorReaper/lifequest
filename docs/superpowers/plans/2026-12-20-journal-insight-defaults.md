# Journal Insight Defaults Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A template's text fields can carry a default insight type (Win, Problem, Learning, Decision, Idea) that marks new answers automatically, editable in the builder for own templates and by admins for system templates.

**Architecture:** The default lives in `template_fields.config.defaultInsightType` (no migration). Shared helpers in `src/lib/insights.ts` read and write it. The entry form seeds new values with it and refuses to store an insight for an empty text answer. The template builder edits it through a shared `InsightDefaultSelect`; admins edit system templates through a dialog that calls a new service-role admin route.

**Tech Stack:** Next.js 16 (App Router, route handlers with `context.params` as a Promise), React 19, Supabase JS, Base UI dialog (`src/components/ui/dialog.tsx`), Vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-20-journal-insight-defaults-design.md`

## Global Constraints

- Work in the worktree `C:\Users\patri\Projekte\LifeQuest\lifequest-insight-defaults` on branch `feat/journal-insight-defaults`. Run commands from that directory.
- Commit with `git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit`. Every commit message ends with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Config key name: `defaultInsightType`. Allowed values: `learning`, `problem`, `idea`, `decision`, `win`. "No default" means the key is absent, never stored as `null`.
- Only `text`, `textarea` and `markdown` fields take a default.
- Builder copy, verbatim: label "Automatically mark as"; helper "New answers start with this mark. It can still be changed while writing."; empty option "Nothing".
- Admin copy, verbatim: button "Insight defaults"; dialog title "Insight defaults"; description "New entries of {templateName} start with these marks."; empty state "This journal has no text fields."
- Route: `PATCH /api/admin/templates/[id]/insight-defaults`, 1 to 50 fields per request; `500` body is exactly `{ "error": "Insight defaults could not be saved." }`; never return database error text.
- The dashboard quick reflection (`src/lib/reflection-entry.ts`) is not changed.
- Every change is documented in `docs/` in the same task. Never touch the "Last verified" line in `docs/README.md`.
- Reuse existing components (`src/components/ui/*`); no new dependencies.
- Full verification before the last commit of each task: `npx vitest run <the task's test files>`, `npx tsc --noEmit`, `npx eslint <changed ts/tsx files>`.

---

### Task 1: Defaults when filling in a journal

**Files:**
- Modify: `src/lib/insights.ts` (append helpers after `isInsightType`)
- Create: `src/lib/insights.test.ts`
- Modify: `src/components/journal/field-renderer.tsx:58-70` (`updateTextValue`)
- Modify: `src/components/journal/field-renderer.test.tsx` (append a describe block)
- Modify: `src/components/journal/entry-form.tsx:170-211` (`createInitialValues`) and `:486-511` (response mapping)
- Create: `src/components/journal/entry-form-insights.test.tsx`
- Modify: `docs/features/journal.md` ("## Insights and learnings"), `docs/backend/data-model.md`, `docs/operations/testing.md` ("### Journal")

**Interfaces:**
- Produces (in `src/lib/insights.ts`, used by Tasks 2–4):
  - `INSIGHT_DEFAULT_FIELD_TYPES: readonly ['text', 'textarea', 'markdown']`
  - `isInsightDefaultFieldType(fieldType: string): boolean`
  - `fieldDefaultInsightType(field: { field_type: string; config: unknown }): InsightType | null`
  - `withDefaultInsightType(config: Record<string, unknown>, value: InsightType | null): Record<string, unknown>`

- [ ] **Step 1: Write the failing helper tests**

Create `src/lib/insights.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import {
  INSIGHT_DEFAULT_FIELD_TYPES,
  fieldDefaultInsightType,
  isInsightDefaultFieldType,
  withDefaultInsightType,
} from '@/lib/insights'

describe('isInsightDefaultFieldType', () => {
  it('accepts exactly text, textarea and markdown', () => {
    expect([...INSIGHT_DEFAULT_FIELD_TYPES]).toEqual(['text', 'textarea', 'markdown'])
    for (const type of INSIGHT_DEFAULT_FIELD_TYPES) expect(isInsightDefaultFieldType(type)).toBe(true)
    for (const type of ['number', 'learning', 'select', 'heading']) {
      expect(isInsightDefaultFieldType(type)).toBe(false)
    }
  })
})

describe('fieldDefaultInsightType', () => {
  it('returns the stored type for each text-like field type', () => {
    expect(fieldDefaultInsightType({ field_type: 'text', config: { defaultInsightType: 'win' } })).toBe('win')
    expect(fieldDefaultInsightType({ field_type: 'textarea', config: { defaultInsightType: 'problem' } })).toBe('problem')
    expect(fieldDefaultInsightType({ field_type: 'markdown', config: { defaultInsightType: 'idea' } })).toBe('idea')
  })

  it('returns null for other field types even with a stored value', () => {
    expect(fieldDefaultInsightType({ field_type: 'number', config: { defaultInsightType: 'win' } })).toBeNull()
    expect(fieldDefaultInsightType({ field_type: 'learning', config: { defaultInsightType: 'learning' } })).toBeNull()
  })

  it('returns null for a missing key, an unknown value or a missing config', () => {
    expect(fieldDefaultInsightType({ field_type: 'textarea', config: {} })).toBeNull()
    expect(fieldDefaultInsightType({ field_type: 'textarea', config: { defaultInsightType: 'goal' } })).toBeNull()
    expect(fieldDefaultInsightType({ field_type: 'textarea', config: null })).toBeNull()
    expect(fieldDefaultInsightType({ field_type: 'textarea', config: ['win'] })).toBeNull()
  })
})

describe('withDefaultInsightType', () => {
  it('sets the key and keeps every other key', () => {
    const config = { maxLength: 500 }
    expect(withDefaultInsightType(config, 'decision')).toEqual({ maxLength: 500, defaultInsightType: 'decision' })
    expect(config).toEqual({ maxLength: 500 })
  })

  it('removes the key for null instead of storing null', () => {
    const next = withDefaultInsightType({ maxLength: 500, defaultInsightType: 'win' }, null)
    expect(next).toEqual({ maxLength: 500 })
    expect('defaultInsightType' in next).toBe(false)
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/lib/insights.test.ts`
Expected: FAIL, the imported helpers are not exported.

- [ ] **Step 3: Add the helpers**

In `src/lib/insights.ts`, directly after the `isInsightType` function, add:

```ts
/** Field types whose answers can start with a default insight type. */
export const INSIGHT_DEFAULT_FIELD_TYPES = ['text', 'textarea', 'markdown'] as const

export function isInsightDefaultFieldType(fieldType: string): boolean {
  return (INSIGHT_DEFAULT_FIELD_TYPES as readonly string[]).includes(fieldType)
}

/**
 * The insight type new answers of this field start with
 * (`config.defaultInsightType`), or null when the field has none, is not a
 * text-like field, or stores a value that is not an insight type.
 */
export function fieldDefaultInsightType(field: { field_type: string; config: unknown }): InsightType | null {
  if (!isInsightDefaultFieldType(field.field_type)) return null
  const config = field.config
  if (!config || typeof config !== 'object' || Array.isArray(config)) return null
  const value = (config as Record<string, unknown>).defaultInsightType
  return isInsightType(value) ? value : null
}

/** A copy of `config` with `defaultInsightType` set, or removed for null. */
export function withDefaultInsightType(
  config: Record<string, unknown>,
  value: InsightType | null
): Record<string, unknown> {
  const next = { ...config }
  if (value) next.defaultInsightType = value
  else delete next.defaultInsightType
  return next
}
```

- [ ] **Step 4: Run the helper tests to verify they pass**

Run: `npx vitest run src/lib/insights.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Write the failing FieldRenderer test**

Append to `src/components/journal/field-renderer.test.tsx` (it already imports `render`, `screen`, `vi`, `FieldRenderer`, `FieldValue`, `TemplateField`, and defines `field` and `empty`; add `fireEvent` to the existing `@testing-library/react` import):

```tsx
describe('FieldRenderer clearing a marked answer', () => {
  const marked: FieldValue = {
    ...empty,
    value_text: 'Shipped it',
    insight_type: 'idea',
    topic_tags: ['work'],
    insight_marked_at: '2026-11-01T08:00:00Z',
    insight_is_favorite: true,
  }

  function clearText(config: Record<string, unknown>) {
    const onChange = vi.fn()
    render(<FieldRenderer field={{ ...field, config }} value={marked} onChange={onChange} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '' } })
    return onChange.mock.calls[0][0] as FieldValue
  }

  it('starts over with the field default', () => {
    expect(clearText({ defaultInsightType: 'win' })).toMatchObject({
      value_text: '',
      insight_type: 'win',
      topic_tags: [],
      insight_marked_at: null,
      insight_is_favorite: false,
    })
  })

  it('clears the mark for a field without a default', () => {
    expect(clearText({})).toMatchObject({ value_text: '', insight_type: null, topic_tags: [] })
  })
})
```

- [ ] **Step 6: Run it to verify it fails**

Run: `npx vitest run src/components/journal/field-renderer.test.tsx`
Expected: FAIL in "starts over with the field default" (received `insight_type: null`).

- [ ] **Step 7: Reset to the default in `updateTextValue`**

In `src/components/journal/field-renderer.tsx`, add `fieldDefaultInsightType` to the imports (`import { fieldDefaultInsightType } from '@/lib/insights'`) and replace `updateTextValue` with:

```tsx
  function updateTextValue(text: string) {
    onChange({
      ...value,
      value_text: text,
      // A cleared answer starts over: its mark goes back to the field's
      // default (or none), so typing again shows that default.
      ...(text.trim()
        ? {}
        : {
            insight_type: fieldDefaultInsightType(field),
            topic_tags: [],
            insight_marked_at: null,
            insight_is_favorite: false,
          }),
    })
  }
```

Run: `npx vitest run src/components/journal/field-renderer.test.tsx`
Expected: PASS.

- [ ] **Step 8: Write the failing entry form tests**

Create `src/components/journal/entry-form-insights.test.tsx`:

```tsx
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EntryForm } from '@/components/journal/entry-form'
import type { FieldValue, JournalTemplate, TemplateField } from '@/lib/types'

// A fake client that accepts every call and records what is inserted, so the
// tests can read the journal_responses rows the submit writes.
const inserts: Array<{ table: string; payload: unknown }> = []

vi.mock('@/lib/supabase/client', () => ({ createClient: () => fakeClient() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}))
vi.mock('@/lib/integrations/notion/request-sync', () => ({ requestNotionSync: vi.fn() }))
vi.mock('@/lib/integrations/google-calendar/request-sync', () => ({ requestCalendarSync: vi.fn() }))

const singleResults: Record<string, unknown> = {
  journal_entries: { id: 'entry-new' },
  profiles: {
    total_xp: 10,
    current_streak: 1,
    best_streak: 1,
    last_journal_date: '2026-11-01',
    streak_freezes: 0,
  },
}

function fakeClient() {
  return {
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
    from(table: string) {
      const builder: Record<string, unknown> = {}
      for (const method of ['select', 'update', 'delete', 'upsert', 'eq', 'in']) {
        builder[method] = () => builder
      }
      builder.insert = (payload: unknown) => {
        inserts.push({ table, payload })
        return builder
      }
      builder.single = async () => ({ data: singleResults[table] ?? null, error: null })
      builder.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(resolve)
      return builder
    },
  }
}

const template = {
  id: 'tpl-1',
  user_id: 'user-1',
  name: 'Evening',
  description: null,
  entry_type: 'evening',
  icon: '🌙',
  is_default: false,
  is_system: false,
  xp_reward: 10,
  sort_order: 0,
  is_active: true,
  created_at: '2026-10-01T08:00:00Z',
  updated_at: '2026-10-01T08:00:00Z',
} as JournalTemplate

function textField(config: Record<string, unknown>): TemplateField {
  return {
    id: 'field-win',
    template_id: 'tpl-1',
    field_type: 'textarea',
    label: 'What went well today?',
    description: null,
    placeholder: null,
    is_required: false,
    sort_order: 0,
    config,
    created_at: '2026-10-01T08:00:00Z',
  } as TemplateField
}

const withWinDefault = textField({ defaultInsightType: 'win' })

function renderForm(props: Partial<React.ComponentProps<typeof EntryForm>> = {}) {
  return render(
    <EntryForm
      userId="user-1"
      template={template}
      fields={[withWinDefault]}
      timezone="UTC"
      today="2026-11-01"
      {...props}
    />
  )
}

function type(text: string) {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } })
}

async function save() {
  await act(async () => {
    fireEvent.click(screen.getAllByRole('button', { name: /save reflection/i })[0])
  })
}

async function savedResponse() {
  await waitFor(() => expect(inserts.some((insert) => insert.table === 'journal_responses')).toBe(true))
  const rows = inserts.find((insert) => insert.table === 'journal_responses')!.payload as Array<Record<string, unknown>>
  return rows.find((row) => row.field_id === 'field-win')!
}

beforeEach(() => {
  inserts.length = 0
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-01T22:30:00Z') })
})

afterEach(() => {
  vi.useRealTimers()
  cleanup()
  window.sessionStorage.clear()
})

describe('EntryForm insight defaults', () => {
  it('shows the default in the marker chip as soon as there is text, and saves it', async () => {
    renderForm()
    expect(screen.queryByRole('button', { name: 'Win' })).toBeNull()

    type('Shipped the release')
    expect(screen.getByRole('button', { name: 'Win' })).toBeTruthy()

    await save()
    expect(await savedResponse()).toMatchObject({
      value_text: 'Shipped the release',
      insight_type: 'win',
      topic_tags: [],
      insight_is_favorite: false,
    })
    expect((await savedResponse()).insight_marked_at).toEqual(expect.any(String))
  })

  it('shows the unmarked chip for a field without a default', () => {
    renderForm({ fields: [textField({})] })
    type('Shipped the release')
    expect(screen.getByRole('button', { name: 'Mark answer' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Win' })).toBeNull()
  })

  it('stores no insight after the mark was removed', async () => {
    renderForm()
    type('Shipped the release')
    fireEvent.click(screen.getByRole('button', { name: 'Win' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove mark' }))
    expect(screen.getByRole('button', { name: 'Mark answer' })).toBeTruthy()

    await save()
    expect(await savedResponse()).toMatchObject({ insight_type: null, insight_marked_at: null })
  })

  it('stores no insight for an empty answer, even with a default', async () => {
    renderForm()
    await save()
    expect(await savedResponse()).toMatchObject({
      insight_type: null,
      topic_tags: [],
      insight_marked_at: null,
      insight_is_favorite: false,
    })
  })

  it('shows the default again after the answer was cleared and retyped', async () => {
    renderForm()
    type('First try')
    fireEvent.click(screen.getByRole('button', { name: 'Win' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove mark' }))
    expect(screen.getByRole('button', { name: 'Mark answer' })).toBeTruthy()

    type('')
    type('Second try')
    expect(screen.getByRole('button', { name: 'Win' })).toBeTruthy()
  })

  describe('an edited entry', () => {
    function stored(insightType: FieldValue['insight_type']) {
      return {
        'field-win': {
          field_id: 'field-win',
          value_text: 'Old answer',
          value_number: null,
          value_boolean: null,
          value_json: null,
          insight_type: insightType,
          topic_tags: [],
          insight_marked_at: insightType ? '2026-10-20T20:00:00Z' : null,
          insight_is_favorite: false,
        },
      } as Record<string, FieldValue>
    }

    it('does not apply the default to an unmarked stored answer', async () => {
      renderForm({ existingEntryId: 'entry-old', existingResponses: stored(null), entryDate: '2026-10-20' })
      expect(screen.getByRole('button', { name: 'Mark answer' })).toBeTruthy()

      await save()
      expect(await savedResponse()).toMatchObject({ value_text: 'Old answer', insight_type: null })
    })

    it('keeps a stored type that differs from the default', async () => {
      renderForm({ existingEntryId: 'entry-old', existingResponses: stored('idea'), entryDate: '2026-10-20' })
      expect(screen.getByRole('button', { name: 'Idea' })).toBeTruthy()

      await save()
      expect(await savedResponse()).toMatchObject({
        insight_type: 'idea',
        insight_marked_at: '2026-10-20T20:00:00Z',
      })
    })
  })
})
```

- [ ] **Step 9: Run them to verify they fail**

Run: `npx vitest run src/components/journal/entry-form-insights.test.tsx`
Expected: FAIL in the three tests that need the default on a new entry ("shows the default in the marker chip…", "stores no insight after the mark was removed", "shows the default again…"; no "Win" button). The other tests may already pass: they guard behaviour Step 10 must not break.

- [ ] **Step 10: Seed new values and guard empty answers**

In `src/components/journal/entry-form.tsx`:

1. Extend the existing `@/lib/insights` import (it already imports `normalizeInsightTags`) with `fieldDefaultInsightType` and `isInsightDefaultFieldType`.
2. In `createInitialValues`, replace the line `insight_type: null,` with:

```tsx
      insight_type: fieldDefaultInsightType(field),
```

3. In the response mapping of the submit, replace

```tsx
        const insightType =
          val.insight_type ?? (legacyLearning?.note.trim() ? 'learning' : null)
```

with

```tsx
        // An empty text answer is never stored as an insight, whether its
        // type came from the field's default or was set before the text
        // was cleared.
        const emptyTextAnswer =
          field !== undefined &&
          isInsightDefaultFieldType(field.field_type) &&
          !val.value_text?.trim()
        const insightType = emptyTextAnswer
          ? null
          : val.insight_type ?? (legacyLearning?.note.trim() ? 'learning' : null)
```

- [ ] **Step 11: Run the journal tests to verify they pass**

Run: `npx vitest run src/lib/insights.test.ts src/components/journal`
Expected: PASS, including the existing `entry-form.test.tsx`, `field-renderer.test.tsx` and `journal-wizard.test.tsx`.

- [ ] **Step 12: Document the behaviour**

1. `docs/features/journal.md`, section "## Insights and learnings": after the paragraph that starts "Marked responses appear in `/journal/insights`.", add:

```markdown
A `text`, `textarea` or `markdown` field can carry a default type in `config.defaultInsightType` (helpers `fieldDefaultInsightType` and `withDefaultInsightType` in `src/lib/insights.ts`). A new entry starts each such answer with that type, so the marker chip shows it as soon as there is text; the person can change it, add topics or remove it before saving. An edited entry keeps its stored marks. Clearing an answer resets its mark to the field's default, so typing again shows the default (`updateTextValue` in `src/components/journal/field-renderer.tsx`). At save, a text-like answer that is empty after trimming is stored without an insight, whatever its type was (the response mapping in `src/components/journal/entry-form.tsx`). The dashboard quick reflection (`src/lib/reflection-entry.ts`) has no marker and applies no default.
```

2. `docs/backend/data-model.md`: add this as a new paragraph directly after the table that contains the `template_fields` row:

```markdown
`template_fields.config` is free-form jsonb per field type. The key `defaultInsightType` (one of `learning`, `problem`, `idea`, `decision`, `win`) on `text`, `textarea` and `markdown` fields sets the insight type new answers start with; it is absent when the field has no default. See [Journal and insights](../features/journal.md#insights-and-learnings).
```

3. `docs/operations/testing.md`, section "### Journal": add at the end of that bullet list:

```markdown
- Insight defaults: `src/lib/insights.test.ts` (which field types take a default, reading and writing `config.defaultInsightType`); `src/components/journal/field-renderer.test.tsx` (clearing an answer resets the mark to the field default); `src/components/journal/entry-form-insights.test.tsx` (the default in the marker chip once there is text and in the saved row, no chip change without a default, a removed mark saved as none, no insight for an empty answer, the default back after clearing and retyping, edited entries keeping their stored marks).
```

- [ ] **Step 13: Verify and commit**

Run: `npx vitest run src/lib/insights.test.ts src/components/journal`, `npx tsc --noEmit`, `npx eslint src/lib/insights.ts src/lib/insights.test.ts src/components/journal/field-renderer.tsx src/components/journal/field-renderer.test.tsx src/components/journal/entry-form.tsx src/components/journal/entry-form-insights.test.tsx`
Expected: all clean.

```bash
git add src/lib/insights.ts src/lib/insights.test.ts src/components/journal/field-renderer.tsx src/components/journal/field-renderer.test.tsx src/components/journal/entry-form.tsx src/components/journal/entry-form-insights.test.tsx docs/features/journal.md docs/backend/data-model.md docs/operations/testing.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(journal): start new answers with the field's default insight type

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: "Automatically mark as" in the template builder

**Files:**
- Create: `src/components/template-builder/insight-default-select.tsx`
- Modify: `src/components/template-builder/field-config-editor.tsx` (new section after the "Placeholder" block, around line 180)
- Modify: `src/components/template-builder/field-config-editor.test.tsx` (append a describe block)
- Modify: `docs/features/journal.md` ("## Templates"), `docs/operations/testing.md` ("### Journal"), `docs/reference/repository-map.md`

**Interfaces:**
- Consumes (Task 1, `src/lib/insights.ts`): `isInsightDefaultFieldType`, `fieldDefaultInsightType`, `withDefaultInsightType`; existing `INSIGHT_TYPES`, `isInsightType`.
- Produces (used by Task 4): `InsightDefaultSelect({ id: string; value: InsightType | null; onChange: (value: InsightType | null) => void; disabled?: boolean })`, a native `<select>`; its accessible name comes from a `<Label htmlFor={id}>`.

- [ ] **Step 1: Write the failing builder tests**

Append to `src/components/template-builder/field-config-editor.test.tsx` (add `fireEvent` to the existing `@testing-library/react` import; `numberField`, `FieldConfigEditor`, `BuilderField`, `vi` are already there):

```tsx
describe('FieldConfigEditor, insight default', () => {
  function renderFor(field: BuilderField) {
    const onSave = vi.fn()
    render(
      <FieldConfigEditor field={field} open onClose={vi.fn()} onSave={onSave} feedsMetricByFieldId={{}} />
    )
    return onSave
  }

  function select() {
    return screen.getByRole('combobox', { name: 'Automatically mark as' }) as HTMLSelectElement
  }

  it.each(['text', 'textarea', 'markdown'] as const)('offers the setting for a %s field', (fieldType) => {
    renderFor(numberField({ field_type: fieldType }))
    expect(select().value).toBe('')
    expect(Array.from(select().options).map((option) => option.textContent)).toEqual([
      'Nothing',
      'Learning',
      'Problem',
      'Idea',
      'Decision',
      'Win',
    ])
    expect(
      screen.getByText('New answers start with this mark. It can still be changed while writing.')
    ).toBeTruthy()
  })

  it('does not offer it for other field types', () => {
    renderFor(numberField())
    expect(screen.queryByRole('combobox', { name: 'Automatically mark as' })).toBeNull()
  })

  it('stores the chosen type in the field config', () => {
    const onSave = renderFor(numberField({ field_type: 'textarea', config: { maxLength: 500 } }))
    fireEvent.change(select(), { target: { value: 'win' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Field' }))
    expect(onSave.mock.calls[0][0].config).toEqual({ maxLength: 500, defaultInsightType: 'win' })
  })

  it('removes the key when Nothing is chosen', () => {
    const onSave = renderFor(
      numberField({ field_type: 'textarea', config: { maxLength: 500, defaultInsightType: 'idea' } })
    )
    expect(select().value).toBe('idea')
    fireEvent.change(select(), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Field' }))
    expect(onSave.mock.calls[0][0].config).toEqual({ maxLength: 500 })
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/components/template-builder/field-config-editor.test.tsx`
Expected: FAIL, no combobox named "Automatically mark as".

- [ ] **Step 3: Create `InsightDefaultSelect`**

Create `src/components/template-builder/insight-default-select.tsx`:

```tsx
'use client'

import { INSIGHT_TYPES, isInsightType } from '@/lib/insights'
import type { InsightType } from '@/lib/types'

interface InsightDefaultSelectProps {
  /** Ties the select to its `<Label htmlFor>`, which gives it its name. */
  id: string
  value: InsightType | null
  onChange: (value: InsightType | null) => void
  disabled?: boolean
}

/** Picks the insight type a text field's new answers start with, or none. */
export function InsightDefaultSelect({ id, value, onChange, disabled = false }: InsightDefaultSelectProps) {
  return (
    <select
      id={id}
      value={value ?? ''}
      disabled={disabled}
      onChange={(event) => onChange(isInsightType(event.target.value) ? event.target.value : null)}
      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
    >
      <option value="">Nothing</option>
      {INSIGHT_TYPES.map((type) => (
        <option key={type.value} value={type.value}>
          {type.label}
        </option>
      ))}
    </select>
  )
}
```

- [ ] **Step 4: Add the section to the field editor**

In `src/components/template-builder/field-config-editor.tsx`:

1. Add imports:

```tsx
import { InsightDefaultSelect } from '@/components/template-builder/insight-default-select'
import { fieldDefaultInsightType, isInsightDefaultFieldType, withDefaultInsightType } from '@/lib/insights'
```

2. Directly after the closing `)}` of the `{/* Placeholder */}` block (the one guarded by `['text', 'textarea', 'markdown'].includes(editedField.field_type)`) and before `{/* Required toggle */}`, insert:

```tsx
          {/* Default insight type */}
          {isInsightDefaultFieldType(editedField.field_type) && (
            <div className="space-y-2">
              <Label htmlFor="field-default-insight">Automatically mark as</Label>
              <InsightDefaultSelect
                id="field-default-insight"
                value={fieldDefaultInsightType(editedField)}
                onChange={(value) =>
                  setEditedField((prev) =>
                    prev ? { ...prev, config: withDefaultInsightType(prev.config, value) } : prev
                  )
                }
              />
              <p className="text-xs text-muted-foreground">
                New answers start with this mark. It can still be changed while writing.
              </p>
            </div>
          )}
```

- [ ] **Step 5: Run the builder tests to verify they pass**

Run: `npx vitest run src/components/template-builder`
Expected: PASS (all builder tests, including the existing ones).

- [ ] **Step 6: Document**

1. `docs/features/journal.md`, section "## Templates": after the paragraph "Template fields carry position, labels, descriptions, required state, and type-specific configuration. The builder supports reordering and editing these definitions.", add:

```markdown
In the field editor (`src/components/template-builder/field-config-editor.tsx`), `text`, `textarea` and `markdown` fields have an "Automatically mark as" select (`src/components/template-builder/insight-default-select.tsx`) with "Nothing" and the five insight types. A type is stored as `config.defaultInsightType`; "Nothing" removes the key. New answers of the field start with that mark (see [Insights and learnings](#insights-and-learnings)). Duplicating a template copies the setting with the rest of `config`.
```

2. `docs/operations/testing.md`, section "### Journal", append to the "Insight defaults" bullet added in Task 1:

```markdown
 The builder select is covered in `src/components/template-builder/field-config-editor.test.tsx` (offered for text, textarea and markdown only, the option list, a chosen type stored with the other config keys, "Nothing" removing the key).
```

3. `docs/reference/repository-map.md`, row `template-builder/`: change the description from `Journal template builder` to `Journal template builder, including the insight-default select`.

- [ ] **Step 7: Verify and commit**

Run: `npx vitest run src/components/template-builder`, `npx tsc --noEmit`, `npx eslint src/components/template-builder/insight-default-select.tsx src/components/template-builder/field-config-editor.tsx src/components/template-builder/field-config-editor.test.tsx`
Expected: all clean.

```bash
git add src/components/template-builder/insight-default-select.tsx src/components/template-builder/field-config-editor.tsx src/components/template-builder/field-config-editor.test.tsx docs/features/journal.md docs/operations/testing.md docs/reference/repository-map.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(journal): set a field's default insight type in the template builder

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Admin route for system template defaults

**Files:**
- Create: `src/app/api/admin/templates/[id]/insight-defaults/route.ts`
- Create: `src/app/api/admin/templates/[id]/insight-defaults/route.test.ts`
- Modify: `docs/routes.md` (admin API table, after the row `POST /api/admin/nutrition/foods/import`), `docs/backend/api.md` (new section after "## `POST /api/admin/nutrition/foods/import`"), `docs/backend/auth-security.md` (the paragraph starting "Admin-only API routes"), `docs/operations/testing.md` ("### Journal")

**Interfaces:**
- Consumes: `authenticatedAdminApi()` from `@/lib/admin-api` (returns `{ user, supabase }` or `{ response }`); `createServiceClient()` from `@/lib/supabase/service` (`SupabaseClient | null`); Task 1's `isInsightDefaultFieldType`, `withDefaultInsightType`; existing `isInsightType`.
- Produces (used by Task 4): `PATCH /api/admin/templates/{id}/insight-defaults`, body `{ fields: Array<{ fieldId: string; defaultInsightType: InsightType | null }> }`, `200` `{ fields: same array }`; error bodies `{ error: string }`.

- [ ] **Step 1: Write the failing route tests**

Create `src/app/api/admin/templates/[id]/insight-defaults/route.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { authenticatedAdminApi, createServiceClient } = vi.hoisted(() => ({
  authenticatedAdminApi: vi.fn(),
  createServiceClient: vi.fn(),
}))

vi.mock('@/lib/admin-api', () => ({ authenticatedAdminApi }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient }))

import { PATCH } from './route'

type Row = { id: string; field_type: string; config: unknown }

/**
 * A fake service client: `maybeSingle` answers the template read, an awaited
 * select answers the field read, an awaited update is recorded.
 */
function fakeService(options: { template: unknown; fields?: Row[]; failUpdate?: boolean; failRead?: boolean }) {
  const updates: Array<{ payload: unknown; filters: Array<[string, unknown]> }> = []
  const client = {
    from() {
      const filters: Array<[string, unknown]> = []
      let payload: unknown
      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          filters.push([column, value])
          return builder
        },
        in: (column: string, value: unknown) => {
          filters.push([column, value])
          return builder
        },
        update: (value: unknown) => {
          payload = value
          return builder
        },
        maybeSingle: async () =>
          options.failRead
            ? { data: null, error: { message: 'relation secret detail' } }
            : { data: options.template, error: null },
        then: (resolve: (value: unknown) => unknown) => {
          if (payload !== undefined) {
            updates.push({ payload, filters })
            return Promise.resolve({
              error: options.failUpdate ? { message: 'db secret detail' } : null,
            }).then(resolve)
          }
          return Promise.resolve({ data: options.fields ?? [], error: null }).then(resolve)
        },
      }
      return builder
    },
  }
  return { client, updates }
}

const systemTemplate = { id: 'tpl-sys', is_system: true }
const fields: Row[] = [
  { id: 'f-best', field_type: 'textarea', config: { maxLength: 2000 } },
  { id: 'f-struggle', field_type: 'text', config: { defaultInsightType: 'problem', maxLength: 300 } },
  { id: 'f-mood', field_type: 'mood', config: {} },
]

function patch(body: unknown, id = 'tpl-sys') {
  return PATCH(
    new Request(`http://localhost/api/admin/templates/${id}/insight-defaults`, {
      method: 'PATCH',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) }
  )
}

describe('PATCH /api/admin/templates/[id]/insight-defaults', () => {
  let service: ReturnType<typeof fakeService>

  beforeEach(() => {
    authenticatedAdminApi.mockReset().mockResolvedValue({ user: { id: 'admin' }, supabase: {} })
    service = fakeService({ template: systemTemplate, fields })
    createServiceClient.mockReset().mockImplementation(() => service.client)
  })

  it('passes through 401 and 403 from the admin check', async () => {
    authenticatedAdminApi.mockResolvedValueOnce({ response: Response.json({ error: 'Authentication required.' }, { status: 401 }) })
    expect((await patch({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] })).status).toBe(401)

    authenticatedAdminApi.mockResolvedValueOnce({ response: Response.json({ error: 'Trusted admin access required.' }, { status: 403 }) })
    expect((await patch({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] })).status).toBe(403)
    expect(service.updates).toHaveLength(0)
  })

  it.each([
    ['no JSON', 'not json'],
    ['no fields', {}],
    ['an empty list', { fields: [] }],
    ['more than 50 fields', { fields: Array.from({ length: 51 }, (_, i) => ({ fieldId: `f-${i}`, defaultInsightType: null })) }],
    ['a duplicate field', { fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }, { fieldId: 'f-best', defaultInsightType: null }] }],
    ['an unknown type', { fields: [{ fieldId: 'f-best', defaultInsightType: 'goal' }] }],
    ['a missing field id', { fields: [{ defaultInsightType: 'win' }] }],
  ])('answers 400 for %s', async (_label, body) => {
    const response = await patch(body)
    expect(response.status).toBe(400)
    expect(service.updates).toHaveLength(0)
  })

  it('answers 503 without a service client', async () => {
    createServiceClient.mockReturnValue(null)
    expect((await patch({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] })).status).toBe(503)
  })

  it('answers 404 for an unknown template and 403 for a user template', async () => {
    service = fakeService({ template: null, fields })
    expect((await patch({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] })).status).toBe(404)

    service = fakeService({ template: { id: 'tpl-sys', is_system: false }, fields })
    expect((await patch({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] })).status).toBe(403)
    expect(service.updates).toHaveLength(0)
  })

  it('answers 400 for a field of another template and for a non-text field', async () => {
    expect((await patch({ fields: [{ fieldId: 'f-elsewhere', defaultInsightType: 'win' }] })).status).toBe(400)
    expect((await patch({ fields: [{ fieldId: 'f-mood', defaultInsightType: 'win' }] })).status).toBe(400)
    expect(service.updates).toHaveLength(0)
  })

  it('merges only defaultInsightType, removing it for null', async () => {
    const response = await patch({
      fields: [
        { fieldId: 'f-best', defaultInsightType: 'win' },
        { fieldId: 'f-struggle', defaultInsightType: null },
      ],
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      fields: [
        { fieldId: 'f-best', defaultInsightType: 'win' },
        { fieldId: 'f-struggle', defaultInsightType: null },
      ],
    })
    expect(service.updates).toEqual([
      {
        payload: { config: { maxLength: 2000, defaultInsightType: 'win' } },
        filters: [['id', 'f-best'], ['template_id', 'tpl-sys']],
      },
      {
        payload: { config: { maxLength: 300 } },
        filters: [['id', 'f-struggle'], ['template_id', 'tpl-sys']],
      },
    ])
  })

  it('answers 500 without database detail when a read or write fails', async () => {
    service = fakeService({ template: systemTemplate, fields, failUpdate: true })
    let response = await patch({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] })
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'Insight defaults could not be saved.' })

    service = fakeService({ template: systemTemplate, fields, failRead: true })
    response = await patch({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] })
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'Insight defaults could not be saved.' })
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run "src/app/api/admin/templates"`
Expected: FAIL, `./route` does not exist.

- [ ] **Step 3: Implement the route**

Create `src/app/api/admin/templates/[id]/insight-defaults/route.ts`:

```ts
import { authenticatedAdminApi } from '@/lib/admin-api'
import { isInsightDefaultFieldType, isInsightType, withDefaultInsightType } from '@/lib/insights'
import { createServiceClient } from '@/lib/supabase/service'
import type { InsightType } from '@/lib/types'

const MAX_FIELDS = 50
const SAVE_ERROR = 'Insight defaults could not be saved.'

type DefaultChange = { fieldId: string; defaultInsightType: InsightType | null }
type FieldRow = { id: string; field_type: string; config: unknown }

function parseChanges(body: unknown): DefaultChange[] | null {
  if (!body || typeof body !== 'object') return null
  const fields = (body as { fields?: unknown }).fields
  if (!Array.isArray(fields) || fields.length === 0 || fields.length > MAX_FIELDS) return null

  const seen = new Set<string>()
  const changes: DefaultChange[] = []
  for (const item of fields) {
    if (!item || typeof item !== 'object') return null
    const { fieldId, defaultInsightType } = item as Record<string, unknown>
    if (typeof fieldId !== 'string' || !fieldId || seen.has(fieldId)) return null
    if (defaultInsightType !== null && !isInsightType(defaultInsightType)) return null
    seen.add(fieldId)
    changes.push({ fieldId, defaultInsightType })
  }
  return changes
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Sets the default insight type of text fields on a system template. System
 * templates are otherwise read-only, and the template_fields RLS policies are
 * not part of the repository migrations, so the write goes through the
 * service client after the trusted-admin check and touches only
 * `config.defaultInsightType`.
 */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await authenticatedAdminApi()
  if (auth.response) return auth.response

  const changes = parseChanges(await request.json().catch(() => null))
  if (!changes) return Response.json({ error: 'Invalid insight defaults.' }, { status: 400 })

  const service = createServiceClient()
  if (!service) return Response.json({ error: 'Insight defaults are not configured.' }, { status: 503 })

  const { id } = await context.params

  try {
    const { data: template, error: templateError } = await service
      .from('journal_templates')
      .select('id, is_system')
      .eq('id', id)
      .maybeSingle()
    if (templateError) throw templateError
    if (!template) return Response.json({ error: 'Template not found.' }, { status: 404 })
    if (!(template as { is_system: boolean }).is_system) {
      return Response.json({ error: 'Only system templates are edited here.' }, { status: 403 })
    }

    const { data: rows, error: fieldsError } = await service
      .from('template_fields')
      .select('id, field_type, config')
      .eq('template_id', id)
      .in('id', changes.map((change) => change.fieldId))
    if (fieldsError) throw fieldsError

    const byId = new Map(((rows ?? []) as FieldRow[]).map((row) => [row.id, row]))
    const invalid = changes.some((change) => {
      const row = byId.get(change.fieldId)
      return !row || !isInsightDefaultFieldType(row.field_type)
    })
    if (invalid) {
      return Response.json(
        { error: 'Only text fields of this template take an insight default.' },
        { status: 400 }
      )
    }

    for (const change of changes) {
      const row = byId.get(change.fieldId)!
      const config = withDefaultInsightType(isRecord(row.config) ? row.config : {}, change.defaultInsightType)
      const { error } = await service
        .from('template_fields')
        .update({ config })
        .eq('id', change.fieldId)
        .eq('template_id', id)
      if (error) throw error
    }

    return Response.json({ fields: changes })
  } catch {
    return Response.json({ error: SAVE_ERROR }, { status: 500 })
  }
}
```

- [ ] **Step 4: Run the route tests to verify they pass**

Run: `npx vitest run "src/app/api/admin/templates"`
Expected: PASS.

- [ ] **Step 5: Document**

1. `docs/routes.md`, admin API table, add after the row for `POST /api/admin/nutrition/foods/import`:

```markdown
| `PATCH /api/admin/templates/[id]/insight-defaults` | Trusted admin | Sets the default insight type of text fields on a system template |
```

2. `docs/backend/api.md`, add a new section directly after the section "## `POST /api/admin/nutrition/foods/import`" (after its last paragraph):

````markdown
## `PATCH /api/admin/templates/[id]/insight-defaults`

Sets the default insight type of `text`, `textarea` and `markdown` fields on a system template (`src/app/api/admin/templates/[id]/insight-defaults/route.ts`). Used by the "Insight defaults" dialog on the system template page; see [Journal and insights](../features/journal.md#templates).

Request:

```json
{
  "fields": [
    { "fieldId": "uuid", "defaultInsightType": "win" },
    { "fieldId": "uuid", "defaultInsightType": null }
  ]
}
```

`fields` holds 1 to 50 entries with distinct `fieldId`s. `defaultInsightType` is `learning`, `problem`, `idea`, `decision`, `win`, or `null` to remove the default.

The route writes with the service client and, for each field, merges only `config.defaultInsightType` into the stored `config` (removing the key for `null`). No other key or column changes. The writes are not one transaction: if one fails, earlier fields of the same request stay saved.

Responses:

- `200` with `{ "fields": [...] }`, the stored values.
- `400` invalid body, or a field that is missing, belongs to another template or is not a text field.
- `401` / `403` from the trusted-admin check.
- `403` when the template is not a system template.
- `404` unknown template.
- `500` `{ "error": "Insight defaults could not be saved." }` when a read or write fails; database error text is not returned.
- `503` without the service-role key.
````

3. `docs/backend/auth-security.md`: in the paragraph starting "Admin-only API routes (the nutrition food routes under `src/app/api/admin/nutrition/`)", change the parenthesis to "(the nutrition food routes under `src/app/api/admin/nutrition/` and `PATCH /api/admin/templates/[id]/insight-defaults`)", and append to the end of that paragraph: " The insight-defaults route uses that client to write `template_fields` rows of system templates, after checking that the template is a system template and limiting the write to `config.defaultInsightType`."

4. `docs/operations/testing.md`, section "### Journal", append to the "Insight defaults" bullet:

```markdown
 The admin route is covered in `src/app/api/admin/templates/[id]/insight-defaults/route.test.ts` (401/403 passed through, each invalid body, 503 without a service client, 404, 403 for a user template, foreign and non-text fields, a merge that keeps other config keys and removes the key for null, 500 without database detail).
```

- [ ] **Step 6: Verify and commit**

Run: `npx vitest run "src/app/api/admin/templates"`, `npx tsc --noEmit`, `npx eslint "src/app/api/admin/templates/[id]/insight-defaults/route.ts" "src/app/api/admin/templates/[id]/insight-defaults/route.test.ts"`
Expected: all clean.

```bash
git add "src/app/api/admin/templates" docs/routes.md docs/backend/api.md docs/backend/auth-security.md docs/operations/testing.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(admin): route to set insight defaults on system templates

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Insight defaults dialog on the system template page

**Files:**
- Create: `src/components/template-builder/system-insight-defaults-dialog.tsx`
- Create: `src/components/template-builder/system-insight-defaults-dialog.test.tsx`
- Modify: `src/app/(app)/journal/templates/[id]/edit/page.tsx`
- Modify: `docs/features/journal.md` ("## Templates"), `docs/operations/testing.md` ("### Journal" and "### Critical admin flows"), `docs/reference/repository-map.md`

**Interfaces:**
- Consumes: Task 2's `InsightDefaultSelect`; Task 3's route; Task 1's `isInsightDefaultFieldType`, `fieldDefaultInsightType`; `hasTrustedAdminRole(user)` and `showAdminUi(user)` (async) from `@/lib/admin`.
- Produces: `SystemInsightDefaultsDialog({ templateId: string; templateName: string; fields: InsightDefaultField[] })` and `type InsightDefaultField = { id: string; label: string; defaultInsightType: InsightType | null }`.

- [ ] **Step 1: Write the failing dialog tests**

Create `src/components/template-builder/system-insight-defaults-dialog.test.tsx`:

```tsx
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  SystemInsightDefaultsDialog,
  type InsightDefaultField,
} from '@/components/template-builder/system-insight-defaults-dialog'

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn(), back: vi.fn() }) }))

const fetchMock = vi.fn()

const fields: InsightDefaultField[] = [
  { id: 'f-best', label: 'Best moment of the week', defaultInsightType: null },
  { id: 'f-struggle', label: 'Biggest struggle this week', defaultInsightType: 'problem' },
]

function renderDialog(list: InsightDefaultField[] = fields) {
  render(<SystemInsightDefaultsDialog templateId="tpl-sys" templateName="Weekly Review" fields={list} />)
  fireEvent.click(screen.getByRole('button', { name: 'Insight defaults' }))
}

function selectFor(label: string) {
  return screen.getByRole('combobox', { name: label }) as HTMLSelectElement
}

beforeEach(() => {
  refresh.mockReset()
  fetchMock.mockReset().mockResolvedValue(Response.json({ fields: [] }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('SystemInsightDefaultsDialog', () => {
  it('lists each text field with its current default', async () => {
    renderDialog()
    expect(await screen.findByRole('heading', { name: 'Insight defaults' })).toBeTruthy()
    expect(screen.getByText('New entries of Weekly Review start with these marks.')).toBeTruthy()
    expect(selectFor('Best moment of the week').value).toBe('')
    expect(selectFor('Biggest struggle this week').value).toBe('problem')
  })

  it('says so when the journal has no text fields, without a save button', async () => {
    renderDialog([])
    expect(await screen.findByText('This journal has no text fields.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })

  it('sends only the changed fields, then closes and refreshes', async () => {
    renderDialog()
    fireEvent.change(selectFor('Best moment of the week'), { target: { value: 'win' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })

    expect(fetchMock).toHaveBeenCalledWith('/api/admin/templates/tpl-sys/insight-defaults', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] }),
    })
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Insight defaults' })).toBeNull())
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('closes without a request when nothing changed', async () => {
    renderDialog()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })
    expect(fetchMock).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Insight defaults' })).toBeNull())
  })

  it('keeps the dialog open with the chosen values and shows the error', async () => {
    fetchMock.mockResolvedValue(Response.json({ error: 'Insight defaults could not be saved.' }, { status: 500 }))
    renderDialog()
    fireEvent.change(selectFor('Biggest struggle this week'), { target: { value: '' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })

    expect((await screen.findByRole('alert')).textContent).toBe('Insight defaults could not be saved.')
    expect(selectFor('Biggest struggle this week').value).toBe('')
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy()
    expect(refresh).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/components/template-builder/system-insight-defaults-dialog.test.tsx`
Expected: FAIL, the module does not exist.

- [ ] **Step 3: Implement the dialog**

Create `src/components/template-builder/system-insight-defaults-dialog.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { InsightDefaultSelect } from '@/components/template-builder/insight-default-select'
import type { InsightType } from '@/lib/types'

export type InsightDefaultField = {
  id: string
  label: string
  defaultInsightType: InsightType | null
}

interface SystemInsightDefaultsDialogProps {
  templateId: string
  templateName: string
  /** The template's text, textarea and markdown fields, in sort order. */
  fields: InsightDefaultField[]
}

const SAVE_ERROR = 'Insight defaults could not be saved.'

function storedValues(fields: InsightDefaultField[]): Record<string, InsightType | null> {
  return Object.fromEntries(fields.map((field) => [field.id, field.defaultInsightType]))
}

/**
 * Admin-only: sets which insight type new answers of a system template's text
 * fields start with. Everything else about a system template stays locked.
 */
export function SystemInsightDefaultsDialog({ templateId, templateName, fields }: SystemInsightDefaultsDialogProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [values, setValues] = useState(() => storedValues(fields))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function handleOpenChange(next: boolean) {
    if (next) {
      setValues(storedValues(fields))
      setError(null)
    }
    setOpen(next)
  }

  async function save() {
    const changes = fields
      .filter((field) => values[field.id] !== field.defaultInsightType)
      .map((field) => ({ fieldId: field.id, defaultInsightType: values[field.id] }))
    if (changes.length === 0) {
      setOpen(false)
      return
    }

    setSaving(true)
    setError(null)
    try {
      const response = await fetch(`/api/admin/templates/${templateId}/insight-defaults`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: changes }),
      })
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null
        setError(body?.error ?? SAVE_ERROR)
        return
      }
      setOpen(false)
      router.refresh()
    } catch {
      setError(SAVE_ERROR)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button type="button" variant="outline" size="sm" />}>
        Insight defaults
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Insight defaults</DialogTitle>
          <DialogDescription>New entries of {templateName} start with these marks.</DialogDescription>
        </DialogHeader>

        {fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">This journal has no text fields.</p>
        ) : (
          <div className="space-y-4">
            {fields.map((field) => (
              <div key={field.id} className="space-y-2">
                <Label htmlFor={`insight-default-${field.id}`}>{field.label}</Label>
                <InsightDefaultSelect
                  id={`insight-default-${field.id}`}
                  value={values[field.id] ?? null}
                  disabled={saving}
                  onChange={(value) => setValues((current) => ({ ...current, [field.id]: value }))}
                />
              </div>
            ))}
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          {fields.length > 0 && (
            <Button type="button" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
```

- [ ] **Step 4: Run the dialog tests to verify they pass**

Run: `npx vitest run src/components/template-builder/system-insight-defaults-dialog.test.tsx`
Expected: PASS.

- [ ] **Step 5: Show the button on the system template page**

In `src/app/(app)/journal/templates/[id]/edit/page.tsx`:

1. Add imports:

```tsx
import { hasTrustedAdminRole, showAdminUi } from '@/lib/admin'
import { fieldDefaultInsightType, isInsightDefaultFieldType } from '@/lib/insights'
import { SystemInsightDefaultsDialog } from '@/components/template-builder/system-insight-defaults-dialog'
```

2. After the `builderFields` mapping, add:

```tsx
  // Admins may set only the insight defaults of a system template. The route
  // accepts the trusted role alone, and preview mode hides admin UI.
  const canEditInsightDefaults =
    isSystem && hasTrustedAdminRole(user) && (await showAdminUi(user))
  const insightDefaultFields = (fields ?? [])
    .filter((f) => isInsightDefaultFieldType(f.field_type))
    .map((f) => ({ id: f.id, label: f.label, defaultInsightType: fieldDefaultInsightType(f) }))
```

3. Replace the header block

```tsx
        <div>
          <h1 className="text-2xl font-bold">
```

through its closing `</div>` (the one after the description `<p>`) with:

```tsx
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">
              {isSystem ? `Duplicate: ${template.name}` : 'Edit Template'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isSystem
                ? 'System templates can\'t be edited directly. This will create a copy.'
                : 'Modify your template fields, then save.'}
            </p>
          </div>
          {canEditInsightDefaults && (
            <SystemInsightDefaultsDialog
              templateId={template.id}
              templateName={template.name}
              fields={insightDefaultFields}
            />
          )}
        </div>
```

- [ ] **Step 6: Document**

1. `docs/features/journal.md`, section "## Templates": after the paragraph added in Task 2 ("In the field editor …"), add:

```markdown
System templates stay read-only, with one exception for admins. On a system template's page (`src/app/(app)/journal/templates/[id]/edit/page.tsx`), a user with the trusted `admin` role who is not previewing as a normal user (`hasTrustedAdminRole` and `showAdminUi`) sees an "Insight defaults" button. It opens `src/components/template-builder/system-insight-defaults-dialog.tsx`, which lists the template's text fields, each with the same select. Save sends only the changed fields to [`PATCH /api/admin/templates/[id]/insight-defaults`](../backend/api.md#patch-apiadmintemplatesidinsight-defaults); with nothing changed it just closes. On success the dialog closes and the page refreshes; on error the message shows inside the dialog and the chosen values stay. A template without text fields shows "This journal has no text fields."
```

2. `docs/operations/testing.md`, section "### Journal", append to the "Insight defaults" bullet:

```markdown
 The admin dialog is covered in `src/components/template-builder/system-insight-defaults-dialog.test.tsx` (rows with current values, the empty state, only changed fields sent, close and refresh, no request without changes, the error kept in the open dialog). Who sees the button on the system template page is not covered by an automated test.
```

3. `docs/operations/testing.md`, section "### Critical admin flows": add a bullet at the end of its list:

```markdown
- On a system journal template (for example Evening Review), "Insight defaults" appears for a trusted admin and not in "preview as user"; a saved default shows as the marker chip in a new entry of that journal once there is text.
```

4. `docs/reference/repository-map.md`, row `template-builder/`: change the description to `Journal template builder, including the insight-default select and the admin dialog for system template insight defaults`.

- [ ] **Step 7: Full verification and commit**

Run: `npx vitest run`, `npx tsc --noEmit`, `npx eslint src/components/template-builder/system-insight-defaults-dialog.tsx src/components/template-builder/system-insight-defaults-dialog.test.tsx "src/app/(app)/journal/templates/[id]/edit/page.tsx"`, `git diff master -- docs/README.md`
Expected: the whole suite passes; tsc and eslint clean; the README diff is empty.

```bash
git add src/components/template-builder/system-insight-defaults-dialog.tsx src/components/template-builder/system-insight-defaults-dialog.test.tsx "src/app/(app)/journal/templates/[id]/edit/page.tsx" docs/features/journal.md docs/operations/testing.md docs/reference/repository-map.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(journal): let admins set insight defaults on system templates

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
