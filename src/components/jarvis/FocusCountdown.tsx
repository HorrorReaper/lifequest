'use client'

import { ProgressRing } from '@/components/ui/progress-ring'
import { formatCountdown } from '@/lib/jarvis/time'
import type { FocusSessionRow } from '@/lib/supabase/database.types'
import { useCountdown } from './useCountdown'

/** The ring and the number. The only part of the focus screen that re-renders every second. */
export function FocusCountdown({
  session,
  serverNow,
  offsetMs,
}: {
  session: FocusSessionRow
  serverNow: number
  offsetMs: number | null
}) {
  const remaining = useCountdown(session, serverNow, offsetMs)
  const total = session.planned_minutes * 60
  return (
    <ProgressRing value={total ? (total - remaining) / total : 0} size={340} strokeWidth={10} className="text-[var(--jv-accent)]">
      <span className="jv-display text-6xl font-semibold text-[var(--jv-text)]">{formatCountdown(remaining)}</span>
    </ProgressRing>
  )
}
