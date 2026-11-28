'use client'

import Link from 'next/link'
import { Timer } from 'lucide-react'
import { formatCountdown } from '@/lib/jarvis/time'
import type { FocusSessionRow } from '@/lib/supabase/database.types'
import { useCountdown } from './useCountdown'
import { useFocusSession } from './useFocusSession'

/**
 * Home tile: start a 90-minute block, or show the running one. It runs the same session hook
 * as the focus screen, so a block that runs out while Home is showing is closed (with the XP
 * toast) instead of standing at 00:00.
 */
export function FocusTile({ initialSession, serverNow }: { initialSession: FocusSessionRow | null; serverNow: number }) {
  const { session, offsetMs } = useFocusSession({ initialSession, serverNow })
  const remaining = useCountdown(session, serverNow, offsetMs)

  return (
    <Link
      href="/jarvis/focus"
      className="flex h-[96px] items-center gap-4 rounded-2xl border border-[var(--jv-accent)]/60 bg-[var(--jv-accent)]/10 px-6 transition-transform active:scale-[0.99]"
    >
      <Timer className="size-9 text-[var(--jv-accent)]" aria-hidden="true" />
      {session ? (
        <span>
          <span className="block text-sm text-[var(--jv-muted)]">Fokus läuft</span>
          <span className="jv-display text-3xl font-semibold">{formatCountdown(remaining)}</span>
        </span>
      ) : (
        <span className="text-xl font-medium">90-Min-Fokus starten</span>
      )}
    </Link>
  )
}
