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
