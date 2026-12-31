# Personalization

LifeQuest asks what a user wants help with and adapts to the answer. This is the place every feature that adapts to the user starts from.

## What is asked

"What do you want help with?" offers eight areas, any number at once (`FOCUS_AREAS` in `src/lib/focus-areas.ts`). Each chosen area then asks one question of its own, with five answers of which any number can be picked:

| Area | Question |
| --- | --- |
| Manage stress and anxiety | What weighs on you the most? |
| Be more mindful and grateful | What pulls you out of the moment? |
| Strengthen social skills and relationships | What would you like to get better at? |
| Keep a routine | Where does your routine fall apart? |
| Self-acceptance and confidence | What makes it harder to feel good about yourself? |
| Boost focus and productivity | What gets in your way? |
| Become more fit | What has held you back so far? |
| Achieve my ambitions | What holds you back right now? |

The answers name everyday situations; none asks about illnesses or a diagnosis. Everything is optional. It is asked:

- in [onboarding](./core-app.md#onboarding), where "Skip" moves on without an answer;
- in Settings, card "What you want help with" (`src/components/settings/FocusAreasCard.tsx`), which shows the areas and changes the answers in a dialog, one page per question. Saving with nothing chosen clears the answer. This is also how accounts from before the question can answer it.

Both use `FocusAreaPicker` for the areas and `FocusOptionPicker` for an area's answers (`src/components/personalization/`).

## What adapts to it

| Where | What happens |
| --- | --- |
| Onboarding, "Start small" | Habits that fit the answers, the first three switched on (`FIRST_HABITS`); the ones kept are created with the account. Without an answer a general start is offered |
| "Create a daily habit" on `/habits` | "Ideas for you": habits that fit the answers and that the user does not have. A tap fills in the form; nothing is created until "Create habit". Without an answer there are no ideas |

Each answer has two habits. `suggestHabits(answers, { exclude })` takes turns between the areas, and within an area between its answers, so each one is represented: there are as many suggestions as areas, and at least three where there are enough. An area with answers suggests only the habits that fit them; without an answer, or once the user has all of those, it suggests from the whole area. Names the user already has are left out (archived habits included on `/habits`). The habits are a fixed list; no AI is involved.

## Storage

One row per user in `user_personalization`: `focus_areas` (area ids in the order chosen, migrations `supabase/migrations/20261227120000_user_personalization.sql` and `supabase/migrations/20261227140000_focus_areas_no_limit.sql`) and `focus_details` (`{ "<area>": ["<answer>", ...] }`, migration `supabase/migrations/20261227130000_focus_details.sql`), and `streak_goal` (the [streak goal](./gamification.md#streak-goal), a number of days or null, migration `supabase/migrations/20261231120000_streak_goal.sql`), read and written through `src/lib/personalization.ts`. It is separate from `profiles`, which is loaded in full on most pages, because an answer such as "Manage stress and anxiety" is more private than a display name. Users can only read and write their own row, and it is deleted with the account. The answer is not sent to the AI assistant and not counted anywhere.

A failed read counts as "no answer", so pages work without the table or the second column. In onboarding a failed write is logged and does not stop the flow; in Settings it is shown.

Section 1 and 2 of the privacy policy (`src/app/privacy/page.tsx`) name the answer and its purpose. A new kind of answer has to be added there too.

## Extending it

- **Another area, answer or habit:** add it to `FOCUS_AREAS`. No migration is needed. Never reuse an id: ids are stored, and unknown ones are dropped when read (`parseFocusAnswers`).
- **Another place that adapts:** load `fetchFocusAnswers` in the server page and pass the answers down. It has to work with an empty list.
- **Another question:** add a column to `user_personalization` with a default that means "not answered", helpers in `src/lib/personalization.ts`, and a way to change it in Settings.
