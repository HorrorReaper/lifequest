'use client'

import { useEffect, useState } from 'react'
import { NIGHT_WAKE_MS, isNight, nightClockOffset } from '@/lib/jarvis/night'
import { useLocalMinutes } from './useLocalMinutes'

function clockText(minutes: number) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/**
 * Between 20:00 and 06:00 (profile timezone) covers the kiosk with a black
 * screen and a dimmed, slowly wandering clock. A tap wakes JARVIS for two
 * minutes. The tap is handled on click, so it never reaches the UI below.
 */
export function NightMode({ timezone, serverNow }: { timezone: string; serverNow: number }) {
  const minutes = useLocalMinutes(timezone, serverNow)
  const [awake, setAwake] = useState(false)

  useEffect(() => {
    if (!awake) return
    const timer = window.setTimeout(() => setAwake(false), NIGHT_WAKE_MS)
    return () => window.clearTimeout(timer)
  }, [awake])

  if (awake || !isNight(minutes)) return null

  const { x, y } = nightClockOffset(minutes)
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="JARVIS aufwecken"
      onClick={() => setAwake(true)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') setAwake(true)
      }}
      className="absolute inset-0 z-50 grid place-items-center bg-black"
    >
      <span
        className="jv-display text-[140px] font-semibold leading-none text-[var(--jv-text)] opacity-20"
        style={{ transform: `translate(${x}px, ${y}px)` }}
      >
        {clockText(minutes)}
      </span>
    </div>
  )
}
