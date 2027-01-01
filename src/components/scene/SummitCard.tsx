'use client'

import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'framer-motion'
import { playFinishSound } from '@/lib/check-sound'
import { useUserStore } from '@/lib/stores/user-store'
import { cn } from '@/lib/utils'
import { SummitScene } from './SummitScene'
import styles from './summit-scene.module.css'

/** When the hiker reaches the top, and when everything has come to rest. */
const ARRIVAL_MS = 1600
const PLAYED_MS = 3800

interface SummitCardProps {
  title: string
  detail: string
  /** The last item was ticked off just now: play the climb and its sound. */
  playing?: boolean
  /** The climb is over. Set `playing` to false then, or it replays on a remount. */
  onPlayed?: () => void
}

/**
 * What a list shows in place of its open items once the day's last one is
 * done. It is part of the page, not an overlay: nothing to close, and it
 * stays as a still picture for the rest of the day.
 *
 * The announcement is the list's job: a live region has to be there before
 * its text changes.
 */
export function SummitCard({ title, detail, playing = false, onPlayed }: SummitCardProps) {
  const equippedItems = useUserStore((state) => state.equippedItems)
  const reduceMotion = useReducedMotion()
  const cardRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!playing) return
    // The last item may have been ticked far down a long list.
    cardRef.current?.scrollIntoView?.({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' })
    const arrival = setTimeout(playFinishSound, reduceMotion ? 300 : ARRIVAL_MS)
    const played = setTimeout(() => onPlayed?.(), PLAYED_MS)
    return () => {
      clearTimeout(arrival)
      clearTimeout(played)
    }
  }, [onPlayed, playing, reduceMotion])

  return (
    <div
      ref={cardRef}
      data-testid="summit-card"
      className={cn('overflow-hidden rounded-2xl border bg-card text-center', playing && styles.open)}
    >
      <div className="relative h-[12.25rem]">
        <SummitScene equippedItems={equippedItems} playing={playing} />
      </div>
      <div className={cn('px-4 pt-3.5 pb-4', playing && styles.words)}>
        <h2 className="font-heading text-xl font-semibold">{title}</h2>
        <p className="mt-0.5 text-[0.9375rem] text-muted-foreground">{detail}</p>
      </div>
    </div>
  )
}
