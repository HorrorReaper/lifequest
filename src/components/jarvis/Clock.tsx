'use client'

import { useEffect, useState } from 'react'
import { hourInTimezone } from '@/lib/dates'
import { greetingFor, msUntilNextMinute } from '@/lib/jarvis/time'

export function Clock({
  timezone,
  displayName,
  serverNow,
}: {
  timezone: string
  displayName: string | null
  /** Server clock at render time: seeds the first render so SSR and hydration agree. */
  serverNow: number
}) {
  const [now, setNow] = useState(() => new Date(serverNow))

  useEffect(() => {
    // Switch to the client clock right away, then re-render once per minute,
    // on the minute, not every second.
    setNow(new Date())
    let timer = window.setTimeout(function tick() {
      setNow(new Date())
      timer = window.setTimeout(tick, msUntilNextMinute(Date.now()))
    }, msUntilNextMinute(Date.now()))
    return () => window.clearTimeout(timer)
  }, [])

  const time = new Intl.DateTimeFormat('de-DE', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)
  const date = new Intl.DateTimeFormat('de-DE', { timeZone: timezone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now)
  const greeting = greetingFor(hourInTimezone(now, timezone))

  return (
    <div>
      <p className="text-xl text-[var(--jv-muted)]">{displayName ? `${greeting}, ${displayName}` : greeting}</p>
      <p className="jv-display text-[120px] font-semibold leading-none tracking-tight">{time}</p>
      <p className="mt-3 text-2xl">{date}</p>
    </div>
  )
}
