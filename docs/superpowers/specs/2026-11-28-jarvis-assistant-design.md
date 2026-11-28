# JARVIS Assistant — Design

Date: 2026-11-28
Status: approved (2026-11-28)
Builds on: `docs/superpowers/specs/2026-11-27-jarvis-command-center-design.md` and `docs/superpowers/specs/2026-11-28-jarvis-tag-design.md`

## Goal

Turn the "Assistent" placeholder on the JARVIS kiosk (`/jarvis`, 1024×600 touch panel, Chromium 116, no keyboard) into a working assistant.
- Two preset questions are shown as large tiles.
- Each tile sends its question to the existing LifeQuest chat (`POST /api/chat`) and shows the answer.
- The chat may run its existing actions. JARVIS reports what was changed and refreshes its data.
- The chat additionally learns today's day plan.

## Decisions

| Topic | Decision |
|---|---|
| Input | Preset questions only. Voice input is a later stage and must plug into the same `ask(question)` entry point |
| Questions | "Was steht heute an?" and "Was sollte ich als Nächstes tun?" |
| Backend | The existing `POST /api/chat` (admin-only, consent, `OPENROUTER_API_KEY`). No new route, no own prompt |
| Actions | Allowed, as in the LifeQuest widget (create or complete a task, create or check a habit). JARVIS shows a notice and refreshes |
| Chat context | Gains today's day plan, with "today" taken in `profiles.timezone` |
| Language | One prompt line added: reply in the language of the last user message, and use the day plan for questions about today |
| Conversation | One question per tap, no history, no follow-ups |
| Placement | `/jarvis/systeme/assistent`, so "Systeme" stays active in the rail. The Assistent card on Systeme links there; `/jarvis/assistant` redirects there |
| Schema | No database changes |

## Chat route changes (`src/app/api/chat/route.ts`)

- **Timezone:**
  - The consent query selects `timezone` in addition to `ai_assistant_enabled, ai_consent_at`.
  - Today's plan date is `dateInTimezone(new Date(), timezone || 'UTC')`.
  - The existing `today` field and its other uses stay unchanged.
- **Plan context:**
  - One `day_plans` query, `select('blocks')`, filtered by `user_id` and `plan_date`, `maybeSingle()`, runs in parallel with the existing context queries.
  - It is mapped by a new pure helper `buildAssistantPlan(blocks: unknown)` in `src/lib/jarvis/assistant.ts`. The helper uses `toPlanBlocks` and returns `{ start: string; end: string; title: string; task_id: string | null }[]`, ordered by start.
  - It is added to `AssistantContext` as `plan`.
  - A failing plan query yields `plan: []`, and the request continues, as the metrics reads already do.
- **Prompt:** the system prompt gains one sentence: "Reply in the language of the user's last message. For questions about today, use the day plan in the context (times are local)."
- **Everything else is unchanged:** admin check, consent check, message normalisation, decision schema, action execution, response shape `{ reply, action: { type, status } }`.

## JARVIS side

- **`src/lib/jarvis/assistant.ts` (pure):**
  - `ASSISTANT_QUESTIONS`: `[{ id: 'heute', label: 'Was steht heute an?' }, { id: 'naechstes', label: 'Was sollte ich als Nächstes tun?' }]`.
  - `buildAssistantPlan(blocks)`: as above.
  - `assistantErrorMessage(status: number | 'timeout' | 'network'): string`:
    - 401 → "Du bist abgemeldet. Melde dich in JARVIS neu an."
    - 403 → "Schalte den Assistenten in LifeQuest unter Einstellungen ein."
    - 503 → "Der Assistent ist noch nicht eingerichtet."
    - `timeout` → "JARVIS hat zu lange auf eine Antwort gewartet."
    - anything else → "JARVIS konnte gerade nicht antworten."
  - `assistantActionNotice(action: { type: string; status: string } | undefined): string | null`:
    - `completed` + `create_task` → "Aufgabe angelegt"
    - `complete_task` → "Aufgabe abgehakt"
    - `create_habit` → "Habit angelegt"
    - `check_habit` → "Habit abgehakt"
    - otherwise (including `none`, `analyze_journals`, or status `none`) → `null`
