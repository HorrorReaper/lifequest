# Journal completion animation and step-shell polish

Sub-project 2 of 5 of the journal overhaul (order: step shell, completion animation, per-field insight defaults, plan tomorrow with carry-over, journal picker redesign). Sub-project 1 shipped in PR #90 (`docs/superpowers/specs/2026-12-14-journal-step-shell-design.md`).

## Goal

Saving a journal ends in a reward moment that moves like the app's other celebrations (level-up, streak, challenge day), instead of the plain card with a check mark that `EntryForm` shows today. The three layout items left over from PR #90 are fixed in the same branch.

## Decisions

- **Form: an animated page**, not an overlay. The success screen stays inside `StepFlowShell` (header with icon, title and date, no progress bar, X closes) and animates in place.
- **Variant A, "ring & burst"**: the motion language of `CelebrationOverlay` (`src/components/ui/celebration-overlay.tsx`): a glow, the journal's icon in a ring that pops in and pulses, a particle burst, then the text, an XP pill that counts up, and the buttons.
- **Overlays first**: the streak, challenge-day and level-up overlays keep working as they do now. The page animation waits until all three are closed and only then plays, so it never runs unseen underneath them.
- Applies wherever `EntryForm` (`src/components/journal/entry-form.tsx`) shows its success screen: new entries and edits. The Daily Planning finish (`TodayPlanner`, which returns to the dashboard) is unchanged.

## Shared celebration pieces

`CelebrationOverlay` keeps its look and API. Its moving parts are split out into named exports of the same file so the journal page can use exactly the same motion:

