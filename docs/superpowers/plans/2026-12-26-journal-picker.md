# Journal Page Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give `/journal` the approved C1 look: a large recommended card, four labelled tiles for the sub-pages, templates as a tile grid, recent entries as a list.

**Architecture:** The page keeps its queries and `pickRecommendedTemplate`, and composes four components. Two are new (`RecommendedReflection`, `JournalSectionNav`), two are restyled (`TemplatePicker`, `EntryTimeline`). `IconTile` in `src/components/ui/` is shared by the grid and the list.

**Tech Stack:** Next.js 16, React, Tailwind, vitest with Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-26-journal-picker-design.md`

## Global Constraints

- No change to queries, the recommendation rule, the sub-pages or the database.
- Theme tokens only, no fixed colours.
- Copy: "Recommended now", "Reflect again", "Start · +25 XP", "New template", "Recent entries", "View all".
- Links keep a visible focus ring (`focus-visible:ring-3 focus-visible:ring-ring/50`).
- Docs change in the same commit as the code. `docs/README.md` stays untouched.
- Every task: failing tests first, then the code, then vitest on the touched files, then commit.

## Tasks

### Task 1: Recent entries as a list

**Files:** create `src/components/ui/icon-tile.tsx`, `src/components/journal/entry-timeline.test.tsx`; modify `src/components/journal/entry-timeline.tsx`, `docs/features/journal.md`, `docs/operations/testing.md`.

**Produces:**

```tsx
export function IconTile(props: {
  size?: 'sm' | 'default' | 'lg' // size-9 text-lg, size-10 text-xl, size-14 text-3xl
  className?: string
  children: ReactNode
}) // span, aria-hidden, rounded-xl bg-primary/10
```

- [ ] Tests: one link per entry to `/journal/[id]`; `2026-12-25` reads "Fri, Dec 25" with `process.env.TZ = 'America/Los_Angeles'`; three insight types show two labels; an entry without answers shows "A quiet reflection saved for this day."; no entries shows "No reflections saved yet".
- [ ] Render one `Card` with `gap-0 py-0` and a `<ul role="list">` of linked rows with `divide-y`; date through `formatDateOnly`.
- [ ] Keep `entryPreview` and the empty state as they are.

### Task 2: Templates as a tile grid

**Files:** modify `src/components/journal/template-picker.tsx`, `src/components/journal/template-picker.test.tsx`, `docs/features/journal.md`, `docs/operations/testing.md`.

**Consumes:** `IconTile` from Task 1.

- [ ] Tests: with `recommendedTemplateId` the template is not in the grid; the create link stays last; with only the recommended template the create link is the only link and the empty state is not shown; no templates still shows "Create a template".
- [ ] Grid `grid-cols-2 lg:grid-cols-3`; tile with icon, name (`line-clamp-2`), XP, and the description from `sm` (`hidden sm:line-clamp-2`).
- [ ] "New template" spans the grid (`col-span-full`). Remove `TYPE_COPY` and the "Pick" badge.

### Task 3: Recommended card, sub-page tiles and the page

**Files:** create `src/components/journal/recommended-reflection.tsx`, `src/components/journal/recommended-reflection.test.tsx`, `src/components/journal/journal-section-nav.tsx`, `src/components/journal/journal-section-nav.test.tsx`; modify `src/app/(app)/journal/page.tsx`, `docs/features/journal.md`, `docs/routes.md`, `docs/operations/testing.md`.

**Produces:**

```tsx
export function RecommendedReflection(props: {
  template: JournalTemplate
  isRepeat: boolean
  completedToday: number
})
export function JournalSectionNav()
```

- [ ] Tests for the card: link to `/journal/new/[id]` named "Start · +25 XP"; "Recommended now" or "Reflect again"; fallback "Begin a focused reflection for today."; saved-today line absent at 0, "1 reflection already saved today", "2 reflections already saved today".
- [ ] Tests for the nav: a navigation named "Journal sections" with Diary, Insights, Metrics and Templates pointing to `/journal/diary`, `/journal/insights`, `/journal/metrics` and `/journal/templates`.
- [ ] Card: `bg-primary text-primary-foreground dark:bg-secondary dark:text-secondary-foreground`, an `aria-hidden` overlay `bg-gradient-to-br from-transparent to-black/20`, inverted button, in one row from `sm`.
- [ ] Page: `PageHeader` with the date as eyebrow, then card (only with a template), nav, templates, recent entries. Remove the old hero and pill links.

### Task 4: Final check

- [ ] Full vitest run, `npx tsc --noEmit`, eslint on the changed files.
- [ ] `git diff origin/master --stat` shows no change to `docs/README.md`.
- [ ] Look at the page in Trail, light and dark, at phone and desktop width.
