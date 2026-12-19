# Journal step shell: journals in the Daily Planning look

Sub-project 1 of 5 of the journal overhaul (order: step shell, completion animation, per-field insight defaults, plan tomorrow with carry-over, journal picker redesign).

## Goal

Filling in a journal looks and moves like the Daily Planning wizard on `/plan`. Both use one shared step shell, so they stay alike when either changes.

## Decisions

- Variant **A with icon**: the Daily Planning layout as it is, with the ritual's icon in the header. No tinted header, no ritual intro card.
- The shell is extracted from `src/components/planning/TodayPlanner.tsx` and used by both the planner and the journal form. For the planner this is a refactor with no visible change.
- Applies to `EntryForm` (`src/components/journal/entry-form.tsx`), so to new entries (`/journal/new/[templateId]`) and to editing an entry (`/journal/[entryId]`). Both routes are already immersive (`isImmersiveRoute` in `src/components/layout/app-shell.tsx`).
- The Diary (`/journal/diary`) keeps its own editor. It is not a stepped ritual.
- The success screen after saving is only placed inside the new shell. Its redesign is sub-project 2.

## Shared shell

New component `src/components/ui/step-flow-shell.tsx`, `StepFlowShell`. It holds only layout. It has no knowledge of plans or journals.

Parts, matching what `TodayPlanner.tsx` renders today:

- **Header**, sticky on the page, `border-b bg-background/92 backdrop-blur-xl`, content width `max-w-5xl`:
  - a ghost icon button with `X` on the left, with a caller-given `aria-label` and `onClose`;
  - optional `icon` (a `ReactNode`; the journal passes the template emoji in a small rounded tile);
  - `title` (one line, truncated) and `subtitle` (one line, muted, truncated);
  - a right-hand `status` slot (`ReactNode`). The planner passes "{label} · Step N of 5", or in edit mode its save state. The journal passes "Step N of M".
- **Progress bar** under the header: `stepCount` equal segments, segments up to `activeStep` in `bg-primary`, the rest `bg-muted`. `aria-hidden`, as today. Hidden by a `hideProgress` prop (the planner's edit mode).
- **Body**: `children` inside `mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-10`.
- **Footer**: fixed to the bottom on phones with the safe-area padding, static from `sm` up, as in the planner today. It takes `footer` content as a `ReactNode`, so each caller keeps its own buttons and logic.
- `embedded` prop, as the planner has today (rounded, not sticky), so `TodayPlanner`'s embedded use keeps working.
- The page background (radial primary gradient over `--background`) moves into the shell.

The footer stays caller-owned on purpose. The journal's Save button must stay a separate element with its own `key` from the Next button (see the comment in `src/components/journal/journal-navigation.tsx`); the shell must not merge them.

## Journal in the shell

`EntryForm` renders `StepFlowShell` with:

- `icon`: `template.icon` in a tile;
- `title`: `template.name` (edit: unchanged name);
- `subtitle`: "Reflection · +{xp_reward} XP · {entry date, e.g. Monday, December 14}";
- `status`: "Step {n} of {m}";
- `onClose`: the existing `requestClose` (opens the discard dialog when there are unsaved changes);
- progress from the existing `activeStep` and `steps` (`buildJournalSteps`).

Body per step:

- The answer field's label as the page heading, in the planner's heading style.
- Daily Reflection: the existing "Today's question" prompt sits as a small line above the heading instead of in its own card.
- Display-only fields of the step above the answer field, then the answer field in its card (see `FieldRenderer` below).
- Under the card: the field description, or "Required." for a required field without one. Field errors stay where `FieldRenderer` shows them.

`FieldRenderer` (`src/components/journal/field-renderer.tsx`) today draws its own card with the label, the required star and the description above the input. It gets a prop `labelPlacement?: 'inline' | 'external'` (default `'inline'`, today's look). With `'external'` it keeps the card and the input but leaves out the label, star and description. Inputs keep the accessible name they have today (`aria-label={field.label}` on text and textarea, `label` on the slider), and `EntryForm` names each step's section with `aria-labelledby` pointing at the heading, as the planner does. `EntryForm` uses `'external'` for the step's answer field; display-only fields (heading, prompt) render as today. Other users of `FieldRenderer` keep the default.

Footer:

- Left, ghost button with `ArrowLeft`: "Journal" on the first step (runs `requestClose`), "Back" from step 2 on.
- Right: "Next" with `ArrowRight`, and on the last step "Save Reflection" (`type="submit"`), as separate keyed elements. Disabled while submitting, "Saving…" while saving.
- The desktop "Cancel" button goes away; the X and "Journal" cover it.

Removed from `EntryForm`: the desktop header card ("Reflection ritual", required meter), the phone-only header, and both `JournalNavigation` instances. `JournalStepProgress` stays in `journal-wizard.tsx` because `src/components/marketing/trail/ReflectionDialog.tsx` uses it. `JournalNavigation` is deleted with its test if nothing else uses it.

Unchanged behaviour: drafts and their restore, required-field checks and `advanceJournalStep`, the discard dialog, XP and streak notification, insight marking, metrics, editing an existing entry.

## Planner in the shell

`TodayPlanner` renders `StepFlowShell` with its current title, date subtitle, status and footer buttons. Nothing visible changes, including edit mode ("Edit today's plan", save state, hidden progress) and the embedded variant.

## Testing

- `step-flow-shell.test.tsx`: renders title, subtitle, icon and status; the X calls `onClose` with the given label; segment count and filled segments follow `stepCount` and `activeStep`; `hideProgress` hides the bar; footer content renders.
- `EntryForm` tests: the heading is the field label; first step shows "Journal", later steps "Back"; the last step shows "Save Reflection" as a submit button and earlier steps a "Next" button; X with unsaved changes opens the discard dialog.
- Existing `TodayPlanner` tests keep passing without changes to their expectations.

## Docs

- `docs/features/journal.md`: the new fill-in layout, the removed header card and Cancel button; fix the stale `mobile-journal-wizard.tsx` reference.
- `docs/features/planning-tasks-habits.md`: the planner now renders through `StepFlowShell`.
