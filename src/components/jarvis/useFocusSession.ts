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

/**
 * The running focus block: start, finish, and the automatic close at zero. Used by the focus
 * screen and by the home tile, so a block that runs out while Home is showing is closed too.
 *
 * `initialSession` and `serverNow` come from the page snapshot. Every refreshed snapshot (a new
 * `serverNow`) replaces the local session, so a block started, cancelled or finished elsewhere
 * shows up here, except while a start or finish is in flight or when the snapshot was taken
 * before the last local change (an older refresh must not wipe a block just started).
 */
export function useFocusSession({
  initialSession,
  serverNow,
  onFinished,
}: {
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
  // Server time of the last local start or finish; snapshots taken before it are stale.
  const [changedAt, setChangedAt] = useState<number | null>(null)
  const [adoptedServerNow, setAdoptedServerNow] = useState(serverNow)
  const finishing = useRef(false)
  // `${session id}|${serverNow}` of the last automatic close attempt: a failed attempt is
  // reported once instead of being retried on every render, and tried again after each refresh.
  const autoClosed = useRef<string | null>(null)

  // Adopt a refreshed snapshot (React's "adjust state while rendering" pattern). While a start
  // or finish is in flight the snapshot waits; it is adopted once `busy` clears.
  if (serverNow !== adoptedServerNow && !busy) {
    setAdoptedServerNow(serverNow)
    if (changedAt === null || serverNow >= changedAt) setSession(initialSession)
  }

  const serverClockNow = useCallback(() => Date.now() + (offsetMs ?? 0), [offsetMs])

  const finish = useCallback(
    async (status: 'completed' | 'cancelled') => {
      if (!session || finishing.current) return
      finishing.current = true
      setBusy(true)
      try {
        const result = await finishFocusSession(supabase, session.id, status)
        setSession(null)
        setChangedAt(serverClockNow())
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
    [onFinished, router, serverClockNow, session, supabase],
  )

  // Close the block once when it runs out: one timeout for the remaining time, measured
  // against the server clock. An expired session found on load fires at once. If closing
  // fails, the manual "Abschließen" button stays available and the next refresh tries again.
  useEffect(() => {
    if (!session || offsetMs === null) return
    const attempt = `${session.id}|${serverNow}`
    const endMs = Date.parse(session.started_at) + session.planned_minutes * 60_000
    const timer = window.setTimeout(() => {
      if (autoClosed.current === attempt) return
      autoClosed.current = attempt
      void finish('completed')
    }, Math.max(0, endMs - (Date.now() + offsetMs)))
    return () => window.clearTimeout(timer)
  }, [finish, offsetMs, serverNow, session])

  const start = useCallback(
    async (minutes: number, taskIds: string[]) => {
      setBusy(true)
      try {
        const planned = clampFocusMinutes(minutes)
        // Both RPCs return the already running session instead of a new one, if there is one.
        const started =
          taskIds.length > 0
            ? await startCommittedFocusSession(supabase, planned, taskIds.slice(0, MAX_COMMITTED_TASKS))
            : await startFocusSession(supabase, planned, undefined)
        if (!started) throw new Error('The focus session RPC returned no session')
        setSession(started)
        setChangedAt(serverClockNow())
      } catch {
        toast.error('Fokus konnte nicht gestartet werden.')
      } finally {
        setBusy(false)
      }
    },
    [serverClockNow, supabase],
  )

  return { session, busy, start, finish, offsetMs }
}