- `CelebrationGlow({ tone, opacity?, scale? })`: the radial glow that scales from 0 over 0.8 s. `opacity` defaults to the overlay's `0.15` and `scale` to its `2.5`; the journal page passes `opacity={0.08}` and `scale={1.6}`, since it sits on the page background instead of a dark backdrop and a 2.5× disk would show clipped edges.
- `CelebrationParticles({ tone })`: today's 16-particle burst (`Particles`), deterministic via `seededUnit`.
- `CelebrationRing({ tone, badge, pulse?, pulseRepeat? })`: the ring with its badge and the pulse. `pulse` (default `true`) leaves the pulse out when false (edit mode). `pulseRepeat` defaults to `Infinity` (the overlay's looping pulse); the journal page passes `1`, so its ring pulses twice. White mode keeps its current single soft pulse, and reduced motion leaves the pulse out, as today.

The overlay renders these three, so the level-up, streak and challenge-day celebrations look and time exactly as before. Each piece reads the theme (`useTheme`, white mode) and `useReducedMotion` itself, with the overlay's rule: glow and burst only when the theme is not white and motion is not reduced.

`TONES` stays in the file; the journal page uses `tone="primary"`.

## Count-up

New `src/components/ui/count-up.tsx`, `CountUp({ to, delay?, duration?, format? })`: renders a number that runs from 0 to `to`, cubic ease-out, default duration 0.7 s. With reduced motion it renders `to` straight away. The moving number is `aria-hidden`; the component renders the final text for screen readers (`sr-only`). `format` turns the number into the visible text (the journal passes ``(n) => `+${n} XP` ``).

## Journal completion page

New `src/components/journal/journal-complete.tsx`, `JournalComplete`. `EntryForm` renders it inside its existing success `StepFlowShell` instead of the inline markup it has today. Props:

- `icon` (the template's emoji), `templateName`, `xpEarned`;
- `mode`: `'new' | 'first' | 'edit'` (`'first'` when `firstEntry`, `'edit'` when `existingEntryId`, else `'new'`);
- `returnTo` (the `{ href, label }` the form already has, optional);
- the navigation stays as today: "Back to Journal" → `/journal`, then `returnTo.label` → `returnTo.href` or "Dashboard" → `/dashboard`; first entry: one "See your dashboard" button → `/dashboard?welcome=1`.

### Layout

Centered column, `mx-auto max-w-xl`, no card around it. The page root spans the shell body edge to edge (`relative -mx-4 overflow-x-clip px-4 sm:-mx-8 sm:px-8`), so the glow can never cause horizontal scrolling and is only cut at the body's edges. From top to bottom:

1. A `relative flex items-center justify-center` wrapper holding `CelebrationGlow`, `CelebrationParticles` and `CelebrationRing` with the template emoji as the badge.
2. Eyebrow (small caps, `text-primary`), title (`font-heading text-2xl font-semibold`), text (`text-sm text-muted-foreground`).
3. XP pill: `+{xpEarned} XP`, rendered with `CountUp`. Left out when `xpEarned` is 0 or less and in edit mode.
4. First entry only: the existing three cards (Tasks & habits, Come back tomorrow, Your city), unchanged in wording.
5. The buttons.

### Copy

| Mode | Eyebrow | Title | Text |
| --- | --- | --- | --- |
| `new` | Reflection saved | {templateName} complete | Your journal entry is stored. Take the next useful action when you're ready. |
| `first` | Reflection saved | Your first reflection is saved | That's the loop: reflect, act, grow. Here's where the rest of it lives. |
| `edit` | Changes saved | {templateName} updated | Your journal entry is updated. The XP it earned stays as it was. |

### Timing (from the moment the page plays)

| Part | Start | Motion |
| --- | --- | --- |
| Glow | 0 s | scale 0 → 1.6, 0.8 s |
| Ring | 0.25 s | spring pop from 0.5, the overlay ring's own timing |
| Burst | 0.1–0.4 s | as the overlay |
| Ring pulse | 0.3 s | twice (the ring's own delay, `pulseRepeat` 1) |
| Eyebrow / title / text | 0.35 / 0.45 / 0.55 s | fade up 8 px |
| XP pill | 0.7 s | fade up; count runs from 0.85 s for 0.7 s |
| First-entry cards | 1.0 s | fade up |
| Buttons | 1.4 s | fade in |

Buttons are rendered and clickable from the start; only their fade is delayed.

**Edit mode** is quieter: no glow, no burst, no pulse, no XP pill. The ring pops in and the text fades in on the same schedule.

**Reduced motion and white mode** follow the overlay's rule: no glow and no burst. Under reduced motion the ring does not pulse, the XP pill shows its final value, and the parts appear with a plain fade and no stagger. The ring keeps the overlay's spring pop, as it does in the overlay under reduced motion.

### Waiting for the overlays

`JournalComplete` reads `pendingStreak`, `pendingChallengeDay` and `pendingLevelUp` from `useUserStore`. While any of them is set, the column is rendered `invisible` and `aria-hidden`, and nothing animates. When all three are `null`, it plays once. That moment is latched in state: a later overlay never hides it or plays it again.

`EntryForm` already sets the store (`addXp`, `notifyStreakExtended`) before `setSubmitted(true)`, so the page never flashes before an overlay opens.

### Screen readers

A `role="status"` element inside `JournalComplete`, kept mounted, starts empty and receives "{eyebrow}. +{xpEarned} XP" (edit: "Changes saved.") about 100 ms after the page starts playing, so it is announced once and not while an overlay is open (text already present when a live region is inserted is generally not announced). Once the page plays, focus moves to the title (`tabIndex={-1}`), since the Save button that had focus is gone.

## Step-shell polish from PR #90

1. **Empty gap.** The wrapper after the step panels in `EntryForm` (`mx-auto mt-6 max-w-2xl space-y-4`, holding the Metrics block, the error and the bonus-XP note) adds 24 px of empty space on steps where none of those is visible. It gets its top margin only when at least one of them is shown: the Metrics block on the final step, an error, or the bonus note.
2. **Required with a description.** The hint under the answer field shows the description alone today, so a required field with a description never says it is required. When the field is required and has a description, the hint shows both: the description followed by "Required." in the same paragraph. Without a description it stays "Required."; an optional field with a description shows only the description.
3. **Heading fields above the question.** `heading` and `divider` fields that lead a step currently render in the field column below the question heading. They render in the heading block instead, above the prompt kicker and the question. Display-only fields that trail the answer (only possible on the last step, see `buildJournalSteps` in `src/components/journal/journal-wizard.tsx`) stay below the answer. A step with no answer field (a template of only display-only fields) is unchanged. Leading `prompt` fields (a card with a random prompt) stay in the field column.

## Testing

- `celebration-overlay` pieces: the overlay still renders its eyebrow, badge, title and the "Tap anywhere to continue" line; the existing `streak-overlay.test.tsx` passes unchanged.
- `count-up.test.tsx`: renders the final value under reduced motion; the screen-reader text is the final value from the first render.
- `journal-complete.test.tsx`:
  - copy and buttons per mode (`new`, `first`, `edit`), including `returnTo`;
  - no XP pill in edit mode or with `xpEarned` 0;
  - hidden (`aria-hidden`) and no status text while `pendingStreak` (and separately `pendingLevelUp`) is set; visible and announced once it is cleared;
  - stays visible after it has played when a pending celebration is set again.
- `entry-form.test.tsx`:
  - after saving, the success page shows the template name, "+N XP" and the buttons (adapt the existing success assertions);
  - no top margin on the trailing wrapper on a step that shows nothing in it;
  - "Required." appears together with a description;
  - a leading heading field renders before the question heading in the active step.

## Docs

- `docs/features/journal.md`: the success page under "Entry submission" (or a new "Completion" subsection), the three polish rules under "Step layout".
- `docs/features/gamification.md`: under "Streak celebration", that the journal's completion page waits until the celebrations are closed.
- `docs/reference/repository-map.md` and `docs/operations/testing.md` if they list the new files or test counts.
- `docs/README.md` "Last verified" line stays untouched.

## Out of scope

- A recap of the answers or of tagged insights on the completion page (insight defaults are sub-project 3).
- Sound or haptics.
- Any change to the Daily Planning finish or the Diary editor.
