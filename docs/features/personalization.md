# Personalization

LifeQuest asks what a user wants help with and adapts to the answer. This is the place every feature that adapts to the user starts from.

## What is asked

"What do you want help with?" offers eight areas, up to three at once: Sleep better, Stay focused, Less stress, Less phone, Move more, Keep a routine, Get started, Time for people (`FOCUS_AREAS` in `src/lib/focus-areas.ts`). The question is optional. It is asked:

- in [onboarding](./core-app.md#onboarding), where "Skip" moves on without an answer;
- in Settings, card "What you want help with" (`src/components/settings/FocusAreasCard.tsx`), which shows the answer and changes it in a dialog. Saving with nothing chosen clears the answer. This is also how accounts from before the question can answer it.

Both use the same chips, `src/components/personalization/FocusAreaPicker.tsx`.

## What adapts to it

| Where | What happens |
| --- | --- |
| Onboarding, "Start small" | Three habits for the chosen areas, all switched on; the ones kept are created with the account. Without an answer a general start is offered |
| "Create a daily habit" on `/habits` | "Ideas for you": up to three habits for the chosen areas that the user does not have. A tap fills in the form; nothing is created until "Create habit". Without an answer there are no ideas |

`suggestHabits(areas, { limit, exclude })` takes turns between the areas, so each one is represented, and leaves out names the user already has (archived habits included on `/habits`). The habits are a fixed list per area, smallest first; no AI is involved.

## Storage

One row per user in `user_personalization` (migration `supabase/migrations/20261227120000_user_personalization.sql`), read and written through `src/lib/personalization.ts`. It is separate from `profiles`, which is loaded in full on most pages, because an answer such as "Less stress" is more private than a display name. Users can only read and write their own row, and it is deleted with the account. The answer is not sent to the AI assistant and not counted anywhere.

A failed read counts as "no answer", so pages work without the table. In onboarding a failed write is logged and does not stop the flow; in Settings it is shown.

Section 1 and 2 of the privacy policy (`src/app/privacy/page.tsx`) name the answer and its purpose. A new kind of answer has to be added there too.

## Extending it

- **Another area or habit:** add it to `FOCUS_AREAS`. No migration is needed. Never reuse an id: ids are stored, and unknown ones are dropped when read (`parseFocusAreas`).
- **Another place that adapts:** load `fetchFocusAreas` in the server page and pass the areas down. It has to work with an empty list.
- **Another question:** add a column to `user_personalization` with a default that means "not answered", helpers in `src/lib/personalization.ts`, and a way to change it in Settings.
