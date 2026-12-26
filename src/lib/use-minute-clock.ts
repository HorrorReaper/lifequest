'use client'

import { useEffect, useState } from 'react'
import { msUntilNextMinute } from '@/lib/jarvis/time'

/**
 * The time in milliseconds, updated on the minute.
 *
 * `initial` is what the first render shows: a server time, so that SSR and
 * hydration agree, or `null` to show nothing until the client clock is read.
 */
export function useMinuteClock<T extends number | null>(initial: T): number | T {
  const [now, setNow] = useState<number | T>(initial)

  useEffect(() => {
    setNow(Date.now())
    let timer = window.setTimeout(function tick() {
      setNow(Date.now())
      timer = window.setTimeout(tick, msUntilNextMinute(Date.now()))
    }, msUntilNextMinute(Date.now()))
    return () => window.clearTimeout(timer)
  }, [])

  return now
}