- **`src/components/jarvis/useAssistant.ts` (client):**
  - `ask(question: string)` posts `{ messages: [{ role: 'user', content: question }] }` to `/api/chat`, with a 30-second `AbortController` timeout.
  - State: `{ status: 'idle' | 'loading' | 'answer' | 'error'; question: string | null; reply: string | null; notice: string | null; error: string | null }`.
  - A non-OK response or a missing `reply` → `error` with `assistantErrorMessage(status)`.
  - An abort → `timeout`; a rejected fetch → `network`.
  - On an answer with a notice: `toast(notice)` (sonner) and `router.refresh()`.
  - A second `ask` while loading is ignored.
- **`src/components/jarvis/AssistantScreen.tsx` (client), at `/jarvis/systeme/assistent`:**
  - **Left (≈ 320 px):** the two question tiles (≈ 140 px high, icon plus 20 px text), disabled while loading. The last asked question is highlighted with the accent. Below them a small note: "Antworten von deinem LifeQuest-Assistenten".
  - **Right:** the answer panel, scrollable.
    - The asked question as a caption.
    - The notice ("✓ Aufgabe angelegt", …) when present.
    - The reply rendered with `react-markdown` (already a dependency), limited to paragraphs, lists, emphasis and strong (`allowedElements`).
  - **States:**
    - idle: "Tippe links auf eine Frage."
    - loading: "JARVIS denkt nach …" (static, no animation)
    - error: the message plus an "Erneut fragen" button that repeats the last question
- **`src/app/jarvis/systeme/assistent/page.tsx`:** renders `AssistantScreen`.
- **`src/app/jarvis/systeme/page.tsx`:**
  - The Assistent card becomes a link panel: title "Assistent", the text "Frag JARVIS, was heute ansteht.", and an "Öffnen" call to action (≥ 56 px).
  - The Automationen card stays "Demnächst".
- **`src/app/jarvis/assistant/page.tsx`:** redirects to `/jarvis/systeme/assistent`.
- **Styling:** JARVIS tokens and primitives only (`Panel`, `--jv-*`). Primary text ≥ 18 px, touch targets ≥ 56 px, no new animation. Night mode overlays as everywhere.

## Error handling

- All HTTP failures map to the German messages above. The English server texts are never shown.
- The 30-second timeout guards against a hanging OpenRouter call on the kiosk.
- A failed plan read in the chat route never fails the chat.

## Testing

- **Unit (Vitest):**
  - `buildAssistantPlan`: mapping, task links, order, empty and invalid input.
  - `assistantErrorMessage`: each status, timeout, network, fallback.
  - `assistantActionNotice`: each action, `none`, `analyze_journals`, status `none`, undefined.
- **Component (Testing Library, with `fetch`, `sonner` and the router mocked):**
  - `AssistantScreen`: both tiles; posting the question body; loading state with disabled tiles; the reply rendered with markdown (paragraph and list); a notice with toast and refresh; no toast without an action; 403 → consent message; 503 message; network error; timeout after 30 s; "Erneut fragen" repeating the last question.
  - Systeme: the Assistent card links to `/jarvis/systeme/assistent`.
  - `/jarvis/assistant` redirects to `/jarvis/systeme/assistent`.
- **Chat route:** it has no tests today; the new logic is covered through `buildAssistantPlan`. The route itself is checked by build and typecheck.
- **Gates:** full `npm test`, `npm run build`, `npx eslint` clean on touched files. `npm run lint` has pre-existing failures elsewhere.
- **Manual:** a real OpenRouter call is not part of the tests. It is checked on the kiosk or in the signed-in browser pane after deployment.

## Documentation

- `docs/features/jarvis.md`: the Assistent screen, the questions, actions and notices, the errors.
- `docs/backend/api.md`: `POST /api/chat` context now includes today's day plan (profile timezone), and the reply-language rule.
- `docs/routes.md`: `/jarvis/systeme/assistent`; `/jarvis/assistant` redirect target.
- `docs/operations/testing.md`: new tests.
- `docs/reference/known-limitations.md`: no voice input, no conversation history, actions run without confirmation, admin-only like the chat.

## Out of scope

- Voice input (later, through `ask(question)`).
- Conversation history and follow-up questions.
- An own route or prompt for JARVIS.
- Automations.
- Database schema changes.
