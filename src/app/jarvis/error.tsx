'use client'

import { useEffect } from 'react'
import { RefreshCcw } from 'lucide-react'

const RETRY_MS = 30_000

export default function JarvisError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  useEffect(() => {
    console.error(error)
    // A kiosk has nobody to press "retry"; try again on its own.
    const timer = window.setTimeout(unstable_retry, RETRY_MS)
    return () => window.clearTimeout(timer)
  }, [error, unstable_retry])

  return (
    <div className="grid h-full place-items-center p-8 text-center">
      <div>
        <p className="jv-display text-3xl font-semibold">Verbindung wird wiederhergestellt …</p>
        <p className="mt-3 text-[var(--jv-muted)]">Neuer Versuch in 30 Sekunden.</p>
        <button
          type="button"
          onClick={unstable_retry}
          className="mt-8 inline-flex h-[72px] items-center gap-3 rounded-2xl border border-[var(--jv-edge)] px-8 text-[var(--jv-accent)]"
        >
          <RefreshCcw className="size-6" aria-hidden="true" /> Jetzt neu laden
        </button>
      </div>
    </div>
  )
}
