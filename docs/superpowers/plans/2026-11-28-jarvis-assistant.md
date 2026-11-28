# JARVIS Assistant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A JARVIS Assistent screen with two preset questions that asks the existing `/api/chat`, shows the answer, reports executed actions, and gives the chat today's day plan as context.

**Architecture:**
- Pure helpers in `src/lib/jarvis/assistant.ts`: questions, plan context, German error and notice texts.
- `/api/chat` gains a tolerant `day_plans` read in the profile timezone and one prompt sentence.
- A client hook `useAssistant` posts single questions with a 30 s timeout.
- `AssistantScreen` renders tiles and the answer at `/jarvis/systeme/assistent`. Systeme links there, and `/jarvis/assistant` redirects there.

**Tech Stack:** Next.js 16.2, React 19, TypeScript, Tailwind v4, Supabase, `react-markdown` (existing dependency), sonner, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-28-jarvis-assistant-design.md`

## Global Constraints

- **Questions:** exactly "Was steht heute an?" (id `heute`) and "Was sollte ich als Nächstes tun?" (id `naechstes`).
- **Backend:**
  - Existing `POST /api/chat` only, with body `{ messages: [{ role: 'user', content: question }] }`.
  - The response shape stays `{ reply, action: { type, status } }`.
  - Admin check, consent check, actions and schema are unchanged.
- **Chat plan context:**
  - `plan: { start, end, title, task_id }[]` from today's `day_plans`, with today in `profiles.timezone` (fallback `UTC`).
  - A failed read gives `[]` and never fails the chat.
- **Prompt addition (verbatim):** "Reply in the language of the user's last message. For questions about today, use the day plan in the context (times are local)."
- **Errors (verbatim):**
  - 401 "Du bist abgemeldet. Melde dich in JARVIS neu an."
  - 403 "Schalte den Assistenten in LifeQuest unter Einstellungen ein."
  - 503 "Der Assistent ist noch nicht eingerichtet."
  - timeout "JARVIS hat zu lange auf eine Antwort gewartet."
  - other "JARVIS konnte gerade nicht antworten."
- **Notices (verbatim):** create_task "Aufgabe angelegt", complete_task "Aufgabe abgehakt", create_habit "Habit angelegt", check_habit "Habit abgehakt"; only when `status === 'completed'`.
- **Behaviour:** timeout 30 s; no history; a second ask while loading is ignored. A notice shows a toast and calls `router.refresh()`.
- **UI:**
  - JARVIS tokens only, German copy, primary text ≥ 18 px, touch targets ≥ 56 px, no new animation, Chromium 116.
  - Markdown is limited to `p, ul, ol, li, strong, em`.
- **No database changes, no new dependencies.**
- **AGENTS.md:** extend components rather than copying them; document every change in `docs/`.
- **Lint:** `npx eslint` must be clean on touched files. `npm run lint` already fails on pre-existing files elsewhere.
- **Commits:** each commit message ends with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push.

---

### Task 1: Pure assistant helpers

**Files:** Create `src/lib/jarvis/assistant.ts`. Test: `src/lib/jarvis/assistant.test.ts`.

**Interfaces:**
- Consumes: `toPlanBlocks(raw: unknown): JarvisPlanBlock[]` from `./plan`
- Produces:
  - `ASSISTANT_QUESTIONS: readonly { id: 'heute' | 'naechstes'; label: string }[]`
  - `interface AssistantPlanItem { start: string; end: string; title: string; task_id: string | null }`
  - `buildAssistantPlan(blocks: unknown): AssistantPlanItem[]`
  - `assistantErrorMessage(status: number | 'timeout' | 'network'): string`
  - `assistantActionNotice(action: { type?: string; status?: string } | undefined): string | null`

- [ ] **Step 1: Write the failing test** `src/lib/jarvis/assistant.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { ASSISTANT_QUESTIONS, assistantActionNotice, assistantErrorMessage, buildAssistantPlan } from './assistant'

