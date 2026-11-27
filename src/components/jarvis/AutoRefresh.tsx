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
    const refresh = () => router.refresh()
    const interval = window.setInterval(refresh, REFRESH_MS)

    let midnight = window.setTimeout(function atMidnight() {
      refresh()
      midnight = window.setTimeout(atMidnight, msUntilNextLocalMidnight(Date.now(), timezone) + 1000)
    }, msUntilNextLocalMidnight(Date.now(), timezone) + 1000)

    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    let retry: number | undefined
    const onOffline = () => {
      setOffline(true)
      window.clearInterval(retry)
      retry = window.setInterval(() => {
        if (navigator.onLine) refresh()
      }, OFFLINE_RETRY_MS)
    }
    const onOnline = () => {
      setOffline(false)
      window.clearInterval(retry)
      refresh()
    }

    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
    return () => {
      window.clearInterval(interval)
      window.clearTimeout(midnight)
      window.clearInterval(retry)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
    }
  }, [router, timezone])

  if (!offline) return null
  return (
    <div role="status" className="absolute right-4 top-4 z-20 flex items-center gap-2 rounded-full border border-[var(--jv-warn)]/60 bg-[var(--jv-panel)] px-4 py-2 text-[var(--jv-warn)]">
      <WifiOff className="size-5" aria-hidden="true" /> Offline
    </div>
  )
}
