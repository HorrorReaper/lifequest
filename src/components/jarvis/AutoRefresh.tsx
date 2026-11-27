'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { WifiOff } from 'lucide-react'
import { msUntilNextLocalMidnight } from '@/lib/jarvis/day'

const REFRESH_MS = 5 * 60_000
const OFFLINE_RETRY_MS = 30_000

export function AutoRefresh({ timezone }: { timezone: string }) {
  const router = useRouter()
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    // Scheduled refreshes are skipped while offline; the retry below restores them.
    const refresh = () => {
      if (navigator.onLine) router.refresh()
    }
    const interval = window.setInterval(refresh, REFRESH_MS)

    let midnight = window.setTimeout(function atMidnight() {
      refresh()
      midnight = window.setTimeout(atMidnight, msUntilNextLocalMidnight(Date.now(), timezone) + 1000)
    }, msUntilNextLocalMidnight(Date.now(), timezone) + 1000)

    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }

    let retry: number | undefined
    const recover = () => {
      // Clear the retry before refreshing so the online event and a retry tick cannot both refresh.
      window.clearInterval(retry)
      retry = undefined
      setOffline(false)
      router.refresh()
    }
    const goOffline = () => {
      setOffline(true)
      window.clearInterval(retry)
      // Safety net for a missed online event: poll navigator.onLine every 30 s.
      retry = window.setInterval(() => {
        if (navigator.onLine) recover()
      }, OFFLINE_RETRY_MS)
    }
    // "Online but server unreachable" is handled by src/app/jarvis/error.tsx's own 30 s auto-retry.

    // The page may load or be restored while already offline; the events would not fire then.
    if (!navigator.onLine) goOffline()

    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('offline', goOffline)
    window.addEventListener('online', recover)
    return () => {
      window.clearInterval(interval)
      window.clearTimeout(midnight)
      window.clearInterval(retry)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('offline', goOffline)
      window.removeEventListener('online', recover)
    }
  }, [router, timezone])

  if (!offline) return null
  return (
    <div role="status" className="absolute right-4 top-4 z-20 flex items-center gap-2 rounded-full border border-[var(--jv-warn)]/60 bg-[var(--jv-panel)] px-4 py-2 text-[var(--jv-warn)]">
      <WifiOff className="size-5" aria-hidden="true" /> Offline
    </div>
  )
}
