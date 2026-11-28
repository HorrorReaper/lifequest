'use client'

import { useEffect, useState } from 'react'
import { minutesNowInTimezone } from '@/lib/jarvis/plan'
import { msUntilNextMinute } from '@/lib/jarvis/time'

/**
 * Minutes since local midnight in `timezone`. The first render uses the
 * server's clock (SSR and hydration agree); afterwards the client clock,
 * re-rendering once per minute on the minute.
 */
export function useLocalMinutes(timezone: string, serverNow: number): number {
  const [now, setNow] = useState(serverNow)

  useEffect(() => {
    setNow(Date.now())
    let timer = window.setTimeout(function tick() {
      setNow(Date.now())
      timer = window.setTimeout(tick, msUntilNextMinute(Date.now()))
    }, msUntilNextMinute(Date.now()))
    return () => window.clearTimeout(timer)
  }, [])

  return minutesNowInTimezone(now, timezone)
}
