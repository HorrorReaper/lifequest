'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { finishFocusSession, startCommittedFocusSession, startFocusSession } from '@/lib/focus-session-actions'
import { clampFocusMinutes } from '@/lib/jarvis/time'
import { useClockOffset } from './useCountdown'
import type { FocusSessionRow } from '@/lib/supabase/database.types'

const MAX_COMMITTED_TASKS = 3

export function useFocusSession({
  userId,
  initialSession,
  serverNow,
  onFinished,
}: {
  userId: string
  initialSession: FocusSessionRow | null
  serverNow: number
  /** Called after a session was closed successfully (completed or cancelled). */
  onFinished?: () => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()
  const [session, setSession] = useState(initialSession)
  const offsetMs = useClockOffset(serverNow)
  const [busy, setBusy] = useState(false)
  const finishing = useRef(false)
  // The session the automatic close was already attempted for, so a failed attempt
  // is reported once instead of being retried on every render.
  const autoClosed = useRef<string | null>(null)

  const finish = useCallback(
    async (status: 'completed' | 'cancelled') => {
      if (!session || finishing.current) return
      finishing.current = true
      setBusy(true)
      try {
        const result = await finishFocusSession(supabase, session.id, status)
        setSession(null)
        onFinished?.()
        if (status === 'completed') {
          toast(result.awarded ? `Fokus abgeschlossen · +${result.xpAwarded} XP` : 'Fokus abgeschlossen')
        } else {
          toast('Fokus abgebrochen')
        }
        router.refresh()
      } catch {
        toast.error('Die Fokus-Sitzung konnte nicht beendet werden.')
      } finally {
        finishing.current = false
        setBusy(false)
      }
    },
    [onFinished, router, session, supabase],
  )

  // Close the block once when it runs out: one timeout for the remaining time, measured
  // against the server clock. An expired session found on load fires at once. If closing
  // fails, the manual "Abschließen" button stays available.
  useEffect(() => {
    if (!session || offsetMs === null) return
    const endMs = Date.parse(session.started_at) + session.planned_minutes * 60_000
    const timer = window.setTimeout(() => {
      if (autoClosed.current === session.id) return
      autoClosed.current = session.id
      void finish('completed')
    }, Math.max(0, endMs - (Date.now() + offsetMs)))
    return () => window.clearTimeout(timer)
  }, [finish, offsetMs, session])

  const start = useCallback(
    async (minutes: number, taskIds: string[]) => {
      setBusy(true)
      try {
        const planned = clampFocusMinutes(minutes)
        let started: FocusSessionRow | null
        if (taskIds.length > 0) {
          await startCommittedFocusSession(supabase, planned, taskIds.slice(0, MAX_COMMITTED_TASKS))
          // The RPC returns nothing, so read the new session back. user_id is filtered
          // explicitly: an older admin policy can expose other users' sessions.
          const { data, error } = await supabase
            .from('focus_sessions')
            .select('*')
            .eq('user_id', userId)
            .eq('status', 'active')
            .maybeSingle()
          if (error) throw error
          started = data as FocusSessionRow | null
        } else {
          // Returns the already running session instead of a new one, if there is one.
          started = await startFocusSession(supabase, planned, undefined)
        }
        if (!started) throw new Error('Started focus session could not be read back')
        setSession(started)
      } catch {
        toast.error('Fokus konnte nicht gestartet werden.')
      } finally {
        setBusy(false)
      }
    },
    [supabase, userId],
  )

  return { session, busy, start, finish, offsetMs }
}
