import { useEffect, useRef, useState } from 'react'
import type { MotionProps } from 'framer-motion'
import { useUserStore } from '@/lib/stores/user-store'

/**
 * A part that fades up at `delay` seconds after the page starts playing.
 * Under reduced motion every part fades in plainly and together.
 */
export function enter(delay: number, reduceMotion: boolean | null, rise = 8): MotionProps {
  if (reduceMotion) {
    return { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2 } }
  }
  return {
    initial: { opacity: 0, y: rise },
    animate: { opacity: 1, y: 0 },
    transition: { delay, duration: 0.45, ease: 'easeOut' },
  }
}

/**
 * When a page shown after a save may start: a streak, challenge-day or
 * level-up celebration raised by the same save opens on top, so the page
 * waits until all of them are closed. `played` is latched, so a later
 * celebration never hides the page again.
 *
 * Once it plays, focus moves to the element holding `titleRef`, and
 * `announced` turns true a moment later for the page's live region.
 */
export function useCompletionEntrance() {
  const celebrationOpen = useUserStore(
    (s) => s.pendingStreak !== null || s.pendingChallengeDay !== null || s.pendingLevelUp !== null
  )
  const [played, setPlayed] = useState(!celebrationOpen)
  // Adjusting state while rendering, the way React documents for state that
  // follows a changing input; it only ever flips once.
  if (!played && !celebrationOpen) setPlayed(true)

  // The live region starts empty and is filled once the page plays: screen
  // readers generally skip text that is already there when a region is inserted.
  const [announced, setAnnounced] = useState(false)
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!played) return
    // The Save button that was focused is gone; land on the title instead.
    titleRef.current?.focus({ preventScroll: true })
    const timer = setTimeout(() => setAnnounced(true), 100)
    return () => clearTimeout(timer)
  }, [played])

  return { played, announced, titleRef }
}
