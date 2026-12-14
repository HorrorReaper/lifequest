# Journal Step Shell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Journals are filled in through the same step shell as the Daily Planning wizard on `/plan`, with the ritual's icon in the header.

**Architecture:** Extract the header, progress bar, body container and footer frame of `TodayPlanner` into `StepFlowShell` (`src/components/ui/step-flow-shell.tsx`). `TodayPlanner` and `EntryForm` both render through it and keep their own footer buttons. `FieldRenderer` gains an `external` label placement so the journal can show the question as the page heading.

**Tech Stack:** Next.js 16 (App Router), React, TypeScript, Tailwind, lucide-react, framer-motion, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-14-journal-step-shell-design.md`

## Global Constraints

- Variant **A with icon**: Daily Planning layout as it is, with the ritual icon in the header. No tinted header, no ritual intro card.
- The planner must look and behave exactly as before (normal mode, edit mode with "Edit today's plan" and save state, hidden progress in edit mode, embedded variant).
- The journal's Save button and Next button stay two separately keyed elements, never one button whose `type` flips (see the comment in `src/components/journal/journal-navigation.tsx`, which moves into `entry-form.tsx` in Task 4).
- Diary editor (`/journal/diary`) is untouched. The success screen is only placed inside the shell; its redesign is a later sub-project.
- Unchanged journal behaviour: drafts and restore, required checks via `advanceJournalStep`, discard dialog, XP and streak notification, insight marking, metrics block, Notion/Calendar sync requests, editing an existing entry.
- Copy (exact): header subtitle `Reflection · +{xp_reward} XP · {Weekday, Month D}`; status `Step {n} of {m}`; footer left `Journal` on the first step, `Back` after; footer right `Next`, last step `Save Reflection`, while saving `Saving…`; under the answer card the field description, or `Required.` for a required field without a description.
- Project rules (`AGENTS.md`): reuse components first; document every change in `docs/` in the same change; never touch the "Last verified" line in `docs/README.md`.
- Commits: `git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit`, message ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push.
- Test command: `npx vitest run <files>`. Type check: `npx tsc --noEmit`. Lint changed files: `npx eslint <files>`.

---

### Task 1: `StepFlowShell` component

**Files:**
- Create: `src/components/ui/step-flow-shell.tsx`
- Test: `src/components/ui/step-flow-shell.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  export interface StepFlowShellProps {
    title: ReactNode
    subtitle?: ReactNode
    /** Rendered inside a small rounded tile left of the title, aria-hidden. */
    icon?: ReactNode
    /** Right-hand header slot, e.g. "Step 2 of 5" or a save state. */
    status?: ReactNode
    closeLabel: string
    onClose: () => void
    stepCount: number
    /** Zero-based; segments 0..activeStep are filled. */
    activeStep: number
    hideProgress?: boolean
    /** Rounded, non-sticky variant used when the planner is embedded. */
    embedded?: boolean
    /** Footer content (buttons). The shell lays them out with justify-between. No footer when omitted. */
    footer?: ReactNode
    children: ReactNode
  }
  export function StepFlowShell(props: StepFlowShellProps): JSX.Element
  ```

- [ ] **Step 1: Write the failing test**

`src/components/ui/step-flow-shell.test.tsx`:

```tsx
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StepFlowShell } from '@/components/ui/step-flow-shell'

afterEach(cleanup)

function renderShell(props: Partial<React.ComponentProps<typeof StepFlowShell>> = {}) {
  const onClose = vi.fn()
  const utils = render(
    <StepFlowShell
      title="Evening Review"
      subtitle="Reflection · +25 XP · Monday, December 14"
      icon="🌙"
      status="Step 2 of 4"
      closeLabel="Close reflection"
      onClose={onClose}
      stepCount={4}
      activeStep={1}
      footer={<button type="button">Next</button>}
      {...props}
    >
      <p>Body content</p>
    </StepFlowShell>
  )
  return { ...utils, onClose }
}

function segments(container: HTMLElement) {
  return Array.from(container.querySelectorAll('[data-testid="step-flow-progress"] > span'))
}

