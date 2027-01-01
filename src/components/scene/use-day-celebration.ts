import { useCallback, useRef, useState } from 'react'
import { claimDayCelebration, releaseDayCelebration, type DayCelebrationKind } from '@/lib/day-celebration'

/**
 * Whether the day's closing celebration is playing, and the calls a check-off
 * makes: `celebrate` when it finishes the day (at most once per user and day),
 * `cancel` when that check-off then fails to save, which lets the retry
 * celebrate, and `end` when it has played or nobody is there to see it.
 */
export function useDayCelebration(kind: DayCelebrationKind, userId: string, today: string) {
  const [celebrating, setCelebrating] = useState(false)
  // Whether the last check-off holds today's claim, so only it gives it back.
  const claimed = useRef(false)

  const celebrate = useCallback(() => {
    claimed.current = claimDayCelebration(kind, userId, today)
    setCelebrating(claimed.current)
  }, [kind, today, userId])

  const cancel = useCallback(() => {
    if (claimed.current) releaseDayCelebration(kind, userId)
    claimed.current = false
    setCelebrating(false)
  }, [kind, userId])

  const end = useCallback(() => setCelebrating(false), [])

  return { celebrating, celebrate, cancel, end }
}
