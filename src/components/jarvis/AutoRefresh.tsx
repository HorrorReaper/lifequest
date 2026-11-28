'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { WifiOff } from 'lucide-react'
import { msUntilNextLocalMidnight } from '@/lib/jarvis/day'

const REFRESH_MS = 5 * 60_000
const OFFLINE_RETRY_MS = 30_000
const PROBE_TIMEOUT_MS = 5_000
/** A small public file outside the /jarvis proxy matcher, so the probe never hits auth. */
const PROBE_URL = '/logo.svg'

/**
 * Whether the app server answers. `navigator.onLine` only knows about the local network:
 * with Wi-Fi up but the internet down it stays true, and a refresh that fails at network
 * level makes Next fall back to a hard navigation, which would leave the kiosk on
 * Chromium's error page.
 */
async function serverReachable(): Promise<boolean> {
  if (!navigator.onLine) return false
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
  try {
    const response = await fetch(PROBE_URL, { method: 'HEAD', cache: 'no-store', signal: controller.signal })
    return response.ok
  } catch {
    return false
  } finally {
    window.clearTimeout(timeout)
  }
}

export function AutoRefresh({ timezone }: { timezone: string }) {
  const router = useRouter()
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    let disposed = false
    let probing = false
    let retry: number | undefined

    const goOffline = () => {
      setOffline(true)
      // Retry every 30 s (probe first) until the server answers again; also covers a missed online event.
      if (retry === undefined) retry = window.setInterval(() => void refresh(), OFFLINE_RETRY_MS)
    }

    // Every refresh (scheduled, on visibility, on recovery) probes first and refreshes only
    // when the server answers. Overlapping triggers share one probe, so the online event and
    // a retry tick cannot both refresh.
    const refresh = async () => {
      if (probing) return
      probing = true
      try {
        const reachable = await serverReachable()
        if (disposed) return
        if (!reachable) {
          goOffline()
          return
        }
        window.clearInterval(retry)
        retry = undefined
        setOffline(false)
        router.refresh()
      } finally {
        probing = false
      }
    }

    const interval = window.setInterval(() => void refresh(), REFRESH_MS)

    let midnight = window.setTimeout(function atMidnight() {
      void refresh()
      midnight = window.setTimeout(atMidnight, msUntilNextLocalMidnight(Date.now(), timezone) + 1000)
    }, msUntilNextLocalMidnight(Date.now(), timezone) + 1000)

    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const onOnline = () => void refresh()

    // The page may load or be restored while already offline; the events would not fire then.
    if (!navigator.onLine) goOffline()

    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('offline', goOffline)
    window.addEventListener('online', onOnline)
    return () => {
      disposed = true
      window.clearInterval(interval)
      window.clearTimeout(midnight)
      window.clearInterval(retry)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('offline', goOffline)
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
