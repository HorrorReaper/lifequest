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
