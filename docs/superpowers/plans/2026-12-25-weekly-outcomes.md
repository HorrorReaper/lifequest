# Weekly Outcomes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the Weekly Plan's theme and outcomes on the dashboard all week, and offer the outcomes as one-tap priorities in the day planner.

**Architecture:** `src/lib/weekly-plan.ts` reads the week's complete Weekly Plan entry through fields marked `config.weeklyRole`. The dashboard renders the result in `ThisWeekSection`; `TodayPlanScreen` passes the outcomes to `TodayPlanner`, which hands them to `TodayPriorities`.

**Tech Stack:** Next.js 16, React, Supabase, vitest with Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-25-weekly-outcomes-design.md`

## Global Constraints

- Reading never throws; a failed read logs exactly "Weekly plan could not be loaded" without user data.
- Nothing is written before the user saves the plan. No outcome becomes a task.
- The week is Monday to Sunday (`weekStart`), in the profile time zone.
- Copy: "This week", "No plan for this week yet.", "Plan the week".
- Docs change in the same commit as the code. `docs/README.md` stays untouched.

## Tasks

### Task 1: Reading the week's plan

**Files:** create `src/lib/weekly-plan.ts`, `src/lib/weekly-plan.test.ts`, `supabase/migrations/20261225120000_weekly_plan_field_roles.sql`; modify `docs/backend/data-model.md`, `docs/features/journal.md`, `docs/operations/testing.md`.

**Produces:**

```ts
export interface WeeklyPlan { entryId: string; theme: string | null; outcomes: string[] }
export type WeeklyPlanResult =
  | { state: 'planned'; plan: WeeklyPlan }
  | { state: 'open' }
  | { state: 'unavailable' }
export function weeklyRole(field: { field_type: string; config: unknown }): 'theme' | 'outcome' | null
export async function fetchWeeklyPlan(
  supabase: SupabaseClient, userId: string,
  { day, templateId }: { day: string; templateId: string | null }
): Promise<WeeklyPlanResult>
```

- [ ] Write the tests from the spec, see them fail, implement, see them pass, commit.

### Task 2: Dashboard section

**Files:** create `src/components/dashboard/ThisWeekSection.tsx` and its test; modify `src/lib/dashboard-sections.ts` and its test, `src/app/(app)/dashboard/page.tsx`, `docs/features/core-app.md`, `docs/operations/testing.md`.

**Consumes:** `WeeklyPlanResult`. **Produces:** `ThisWeekSection({ week, planHref }: { week: WeeklyPlanResult; planHref: string | null })`; `planHref` is null while the ritual is off.

- [ ] Write the tests, see them fail, implement, see them pass, commit.

### Task 3: Planner row

**Files:** modify `src/components/planning/TodayPriorities.tsx`, `TodayPlanner.tsx`, `TodayPlanScreen.tsx` and their tests, `docs/features/planning-tasks-habits.md`, `docs/operations/testing.md`.

**Consumes:** `fetchWeeklyPlan`. **Produces:** `weeklyOutcomes?: string[]` on `TodayPlanner` and `TodayPriorities`. The chip row of 4b becomes one local component used by both suggestion rows. `ritual_settings` is now read in every flow, so its log line becomes "Planner settings could not be loaded".

- [ ] Write the tests, see them fail, implement, see them pass, commit.

### Task 4: Verification

- [ ] Full vitest suite, `tsc --noEmit`, eslint on the changed files, independent review of the branch, fixes.