describe('ASSISTANT_QUESTIONS', () => {
  it('offers the two preset questions', () => {
    expect(ASSISTANT_QUESTIONS.map((q) => q.label)).toEqual(['Was steht heute an?', 'Was sollte ich als Nächstes tun?'])
  })
})

describe('buildAssistantPlan', () => {
  it('maps day-plan blocks to a compact, ordered list', () => {
    expect(
      buildAssistantPlan([
        { id: 'b', start_time: '11:00', end_time: '12:00', title: 'Lesen', category: 'learning' },
        { id: 'a', start_time: '09:00', end_time: '10:30', title: 'Bericht', category: 'work', source_type: 'task', source_id: 't1' },
      ]),
    ).toEqual([
      { start: '09:00', end: '10:30', title: 'Bericht', task_id: 't1' },
      { start: '11:00', end: '12:00', title: 'Lesen', task_id: null },
    ])
  })

  it('is empty for missing or invalid input', () => {
    expect(buildAssistantPlan(null)).toEqual([])
    expect(buildAssistantPlan([{ start_time: 'x', end_time: '09:00', title: 'Kaputt' }])).toEqual([])
  })
})

describe('assistantErrorMessage', () => {
  it('explains each failure in German', () => {
    expect(assistantErrorMessage(401)).toBe('Du bist abgemeldet. Melde dich in JARVIS neu an.')
    expect(assistantErrorMessage(403)).toBe('Schalte den Assistenten in LifeQuest unter Einstellungen ein.')
    expect(assistantErrorMessage(503)).toBe('Der Assistent ist noch nicht eingerichtet.')
    expect(assistantErrorMessage('timeout')).toBe('JARVIS hat zu lange auf eine Antwort gewartet.')
    expect(assistantErrorMessage('network')).toBe('JARVIS konnte gerade nicht antworten.')
    expect(assistantErrorMessage(500)).toBe('JARVIS konnte gerade nicht antworten.')
  })
})

describe('assistantActionNotice', () => {
  it('names completed changes only', () => {
    expect(assistantActionNotice({ type: 'create_task', status: 'completed' })).toBe('Aufgabe angelegt')
    expect(assistantActionNotice({ type: 'complete_task', status: 'completed' })).toBe('Aufgabe abgehakt')
    expect(assistantActionNotice({ type: 'create_habit', status: 'completed' })).toBe('Habit angelegt')
    expect(assistantActionNotice({ type: 'check_habit', status: 'completed' })).toBe('Habit abgehakt')
    expect(assistantActionNotice({ type: 'analyze_journals', status: 'completed' })).toBeNull()
    expect(assistantActionNotice({ type: 'create_task', status: 'none' })).toBeNull()
    expect(assistantActionNotice({ type: 'none', status: 'none' })).toBeNull()
    expect(assistantActionNotice(undefined)).toBeNull()
  })
})
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest run src/lib/jarvis/assistant.test.ts`
Expected: FAIL, because the module is missing.

- [ ] **Step 3: Implement** `src/lib/jarvis/assistant.ts`:
```ts
import { toPlanBlocks } from './plan'

export const ASSISTANT_QUESTIONS = [
  { id: 'heute', label: 'Was steht heute an?' },
  { id: 'naechstes', label: 'Was sollte ich als Nächstes tun?' },
] as const

export interface AssistantPlanItem {
  start: string
  end: string
  title: string
  task_id: string | null
}

/** Today's day-plan blocks as compact chat context, ordered by start time. */
export function buildAssistantPlan(blocks: unknown): AssistantPlanItem[] {
  return toPlanBlocks(blocks)
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .map((block) => ({ start: block.startTime, end: block.endTime, title: block.title, task_id: block.taskId }))
}