describe('StepFlowShell', () => {
  it('renders title, subtitle, icon, status, body and footer', () => {
    renderShell()
    expect(screen.getByText('Evening Review')).toBeTruthy()
    expect(screen.getByText('Reflection · +25 XP · Monday, December 14')).toBeTruthy()
    expect(screen.getByTestId('step-flow-icon').textContent).toBe('🌙')
    expect(screen.getByText('Step 2 of 4')).toBeTruthy()
    expect(screen.getByText('Body content')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy()
  })

  it('calls onClose from the X button with the given label', () => {
    const { onClose } = renderShell()
    fireEvent.click(screen.getByRole('button', { name: 'Close reflection' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('draws one segment per step and fills up to the active step', () => {
    const { container } = renderShell()
    const bars = segments(container)
    expect(bars).toHaveLength(4)
    expect(bars.map((bar) => bar.getAttribute('data-filled'))).toEqual(['true', 'true', 'false', 'false'])
  })

  it('draws at least one segment for a flow without steps', () => {
    const { container } = renderShell({ stepCount: 0, activeStep: 0 })
    expect(segments(container)).toHaveLength(1)
  })

  it('hides the progress bar with hideProgress', () => {
    const { container } = renderShell({ hideProgress: true })
    expect(container.querySelector('[data-testid="step-flow-progress"]')).toBeNull()
  })

  it('renders no icon tile, subtitle or footer when they are omitted', () => {
    const { container } = renderShell({ icon: undefined, subtitle: undefined, footer: undefined })
    expect(screen.queryByTestId('step-flow-icon')).toBeNull()
    expect(container.querySelector('footer')).toBeNull()
  })

  it('uses a main element normally and a div when embedded', () => {
    const { container, rerender, onClose } = renderShell()
    expect(container.firstElementChild?.tagName).toBe('MAIN')
    rerender(
      <StepFlowShell title="t" closeLabel="c" onClose={onClose} stepCount={1} activeStep={0} embedded>
        <p>x</p>
      </StepFlowShell>
    )
    expect(container.firstElementChild?.tagName).toBe('DIV')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/ui/step-flow-shell.test.tsx`
Expected: FAIL, cannot resolve `@/components/ui/step-flow-shell`.

- [ ] **Step 3: Write the implementation**

`src/components/ui/step-flow-shell.tsx` (class names copied from `TodayPlanner.tsx` lines ~959–1036 and ~1363–1407 so the planner looks identical):

```tsx
'use client'

import type { ReactNode } from 'react'
import { X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface StepFlowShellProps {
  title: ReactNode
  subtitle?: ReactNode
  /** Rendered inside a small rounded tile left of the title, aria-hidden. */
  icon?: ReactNode
  /** Right-hand header slot, e.g. "Step 2 of 5" or a save state. */
  status?: ReactNode
  closeLabel: string
  onClose: () => void
  stepCount: number
  /** Zero-based; segments 0..activeStep are filled. */
  activeStep: number
  hideProgress?: boolean
  /** Rounded, non-sticky variant used when the planner is embedded. */
  embedded?: boolean
  /** Footer content (buttons). The shell lays them out with justify-between. No footer when omitted. */
  footer?: ReactNode
  children: ReactNode
}

/**
 * The frame of a step-by-step flow: close button, title, status and a
 * segmented progress bar on top, the step in the middle, the actions at the
 * bottom (fixed on phones). Shared by the Daily Planning wizard and the
 * journal so both read as the same kind of screen. Holds layout only.
 */
export function StepFlowShell({
  title,
  subtitle,
  icon,
  status,
  closeLabel,
  onClose,
  stepCount,
  activeStep,
  hideProgress = false,
  embedded = false,
  footer,
  children,
}: StepFlowShellProps) {
  const Container = embedded ? 'div' : 'main'
  const segmentCount = Math.max(stepCount, 1)

  return (
    <Container
      className={cn(
        'bg-[radial-gradient(circle_at_top_left,hsl(var(--primary)/0.12),transparent_38%),hsl(var(--background))]',
        embedded ? 'rounded-3xl border pb-28 sm:pb-6' : 'min-h-svh pb-28 sm:pb-10'
      )}
    >
      <header
        className={cn(
          'border-b bg-background/92 backdrop-blur-xl',
          embedded ? 'rounded-t-3xl' : 'sticky top-0 z-30'
        )}
      >
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 sm:px-8">
          <Button type="button" variant="ghost" size="icon" aria-label={closeLabel} onClick={onClose}>
            <X className="size-5" />
          </Button>
          {icon != null && (
            <span
              aria-hidden="true"
              data-testid="step-flow-icon"
              className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-xl"
            >
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{title}</p>
            {subtitle != null && <p className="truncate text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          {status}
        </div>
        {!hideProgress && (
          <div
            data-testid="step-flow-progress"
            className="grid h-1 gap-1 px-4 sm:px-8"
            style={{ gridTemplateColumns: `repeat(${segmentCount}, 1fr)` }}
            aria-hidden="true"
          >
            {Array.from({ length: segmentCount }, (_, index) => (
              <span
                key={index}
                data-filled={index <= activeStep ? 'true' : 'false'}
                className={cn('rounded-full transition-colors', index <= activeStep ? 'bg-primary' : 'bg-muted')}
              />
            ))}
          </div>
        )}
      </header>

      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-10">{children}</div>

      {footer != null && (
        <footer className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/94 px-4 pb-[calc(0.75rem+var(--safe-area-bottom))] pt-3 backdrop-blur-xl sm:static sm:border-0 sm:bg-transparent sm:px-8 sm:pb-8 sm:backdrop-blur-none">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">{footer}</div>
        </footer>
      )}
    </Container>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/ui/step-flow-shell.test.tsx`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/ui/step-flow-shell.tsx src/components/ui/step-flow-shell.test.tsx
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(ui): add StepFlowShell for step-by-step flows

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: `TodayPlanner` renders through `StepFlowShell`

**Files:**
- Modify: `src/components/planning/TodayPlanner.tsx` (render return, ~lines 959–1497)
- Modify: `docs/features/planning-tasks-habits.md` (the paragraph at ~line 13 about the header)
- Test (unchanged, must pass): `src/components/planning/TodayPlanner.test.tsx`, `src/components/planning/TodayPlanScreen.test.tsx`

**Interfaces:**
- Consumes: `StepFlowShell` and `StepFlowShellProps` from Task 1.

A pure refactor: no visible change, no test expectation changes.

- [ ] **Step 1: Run the planner tests as the baseline**

Run: `npx vitest run src/components/planning/TodayPlanner.test.tsx src/components/planning/TodayPlanScreen.test.tsx`
Expected: PASS. Note the count.

- [ ] **Step 2: Replace the frame**

In `TodayPlanner.tsx`:

1. Add `import { StepFlowShell } from "@/components/ui/step-flow-shell";` next to the other `@/components/ui/*` imports.
2. Delete `const Container = embedded ? "div" : "main";`.
3. Just before `return (`, build the status and footer from the markup that is there today (move it, do not rewrite it):

```tsx
  const headerStatus = editMode ? (
    // the existing <span role="status" …>…</span> block, unchanged
  ) : (
    <span className="text-right text-sm font-medium text-muted-foreground">
      <span className="hidden sm:inline">{STEPS[step].label} · </span>
      Step {step + 1} of {STEPS.length}
    </span>
  );

  const footerActions = (
    <>
      {/* the existing ghost "Dashboard"/"Back" <Button>, unchanged */}
      {/* the existing editMode ? Save plan : step < last ? Next : Save plan ternary, unchanged */}
    </>
  );
```

4. Replace the `<Container …>` root, its `<header>…</header>`, the `<div className="mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-10">` wrapper and the `<footer>…</footer>` with:

```tsx
  return (
    <StepFlowShell
      embedded={embedded}
      closeLabel="Close daily planning"
      onClose={requestClose}
      title={editMode ? "Edit today's plan" : "Today's Plan"}
      subtitle={dateLabel}
      status={headerStatus}
      stepCount={STEPS.length}
      activeStep={step}
      hideProgress={editMode}
      footer={footerActions}
    >
      {/* everything that was inside the max-w-5xl body div, unchanged */}
      {/* then BlockEditorDialog, AddToDayDialog and the close Dialog, unchanged (they portal) */}
    </StepFlowShell>
  );
```

Remove the `X` icon import if nothing else in the file uses it.

- [ ] **Step 3: Run the planner tests**

Run: `npx vitest run src/components/planning/TodayPlanner.test.tsx src/components/planning/TodayPlanScreen.test.tsx`
Expected: PASS with the same count as Step 1. If a test fails, fix the refactor, not the test.

- [ ] **Step 4: Type check and lint**

Run: `npx tsc --noEmit` and `npx eslint src/components/planning/TodayPlanner.tsx src/components/ui/step-flow-shell.tsx`
Expected: no errors.

- [ ] **Step 5: Docs**

In `docs/features/planning-tasks-habits.md`, append to the paragraph that starts "The step order lives in `src/components/planning/planner-steps.ts`":

> The header (close button, title, date, step status, progress bar) and the footer frame come from `StepFlowShell` (`src/components/ui/step-flow-shell.tsx`), which the journal uses too; the planner passes its own status and footer buttons.

- [ ] **Step 6: Commit**

```bash
git add src/components/planning/TodayPlanner.tsx docs/features/planning-tasks-habits.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "refactor(planning): render TodayPlanner through StepFlowShell

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: `FieldRenderer` external label placement

**Files:**
- Modify: `src/components/journal/field-renderer.tsx` (props ~line 33, interactive wrapper ~lines 94–108)
- Test: `src/components/journal/field-renderer.test.tsx` (new)

**Interfaces:**
- Produces: `FieldRendererProps.labelPlacement?: 'inline' | 'external'` (default `'inline'`). With `'external'` the card and the input render, the label, required star and description do not. Accessible names of inputs are unchanged (`aria-label={field.label}` on text and textarea, `label` on the slider).

- [ ] **Step 1: Write the failing test**

`src/components/journal/field-renderer.test.tsx`:

```tsx
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FieldRenderer } from '@/components/journal/field-renderer'
import type { FieldValue, TemplateField } from '@/lib/types'

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))

afterEach(cleanup)

const field = {
  id: 'field-win',
  template_id: 'tpl-1',
  field_type: 'textarea',
  label: 'What was your biggest win today?',
  description: 'One sentence is enough.',
  placeholder: null,
  is_required: true,
  sort_order: 0,
  config: {},
  created_at: '2026-10-01T08:00:00Z',
} as TemplateField

const empty: FieldValue = {
  field_id: 'field-win',
  value_text: null,
  value_number: null,
  value_boolean: null,
  value_json: null,
}

describe('FieldRenderer label placement', () => {
  it('shows label, star and description inline by default', () => {
    render(<FieldRenderer field={field} value={empty} onChange={() => {}} />)
    expect(screen.getByText('What was your biggest win today?')).toBeTruthy()
    expect(screen.getByText('*')).toBeTruthy()
    expect(screen.getByText('One sentence is enough.')).toBeTruthy()
  })

  it('leaves label, star and description out when placed externally', () => {
    render(<FieldRenderer field={field} value={empty} onChange={() => {}} labelPlacement="external" />)
    expect(screen.queryByText('What was your biggest win today?')).toBeNull()
    expect(screen.queryByText('*')).toBeNull()
    expect(screen.queryByText('One sentence is enough.')).toBeNull()
  })

  it('keeps the input named by the label when placed externally', () => {
    render(<FieldRenderer field={field} value={empty} onChange={() => {}} labelPlacement="external" />)
    expect(screen.getByRole('textbox', { name: 'What was your biggest win today?' })).toBeTruthy()
  })
})
```

If importing `FieldRenderer` pulls in modules that need more mocks (e.g. `next/navigation`), add `vi.mock` lines for them in this file the same way `src/components/journal/entry-form.test.tsx` does.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/journal/field-renderer.test.tsx`
Expected: the "external" tests FAIL (label still rendered); the default test passes.

- [ ] **Step 3: Implement**

In `field-renderer.tsx`:

```tsx
interface FieldRendererProps {
  field: TemplateField
  value: FieldValue
  onChange: (value: FieldValue) => void
  disabled?: boolean
  suggestedInsightTags?: string[]
  /**
   * 'inline' (default): the card shows the label, required star and
   * description above the input. 'external': the caller shows the question
   * itself (the journal's step heading), so the card holds only the input.
   * Inputs keep their aria-label either way.
   */
  labelPlacement?: 'inline' | 'external'
}
```

Destructure `labelPlacement = 'inline'` and wrap the existing label block of the interactive wrapper:

```tsx
      {labelPlacement === 'inline' && (
        <div className="space-y-1.5">
          {/* existing <label> with star and the description <p>, unchanged */}
        </div>
      )}
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/components/journal/field-renderer.test.tsx src/components/journal/entry-form.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/journal/field-renderer.tsx src/components/journal/field-renderer.test.tsx
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(journal): let FieldRenderer leave the label to the caller

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: `EntryForm` in the shell

**Files:**
- Modify: `src/components/journal/entry-form.tsx` (imports; success branch ~lines 810–915; form render ~lines 917–1125)
- Modify: `src/app/(app)/journal/new/[templateId]/page.tsx` (wrapper divs ~lines 88–112)
- Modify: `src/app/(app)/journal/[entryId]/page.tsx` (wrapper divs and the desktop "← Back" + date header ~lines 113–135)
- Delete: `src/components/journal/journal-navigation.tsx`, `src/components/journal/journal-navigation.test.tsx` (only `entry-form.tsx` imports it)
- Modify: `src/components/journal/entry-form.test.tsx` (new describe block)
- Modify: `docs/features/journal.md`

**Interfaces:**
- Consumes: `StepFlowShell` (Task 1); `FieldRenderer` `labelPlacement="external"` (Task 3); existing `buildJournalSteps` steps with `{ id, fields, answerField }`, `JournalStepPanel` (`section` with `data-active`), `requestClose`, `handleNextStep`, `handleSubmit`, `formatDateOnly(dateKey, options)` from `@/lib/dates`.

- [ ] **Step 1: Write the failing tests**

Append to `src/components/journal/entry-form.test.tsx` (add `within` to the `@testing-library/react` import):

```tsx
describe('EntryForm step layout', () => {
  const firstField = {
    ...numberField,
    id: 'field-win',
    field_type: 'textarea',
    label: 'What was your biggest win today?',
    is_required: true,
    description: null,
    sort_order: 0,
  } as TemplateField
  const secondField = {
    ...numberField,
    id: 'field-learn',
    field_type: 'textarea',
    label: 'What did you learn?',
    is_required: false,
    description: 'Optional, but it helps later.',
    sort_order: 1,
  } as TemplateField

  function activePanel() {
    return document.querySelector('section[data-active="true"]') as HTMLElement
  }

  function renderSteps() {
    return renderForm({ fields: [firstField, secondField], linkedMetrics: [] })
  }

  it('shows the ritual, XP, date and step count in the header', () => {
    renderSteps()
    expect(screen.getByText('Morning')).toBeTruthy()
    expect(screen.getByText('Reflection · +10 XP · Sunday, November 1')).toBeTruthy()
    expect(screen.getByText('Step 1 of 2')).toBeTruthy()
    expect(screen.getByTestId('step-flow-icon').textContent).toBe('☀️')
  })

  it('uses the question as the heading of the step', () => {
    renderSteps()
    expect(within(activePanel()).getByRole('heading', { level: 1 }).textContent).toBe(
      'What was your biggest win today?'
    )
  })

  it('says Required. under a required answer without a description', () => {
    renderSteps()
    expect(within(activePanel()).getByText('Required.')).toBeTruthy()
  })

  it('offers Journal on the first step, then Back and Save Reflection on the last', () => {
    renderSteps()
    expect(screen.getByRole('button', { name: 'Journal' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Next' }).getAttribute('type')).toBe('button')

    fireEvent.change(within(activePanel()).getByRole('textbox'), { target: { value: 'Shipped it' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))

    expect(screen.getByText('Step 2 of 2')).toBeTruthy()
    expect(within(activePanel()).getByText('Optional, but it helps later.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Save Reflection' }).getAttribute('type')).toBe('submit')
  })

  it('asks before closing with unsaved changes', () => {
    renderSteps()
    fireEvent.change(within(activePanel()).getByRole('textbox'), { target: { value: 'Draft' } })
    fireEvent.click(screen.getByRole('button', { name: 'Close reflection' }))
    expect(screen.getByText('Keep this reflection?')).toBeTruthy()
  })

  it('leaves straight away from Journal when nothing was typed', () => {
    routerBack.mockClear()
    renderSteps()
    fireEvent.click(screen.getByRole('button', { name: 'Journal' }))
    expect(routerBack).toHaveBeenCalledTimes(1)
  })
})
```

Also update the existing `save()` helper's comment (there is now one footer): keep `getAllByRole(...)[0]` or switch to `getByRole`; both work.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/journal/entry-form.test.tsx`
Expected: the new "step layout" tests FAIL; the existing tests pass.

- [ ] **Step 3: Rewrite the form render**

In `entry-form.tsx`:

1. Imports: add `import { StepFlowShell } from '@/components/ui/step-flow-shell'`, `import { formatDateOnly } from '@/lib/dates'` (merge with the existing `dateInTimezone` import), and `ArrowLeft, ArrowRight, BookOpenCheck` to the lucide import. Remove the `JournalNavigation` import and `JournalStepProgress` from the `./journal-wizard` import. Remove `X` from lucide if unused afterwards.

2. Above the success branch, derive:

```tsx
  const stepCount = Math.max(steps.length, 1)
  const stepNumber = Math.min(activeStep + 1, stepCount)
  const isFinalStep = activeStep >= stepCount - 1
  const dateLabel = formatDateOnly(entryDate ?? serverToday, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })

  function goBack() {
    setFieldErrorId(null)
    setActiveStep((current) => Math.max(current - 1, 0))
  }
```

3. Success branch: wrap the existing `motion.div` in the shell, and drop its phone-only classes (`max-md:min-h-svh max-md:justify-center max-md:rounded-none max-md:border-0`); its content stays as it is.

```tsx
  if (submitted) {
    return (
      <StepFlowShell
        icon={template.icon}
        title={template.name}
        subtitle={dateLabel}
        closeLabel="Close reflection"
        onClose={() => router.push(returnTo?.href ?? '/journal')}
        stepCount={stepCount}
        activeStep={stepCount - 1}
        hideProgress
      >
        {/* existing <motion.div …> success card, classes trimmed as above */}
      </StepFlowShell>
    )
  }
```

4. Replace the whole `<form …>…</form>` (phone header, desktop header card, `<main>`, both navigation bars) with:

```tsx
      <form onSubmit={handleSubmit}>
        <StepFlowShell
          icon={template.icon}
          title={template.name}
          subtitle={`Reflection · +${template.xp_reward} XP · ${dateLabel}`}
          status={
            <span className="text-right text-sm font-medium text-muted-foreground">
              Step {stepNumber} of {stepCount}
            </span>
          }
          closeLabel="Close reflection"
          onClose={requestClose}
          stepCount={stepCount}
          activeStep={activeStep}
          footer={
            <>
              <Button
                type="button"
                variant="ghost"
                size="lg"
                onClick={activeStep === 0 ? requestClose : goBack}
                disabled={submitting}
              >
                <ArrowLeft className="mr-1.5 size-4" />
                {activeStep === 0 ? 'Journal' : 'Back'}
              </Button>
              {/* Separate keys, so these are two elements, never one <button> whose
                  type flips. With one, tapping Next on the second-to-last step
                  re-rendered it as type="submit" before the browser ran the tap's
                  default action, and that same tap saved the entry instead of
                  showing the last step. */}
              {isFinalStep ? (
                <Button key="save" type="submit" size="lg" className="h-12" disabled={submitting}>
                  <BookOpenCheck className="mr-1.5 size-4" />
                  {submitting ? 'Saving…' : 'Save Reflection'}
                </Button>
              ) : (
                <Button
                  key="next"
                  type="button"
                  size="lg"
                  className="h-12"
                  onClick={handleNextStep}
                  disabled={submitting}
                >
                  Next
                  <ArrowRight className="ml-1.5 size-4" />
                </Button>
              )}
            </>
          }
        >
          {steps.map((step, stepIndex) => {
            const headingId = `journal-step-${step.id}`
            const answer = step.answerField
            const hint = answer ? answer.description || (answer.is_required ? 'Required.' : null) : null

            return (
              <JournalStepPanel key={step.id} active={stepIndex === activeStep}>
                <div aria-labelledby={answer ? headingId : undefined} role="group" className="space-y-4">
                  {(prompt || answer) && (
                    <div className="mb-7 max-w-2xl">
                      {prompt && (
                        <p className="mb-2 text-sm leading-6 text-muted-foreground">
                          <span className="mr-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                            Today&apos;s question
                          </span>
                          {prompt}
                        </p>
                      )}
                      {answer && (
                        <h1
                          id={headingId}
                          className="text-[1.75rem] leading-tight font-semibold tracking-tight sm:text-[2rem]"
                        >
                          {answer.label}
                        </h1>
                      )}
                    </div>
                  )}

                  <div className="mx-auto max-w-2xl space-y-4">
                    {step.fields.map((field, fieldIndex) => (
                      <motion.div
                        key={field.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: fieldIndex * 0.04 }}
                      >
                        <FieldRenderer
                          field={field}
                          value={
                            values[field.id] ?? {
                              field_id: field.id,
                              value_text: null,
                              value_number: null,
                              value_boolean: null,
                              value_json: null,
                            }
                          }
                          onChange={(val) => updateValue(field.id, val)}
                          disabled={false}
                          suggestedInsightTags={suggestedInsightTags}
                          labelPlacement={field.id === answer?.id ? 'external' : 'inline'}
                        />
                        {field.id === answer?.id && hint && (
                          <p className="mt-3 text-sm text-muted-foreground">{hint}</p>
                        )}
                        {fieldErrorId === field.id && (
                          <p
                            role="alert"
                            className="mt-3 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive"
                          >
                            {journalFieldProblem(field, values[field.id]) ??
                              'This prompt is required before you continue.'}
                          </p>
                        )}
                      </motion.div>
                    ))}
                  </div>
                </div>
              </JournalStepPanel>
            )
          })}

          <div className="mx-auto max-w-2xl space-y-4">
            {/* existing Metrics block JournalStepPanel, unchanged */}
            {/* existing {error && …} alert, unchanged */}
            {/* existing previewBonusXp note, unchanged */}
          </div>
        </StepFlowShell>
      </form>
```

`JournalDiscardDialog` stays after the form, unchanged.

- [ ] **Step 4: Unwrap the pages**

- `src/app/(app)/journal/new/[templateId]/page.tsx`: return the `<EntryForm … />` directly, without the two wrapper `div`s (the shell supplies `min-h-svh`, background and width).
- `src/app/(app)/journal/[entryId]/page.tsx`: same, and delete the desktop header block (`{/* Back + Date Header */}` with "← Back", the formatted date and "+N XP earned"); the shell's header now carries name and date. Remove imports that become unused (`Link`, `Button`, `formatDateOnly` if unused).

- [ ] **Step 5: Delete `JournalNavigation`**

```bash
git rm src/components/journal/journal-navigation.tsx src/components/journal/journal-navigation.test.tsx
```

Confirm nothing else imports it: `grep -rn "journal-navigation" src` returns nothing.

- [ ] **Step 6: Run tests, type check, lint**

Run: `npx vitest run src/components/journal src/components/ui/step-flow-shell.test.tsx src/components/planning`
Expected: PASS.
Run: `npx tsc --noEmit`
Expected: no errors.
Run: `npx eslint src/components/journal/entry-form.tsx "src/app/(app)/journal/new/[templateId]/page.tsx" "src/app/(app)/journal/[entryId]/page.tsx" src/components/journal/field-renderer.tsx`
Expected: no errors.

- [ ] **Step 7: Docs**

In `docs/features/journal.md`:
- Rewrite the `### Mobile wizard` section (around line 71) as `### Step layout`, describing: journals render through `StepFlowShell` (`src/components/ui/step-flow-shell.tsx`), the same frame as `/plan`, on phone and desktop alike; header with ✕ ("Close reflection", opens the discard dialog when there are unsaved changes), the template icon in a tile, the template name, `Reflection · +{xp} XP · {date}` and `Step N of M` over a segmented progress bar; one question per step with the answer field's label as the heading (`FieldRenderer` with `labelPlacement="external"`), the Daily Reflection's rotating question as a "Today's question" line above it; under the card the field description or `Required.`; footer `Journal`/`Back` and `Next`/`Save Reflection` (separately keyed buttons); the success screen sits in the same shell without progress, its ✕ goes to `returnTo` or `/journal`. Note that the earlier desktop header card, the required-field meter and the desktop Cancel button were removed, and that the edit page no longer has its own "← Back" and date header. Keep what the section says about drafts and validation if it is still true.
- In the insights paragraph (around line 143), replace `src/components/journal/mobile-journal-wizard.tsx` with `src/components/journal/journal-wizard.tsx` and check that the sentence still matches the code there; correct it if it does not.

- [ ] **Step 8: Commit**

```bash
git add -A src/components/journal "src/app/(app)/journal" docs/features/journal.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(journal): fill in journals through the planning step shell

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 9: Look at it**

Start the dev server (`npm run dev`), open a template under `/journal/new/<id>` and `/plan` side by side at phone width (390px) and desktop width, and confirm both headers, progress bars and footers line up. Report anything that differs.
