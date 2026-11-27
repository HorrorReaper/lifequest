'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Timer } from 'lucide-react'
import { formatCountdown, remainingSeconds } from '@/lib/jarvis/time'
import type { FocusSessionRow } from '@/lib/supabase/database.types'

/** Home tile: start a 90-minute block, or show the running one. */
export function FocusTile({ session, serverNow }: { session: FocusSessionRow | null; serverNow: number }) {
  const [offsetMs] = useState(() => serverNow - Date.now())
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!session) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [session])

  return (
    <Link
      href="/jarvis/focus"
      className="flex h-[96px] items-center gap-4 rounded-2xl border border-[var(--jv-accent)]/60 bg-[var(--jv-accent)]/10 px-6 transition-transform active:scale-[0.99]"
    >
      <Timer className="size-9 text-[var(--jv-accent)]" aria-hidden="true" />
      {session ? (
        <span>
          <span className="block text-sm text-[var(--jv-muted)]">Fokus läuft</span>
          <span className="jv-display text-3xl font-semibold">{formatCountdown(remainingSeconds(session, now, offsetMs))}</span>
        </span>
      ) : (
        <span className="text-xl font-medium">90-Min-Fokus starten</span>
      )}
    </Link>
  )
}
