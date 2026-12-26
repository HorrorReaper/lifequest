'use client'

import { minutesNowInTimezone } from '@/lib/jarvis/plan'
import { useMinuteClock } from '@/lib/use-minute-clock'

/**
 * Minutes since local midnight in `timezone`. The first render uses the
 * server's clock (SSR and hydration agree); afterwards the client clock,
 * re-rendering once per minute on the minute.
 */
export function useLocalMinutes(timezone: string, serverNow: number): number {
  return minutesNowInTimezone(useMinuteClock(serverNow), timezone)
}
