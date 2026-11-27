'use client'

import { useEffect, useState } from 'react'
import { remainingSeconds } from '@/lib/jarvis/time'
import type { FocusSessionRow } from '@/lib/supabase/database.types'

/**
 * Seconds left in a focus block, ticking once per second while a session exists.
 *
 * The clock state is seeded from `serverNow`, never from `Date.now()`, so the server
 * render and the first client render show the same number. The client's offset to the
 * server clock is measured after mount; from then on the clock follows `Date.now()`.
 * Only components calling this hook re-render on the tick.
 */
export function useCountdown(
  session: Pick<FocusSessionRow, 'started_at' | 'planned_minutes'> | null,
  serverNow: number,
): number {
  const [serverClock, setServerClock] = useState(serverNow)
  const sessionKey = session ? `${session.started_at}|${session.planned_minutes}` : null

  useEffect(() => {
    if (!sessionKey) return
    const offsetMs = serverNow - Date.now()
    const sync = () => setServerClock(Date.now() + offsetMs)
    const first = window.setTimeout(sync, 0)
    const timer = window.setInterval(sync, 1000)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [sessionKey, serverNow])

  if (!session) return 0
  // A block cannot have more than its planned time left, even while the seeded clock
  // is older than a session that was just started on the client.
  return Math.min(session.planned_minutes * 60, remainingSeconds(session, serverClock))
}