export function assistantErrorMessage(status: number | 'timeout' | 'network'): string {
  if (status === 401) return 'Du bist abgemeldet. Melde dich in JARVIS neu an.'
  if (status === 403) return 'Schalte den Assistenten in LifeQuest unter Einstellungen ein.'
  if (status === 503) return 'Der Assistent ist noch nicht eingerichtet.'
  if (status === 'timeout') return 'JARVIS hat zu lange auf eine Antwort gewartet.'
  return 'JARVIS konnte gerade nicht antworten.'
}

const NOTICES: Record<string, string> = {
  create_task: 'Aufgabe angelegt',
  complete_task: 'Aufgabe abgehakt',
  create_habit: 'Habit angelegt',
  check_habit: 'Habit abgehakt',
}

/** What the chat changed, in German; null when it changed nothing. */
export function assistantActionNotice(action: { type?: string; status?: string } | undefined): string | null {
  if (!action || action.status !== 'completed' || !action.type) return null
  return NOTICES[action.type] ?? null
}
```

- [ ] **Step 4: Run it and confirm it passes**

Run: `npx vitest run src/lib/jarvis/assistant.test.ts`
Expected: PASS. Then run `npx eslint src/lib/jarvis`, which must be clean.

- [ ] **Step 5: Commit**: `git add src/lib/jarvis/assistant.ts src/lib/jarvis/assistant.test.ts && git commit -m "feat(jarvis): assistant questions, plan context and German messages"` (with the trailer).

---

### Task 2: Day plan in the chat context

**Files:** Modify `src/app/api/chat/route.ts`.

**Interfaces:**
- Consumes: `buildAssistantPlan`, `AssistantPlanItem` (Task 1); `dateInTimezone` from `@/lib/dates`
- Produces: `AssistantContext.plan: AssistantPlanItem[]`; `fetchAssistantContext(db, userId, timezone)`

- [ ] **Step 1: Edit the route**
  - **Imports:** add `import { dateInTimezone } from '@/lib/dates'` and `import { buildAssistantPlan, type AssistantPlanItem } from '@/lib/jarvis/assistant'`.
  - **`AiConsentRow`:** add `timezone: string | null`.
  - **`AssistantContext`:** add `plan: AssistantPlanItem[]` after `metrics`.
  - **`fetchAssistantContext`:**
    - Change the signature to `(db: SupabaseClient, userId: string, timezone: string)`.
    - After `thirtyDaysAgo`, add `const planDate = dateInTimezone(new Date(), timezone || 'UTC')`.
    - Add a sixth entry to the `Promise.all` destructuring and array, named `planBlocks`:
      ```ts
          // Today's day plan in the profile timezone; a failed read means no plan, not a failed chat.
          db
            .from('day_plans')
            .select('blocks')
            .eq('user_id', userId)
            .eq('plan_date', planDate)
            .maybeSingle()
            .then(
              (res) => (res.error ? null : (res.data as { blocks?: unknown } | null)?.blocks ?? null),
              () => null,
            ),
      ```
    - In the returned object, add `plan: buildAssistantPlan(planBlocks),` after `metrics,`.
  - **Consent query in `POST`:** `.select('ai_assistant_enabled,ai_consent_at,timezone')`.
  - **Context call:** `const context = await fetchAssistantContext(db, user.id, consent.timezone ?? 'UTC')`.
  - **System prompt string:** append `' Reply in the language of the user\'s last message. For questions about today, use the day plan in the context (times are local).'` at the end of the existing `content`.

- [ ] **Step 2: Typecheck, lint and test**

Run: `npx tsc --noEmit -p . 2>&1 | grep "api/chat"`
Expected: no output.

Run: `npx eslint src/app/api/chat/route.ts`
Expected: no new problems compared with `git stash`-free baseline. Run `git diff --stat`; lint must report nothing on the changed lines.

Run: `npx vitest run src/lib/jarvis`
Expected: PASS.

- [ ] **Step 3: Commit**: `git add src/app/api/chat/route.ts && git commit -m "feat(chat): today's day plan in the assistant context, reply in the user's language"` (with the trailer).

---

### Task 3: Assistant screen

**Files:**
- Create `src/components/jarvis/useAssistant.ts`, `src/components/jarvis/AssistantScreen.tsx`, `src/app/jarvis/systeme/assistent/page.tsx`
- Test: `src/components/jarvis/AssistantScreen.test.tsx`

**Interfaces:**
- Consumes: `ASSISTANT_QUESTIONS`, `assistantErrorMessage`, `assistantActionNotice` (Task 1); `Panel`
- Produces:
  - `useAssistant(): { status; question; reply; notice; error; ask(question: string): Promise<void> }`
  - `<AssistantScreen />`

- [ ] **Step 1: Write the failing test** `src/components/jarvis/AssistantScreen.test.tsx`:
```tsx
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AssistantScreen } from './AssistantScreen'

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), toast: vi.fn(), fetch: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock('sonner', () => ({ toast: mocks.toast }))

