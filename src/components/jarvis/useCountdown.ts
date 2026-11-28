'use client'

import { useEffect, useState } from 'react'
import { remainingSeconds } from '@/lib/jarvis/time'
import type { FocusSessionRow } from '@/lib/supabase/database.types'

/**
 * Server time minus client time, measured once per `serverNow` value (it only changes when
 * the page data is refreshed). `null` until mounted, so the server render and the first
 * client render are identical.
 *
 * Call this from a component that is mounted at page load. Measuring it later, say when a
 * countdown appears after minutes on an idle screen, would fold that idle time into the offset.
 */
export function useClockOffset(serverNow: number): number | null {
  const [offsetMs, setOffsetMs] = useState<number | null>(null)
  useEffect(() => {
    setOffsetMs(serverNow - Date.now())
  }, [serverNow])
  return offsetMs
}

/**
 * Seconds left in a focus block, ticking once per second while a session exists.
 *
 * While `offsetMs` is unknown the clock is `serverNow`, so the server render and the first
 * client render show the same number. Once it is known the clock follows `Date.now()`.
 * Only components calling this hook re-render on the tick.
 */
export function useCountdown(
  session: Pick<FocusSessionRow, 'started_at' | 'planned_minutes'> | null,
  serverNow: number,
  offsetMs: number | null,
): number {
  // A countdown that mounts after the page was loaded (a block started on this screen) already
  // knows the offset and starts from the real clock instead of the old snapshot.
  const [serverClock, setServerClock] = useState(() => (offsetMs === null ? serverNow : Date.now() + offsetMs))
  const sessionKey = session ? `${session.started_at}|${session.planned_minutes}` : null

  useEffect(() => {
    if (!sessionKey || offsetMs === null) return
    const sync = () => setServerClock(Date.now() + offsetMs)
    const first = window.setTimeout(sync, 0)
    const timer = window.setInterval(sync, 1000)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [sessionKey, offsetMs])

  return session ? remainingSeconds(session, serverClock) : 0
}
