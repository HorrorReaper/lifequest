# Prompt library

300 journaling prompts on ten topics, thirty each. In the app every prompt can be read and answered; visitors see the first ten of each topic on `/prompts`.

## The prompts

- `src/lib/prompts/library.ts` holds the texts, per category and in display order. They are in the code, not in the database, so they are reviewed like any other text and the public pages can be built once.
- `src/lib/prompts/categories.ts` holds the categories (address, title, description, heading of the public page, an optional note), the limit for visitors (`PUBLIC_PROMPTS_PER_CATEGORY`), the paths and the id of the template answers are written into. It has no prompt texts, so any client component can import it.
- The first eight categories are the areas people can ask for help with in onboarding; "Self-discovery" and "Future vision" are general.
- "Stress & anxiety" carries a note that writing does not replace professional help. It shows in the app and on the public page.

To change the library, edit `library.ts`. The first ten of a list are public, so put prompts there that stand on their own. A test keeps the texts unique and at thirty per category. Saved entries keep the wording they were written with, so prompts can be reworded, moved or removed at any time. The id in a link (`future-3`) is only the position.

## In the app

- **Browsing.** The "Prompts" tile on `/journal` opens `/journal/prompts` with the ten topics; `/journal/prompts/<topic>` opens one topic. An unknown topic leads back to the overview.
- **A topic's page.** The prompts come as a stack of cards (`src/components/prompts/PromptDeck.tsx`), one question at a time, shuffled on every visit. "Another one" or a swipe to either side puts the card away, "Write about this" opens it for writing; after the last card the stack starts over. "See all 30" opens the numbered list below and scrolls to it; from the desktop width the list always stands next to the cards. The stack's height follows the screen, so both buttons stay above the navigation on a phone. With reduced motion a card changes without flying off.
- **Answering.** A prompt opens `/journal/new/<Journal Prompt template>?prompt=<id>`: the normal [entry form](./journal.md#entry-experience) with the topic above and the prompt as the heading (`question` in `src/components/journal/entry-form.tsx`). It earns 10 XP and counts for the streak like every entry. Each prompt has a draft of its own. Closing and "More prompts" on the completion page lead back to the topic.
- **The template.** "Journal Prompt" is a system template with a fixed id (`PROMPT_TEMPLATE_ID`), entry type `custom` and one required text field. It only makes sense with a prompt: opened without one (or with an unknown id) it redirects to `/journal/prompts`, and `/journal` and `/journal/templates` leave it out. It can still be picked in the archive's template filter.
- **Reading back.** The prompt is saved in `journal_entries.prompt_text`. It is the heading when the entry is opened again, its title in the recent entries and in the archive (where the search finds it), and the question shown with a marked insight.
- **"Need a prompt?"** In the Diary and in free-write journals, a button above the text opens the library in a dialog (`src/components/prompts/PromptPicker.tsx`): topic, then prompt. The chosen one is added under what is already written, as a paragraph of its own (bold in the Diary, which takes Markdown), and the cursor goes below it. It becomes part of the text; `prompt_text` stays empty. Several can be added. When the entry's length limit leaves no room, a message says so. The prompts are loaded when the dialog opens; if that fails it offers "Try again". Journals with questions of their own do not show the button.

## Look

- Every topic has a landscape in the style of the dashboard's (`src/components/prompts/TopicScene.tsx`), drawn as inline SVG: a boat for stress, a summit for ambitions, a telescope at night for the future. It fills the topic's tile, the cards and the head of the public page. It is decorative and hidden from screen readers. A new topic needs a scene there.
- The scenes keep their colours in every theme, dimmed a little in the dark one. `sceneInk` gives the text colour that reads on a topic's sky.
- Topic tiles and the numbered list are shared by the app, the dialog and the public pages (`src/components/prompts/PromptChoices.tsx`). Two topics have wide tiles, which fills the grid without gaps at two and at four columns; in the dialog they are wide on a phone only.
- Headlines, questions and numbers use Fraunces under the Trail theme and the app's own font in the others (`src/components/prompts/display-font.ts`).

## For visitors

- `/prompts` (`src/app/prompts/page.tsx`) shows the topic tiles. `/prompts/<topic>` shows the landscape and the first ten prompts as a list (no cards, so search engines and visitors see all ten), the note if there is one, how many more the app has with the signup or waitlist button (`PublicPromptsInvite`), and links to the other topics.
- The pages are built once and rendered on the server from `publicPromptsIn`, so the other prompts are not in their HTML or scripts. This is a teaser, not protection: the texts are not secret, and the app's own scripts contain them. **Client components must not import `library.ts` statically**, or the public pages could ship all of it.
- Header (from the desktop width) and footer of every public page link to "Prompts". The pages are in the sitemap, each with its own title, description and canonical address.
- Clicks on the button are counted as `prompts` in the [landing-page traffic](./landing-traffic.md). Page views are not counted, like on the blog.

## Not to be confused with

- The Daily Reflection on the dashboard, with its own rotating questions (`src/lib/daily-reflection.ts`).
- The template builder's "Random Prompt" field, which draws from the `journal_prompts` table (`src/components/journal/usePrompt.tsx`) and does not save which prompt was shown.