const reply = (body: unknown, status = 200) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) } as Response)

beforeEach(() => {
  vi.stubGlobal('fetch', mocks.fetch)
  mocks.fetch.mockReset()
  mocks.refresh.mockReset()
  mocks.toast.mockReset()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('AssistantScreen', () => {
  it('starts with both questions and a hint', () => {
    render(<AssistantScreen />)
    expect(screen.getByRole('button', { name: 'Was steht heute an?' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Was sollte ich als Nächstes tun?' })).toBeTruthy()
    expect(screen.getByText('Tippe links auf eine Frage.')).toBeTruthy()
  })

  it('asks the chat and renders the reply as markdown', async () => {
    mocks.fetch.mockReturnValue(reply({ reply: 'Heute:\n\n- **Bericht** um 9 Uhr\n- Sport', action: { type: 'none', status: 'none' } }))
    render(<AssistantScreen />)
    await userEvent.click(screen.getByRole('button', { name: 'Was steht heute an?' }))

    const [url, init] = mocks.fetch.mock.calls[0]
    expect(url).toBe('/api/chat')
    expect(JSON.parse(init.body)).toEqual({ messages: [{ role: 'user', content: 'Was steht heute an?' }] })
    expect(await screen.findByText('Bericht')).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(mocks.toast).not.toHaveBeenCalled()
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it('shows the thinking state and blocks the tiles while waiting', async () => {
    let resolve: (value: Response) => void = () => {}
    mocks.fetch.mockReturnValue(new Promise<Response>((r) => (resolve = r)))
    render(<AssistantScreen />)
    await userEvent.click(screen.getByRole('button', { name: 'Was sollte ich als Nächstes tun?' }))
    expect(screen.getByText('JARVIS denkt nach …')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Was steht heute an?' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => resolve(await reply({ reply: 'Den Bericht.', action: { type: 'none', status: 'none' } })))
    expect(await screen.findByText('Den Bericht.')).toBeTruthy()
  })

  it('reports a change made by the chat and refreshes', async () => {
    mocks.fetch.mockReturnValue(reply({ reply: 'Erledigt.', action: { type: 'complete_task', status: 'completed' } }))
    render(<AssistantScreen />)
    await userEvent.click(screen.getByRole('button', { name: 'Was steht heute an?' }))
    expect(await screen.findByText('✓ Aufgabe abgehakt')).toBeTruthy()
    expect(mocks.toast).toHaveBeenCalledWith('Aufgabe abgehakt')
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('explains a missing consent and retries the last question', async () => {
    mocks.fetch.mockReturnValueOnce(reply({ error: 'Enable…' }, 403))
    render(<AssistantScreen />)
    await userEvent.click(screen.getByRole('button', { name: 'Was steht heute an?' }))
    expect(await screen.findByText('Schalte den Assistenten in LifeQuest unter Einstellungen ein.')).toBeTruthy()
    mocks.fetch.mockReturnValueOnce(reply({ reply: 'Jetzt geht es.', action: { type: 'none', status: 'none' } }))
    await userEvent.click(screen.getByRole('button', { name: 'Erneut fragen' }))
    expect(await screen.findByText('Jetzt geht es.')).toBeTruthy()
    expect(JSON.parse(mocks.fetch.mock.calls[1][1].body).messages[0].content).toBe('Was steht heute an?')
  })

  it('handles a network failure', async () => {
    mocks.fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    render(<AssistantScreen />)
    await userEvent.click(screen.getByRole('button', { name: 'Was steht heute an?' }))
    expect(await screen.findByText('JARVIS konnte gerade nicht antworten.')).toBeTruthy()
  })

  it('gives up after 30 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mocks.fetch.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))),
        ),
    )
    render(<AssistantScreen />)
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Was steht heute an?' }))
    await act(async () => {
      vi.advanceTimersByTime(30_000)
    })
    await waitFor(() => expect(screen.getByText('JARVIS hat zu lange auf eine Antwort gewartet.')).toBeTruthy())
  })
})
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest run src/components/jarvis/AssistantScreen.test.tsx`
Expected: FAIL, because the module is missing.

- [ ] **Step 3: Implement**

`src/components/jarvis/useAssistant.ts`:
```ts
'use client'

import { useCallback, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { assistantActionNotice, assistantErrorMessage } from '@/lib/jarvis/assistant'

const TIMEOUT_MS = 30_000

export interface AssistantState {
  status: 'idle' | 'loading' | 'answer' | 'error'
  question: string | null
  reply: string | null
  notice: string | null
  error: string | null
}

/** One question at a time to the LifeQuest chat. Voice input can call ask() later. */
export function useAssistant() {
  const router = useRouter()
  const [state, setState] = useState<AssistantState>({ status: 'idle', question: null, reply: null, notice: null, error: null })
  const busy = useRef(false)

  const ask = useCallback(
    async (question: string) => {
      if (busy.current) return
      busy.current = true
      setState({ status: 'loading', question, reply: null, notice: null, error: null })
      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS)
      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: [{ role: 'user', content: question }] }),
          signal: controller.signal,
        })
        const data = (await response.json().catch(() => ({}))) as { reply?: string; action?: { type?: string; status?: string } }
        if (!response.ok || !data.reply) {
          setState({ status: 'error', question, reply: null, notice: null, error: assistantErrorMessage(response.status) })
          return
        }
        const notice = assistantActionNotice(data.action)
        setState({ status: 'answer', question, reply: data.reply, notice, error: null })
        if (notice) {
          toast(notice)
          router.refresh()
        }
      } catch (error) {
        const kind = error instanceof DOMException && error.name === 'AbortError' ? 'timeout' : 'network'
        setState({ status: 'error', question, reply: null, notice: null, error: assistantErrorMessage(kind) })
      } finally {
        window.clearTimeout(timer)
        busy.current = false
      }
    },
    [router],
  )

  return { ...state, ask }
}
```

`src/components/jarvis/AssistantScreen.tsx`:
```tsx
'use client'

import ReactMarkdown from 'react-markdown'
import { ListTodo, Sparkles } from 'lucide-react'
import { ASSISTANT_QUESTIONS } from '@/lib/jarvis/assistant'
import { cn } from '@/lib/utils'
import { Panel } from './Panel'
import { useAssistant } from './useAssistant'

const ICONS = { heute: ListTodo, naechstes: Sparkles } as const
const MARKDOWN = ['p', 'ul', 'ol', 'li', 'strong', 'em']

export function AssistantScreen() {
  const { status, question, reply, notice, error, ask } = useAssistant()
  const loading = status === 'loading'

  return (
    <div className="jv-screen grid h-full grid-cols-[320px_1fr] gap-6 p-6">
      <div className="flex flex-col gap-4">
        {ASSISTANT_QUESTIONS.map(({ id, label }) => {
          const Icon = ICONS[id]
          return (
            <button
              key={id}
              type="button"
              disabled={loading}
              onClick={() => void ask(label)}
              className={cn(
                'flex min-h-[140px] items-center gap-4 rounded-2xl border bg-[var(--jv-panel)] p-5 text-left text-xl active:scale-[0.99] disabled:opacity-50',
                question === label ? 'border-[var(--jv-accent)] text-[var(--jv-accent)]' : 'border-[var(--jv-edge)]',
              )}
            >
              <Icon className="size-8 shrink-0" aria-hidden="true" />
              {label}
            </button>
          )
        })}
        <p className="mt-auto text-sm text-[var(--jv-muted)]">Antworten von deinem LifeQuest-Assistenten</p>
      </div>

      <Panel className="flex min-h-0 flex-col overflow-hidden">
        {status === 'idle' && <p className="m-auto text-xl text-[var(--jv-muted)]">Tippe links auf eine Frage.</p>}
        {status !== 'idle' && question && (
          <p className="text-sm uppercase tracking-[0.2em] text-[var(--jv-muted)]">{question}</p>
        )}
        {loading && <p className="m-auto text-xl">JARVIS denkt nach …</p>}
        {status === 'answer' && (
          <div className="mt-2 min-h-0 flex-1 overflow-y-auto pr-1">
            {notice && <p className="mb-3 text-lg text-[var(--jv-accent)]">✓ {notice}</p>}
            <div className="space-y-3 text-xl leading-relaxed [&_li]:ml-6 [&_ol]:list-decimal [&_ul]:list-disc">
              <ReactMarkdown allowedElements={MARKDOWN} unwrapDisallowed>
                {reply ?? ''}
              </ReactMarkdown>
            </div>
          </div>
        )}
        {status === 'error' && (
          <div className="m-auto text-center">
            <p className="text-xl">{error}</p>
            <button
              type="button"
              onClick={() => question && void ask(question)}
              className="mt-6 h-14 rounded-xl border border-[var(--jv-accent)]/60 px-6 text-lg text-[var(--jv-accent)]"
            >
              Erneut fragen
            </button>
          </div>
        )}
      </Panel>
    </div>
  )
}
```

`src/app/jarvis/systeme/assistent/page.tsx`:
```tsx
import { AssistantScreen } from '@/components/jarvis/AssistantScreen'

export default function JarvisAssistentPage() {
  return <AssistantScreen />
}
```

- [ ] **Step 4: Run and confirm it passes**

Run: `npx vitest run src/components/jarvis/AssistantScreen.test.tsx`
Expected: PASS. Then run `npx eslint src/components/jarvis src/app/jarvis`, which must be clean.

- [ ] **Step 5: Commit**: `git add src/components/jarvis/useAssistant.ts src/components/jarvis/AssistantScreen.tsx src/components/jarvis/AssistantScreen.test.tsx src/app/jarvis/systeme/assistent && git commit -m "feat(jarvis): assistant screen with preset questions"` (with the trailer).

---

### Task 4: Systeme link and redirect

**Files:**
- Modify `src/app/jarvis/systeme/page.tsx`, `src/app/jarvis/assistant/page.tsx`
- Test: `src/app/jarvis/redirects.test.tsx` (update)

- [ ] **Step 1: Update the test** in `src/app/jarvis/redirects.test.tsx`:
  - The first test now expects `redirect` to be called with `'/jarvis/systeme'` (automations) first and `'/jarvis/systeme/assistent'` (assistant) second.
  - Replace the Systeme test with:
```tsx
  it('shows Automationen as coming soon and links to the assistant', async () => {
    const Systeme = (await import('./systeme/page')).default
    render(<Systeme />)
    expect(screen.getByRole('heading', { name: 'Automationen' })).toBeTruthy()
    expect(screen.getAllByText('Demnächst')).toHaveLength(1)
    const link = screen.getByRole('link', { name: /Assistent/ })
    expect(link.getAttribute('href')).toBe('/jarvis/systeme/assistent')
    expect(screen.getByText('Öffnen')).toBeTruthy()
  })
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest run src/app/jarvis/redirects.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

`src/app/jarvis/assistant/page.tsx`: `redirect('/jarvis/systeme/assistent')`.

`src/app/jarvis/systeme/page.tsx`:
```tsx
import Link from 'next/link'
import { ComingSoonPanel } from '@/components/jarvis/ComingSoon'
import { Panel } from '@/components/jarvis/Panel'

export default function JarvisSystemePage() {
  return (
    <div className="jv-screen grid h-full grid-cols-2 items-center gap-6 p-8">
      <ComingSoonPanel title="Automationen" description="Hier steuerst du später deine n8n-Workflows direkt vom Dashboard." />
      <Link href="/jarvis/systeme/assistent" className="block active:scale-[0.99]">
        <Panel className="p-10 text-center">
          <h1 className="jv-display text-4xl font-semibold">Assistent</h1>
          <p className="mt-4 text-[var(--jv-muted)]">Frag JARVIS, was heute ansteht.</p>
          <span className="mt-6 inline-flex h-14 items-center rounded-xl bg-[var(--jv-accent)] px-8 text-lg font-medium text-[var(--jv-bg)]">Öffnen</span>
        </Panel>
      </Link>
    </div>
  )
}
```

- [ ] **Step 4: Run, lint, build**

Run: `npx vitest run src/app/jarvis src/components/jarvis src/lib/jarvis`
Expected: PASS.

Run: `npx eslint src/app/jarvis src/components/jarvis`
Expected: clean.

Run: `npm run build`
Expected: success, with `/jarvis/systeme/assistent` listed.

- [ ] **Step 5: Commit**: `git add src/app/jarvis/systeme/page.tsx src/app/jarvis/assistant/page.tsx src/app/jarvis/redirects.test.tsx && git commit -m "feat(jarvis): open the assistant from Systeme"` (with the trailer).

---

### Task 5: Documentation and verification

- [ ] **Step 1: Update the docs**
  - `docs/features/jarvis.md`: a new section "Assistent" (route, the two questions, `useAssistant`, timeout, notices with toast and refresh, the errors, markdown subset, voice later through `ask`). Update the Screens table (`/jarvis/systeme` links to the assistant; `/jarvis/systeme/assistent`; `/jarvis/assistant` redirects there).
  - `docs/backend/api.md` (`POST /api/chat`):
    - Context now includes `plan`: today's day-plan blocks in the profile timezone, as `{ start, end, title, task_id }`; a failed read gives `[]`.
    - The consent query also reads `timezone`.
    - The system prompt asks for replies in the language of the last user message.
  - `docs/routes.md`: a row for `/jarvis/systeme/assistent`; `/jarvis/assistant` now redirects there; `/jarvis/systeme` described as "Automationen (Demnächst) and a link to the Assistent".
  - `docs/operations/testing.md`: `src/lib/jarvis/assistant.test.ts`, `src/components/jarvis/AssistantScreen.test.tsx`, the updated `redirects.test.tsx`.
  - `docs/reference/known-limitations.md`:
    - remove "Automationen and Assistent are placeholders" and say Automationen is still a placeholder
    - add: no voice input, no conversation history, chat actions run without confirmation, the assistant requires an admin account and the assistant consent like the LifeQuest chat
- [ ] **Step 2: Full verification**
  - `npm test`: report the summary line.
  - `npm run build`
  - `npx eslint $(git diff --name-only origin/master...HEAD -- '*.ts' '*.tsx')`
  - `git diff --check`
- [ ] **Step 3: Commit**: `git add docs && git commit -m "docs(jarvis): document the assistant and the chat's day-plan context"` (with the trailer).
