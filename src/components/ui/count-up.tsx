'use client'

import { useEffect, useState } from 'react'
import { animate, useReducedMotion } from 'framer-motion'

interface CountUpProps {
  /** The number it ends on. */
  to: number
  /** Seconds before the count starts. */
  delay?: number
  /** Seconds the count takes. */
  duration?: number
  /** Turns the current number into the visible text, e.g. `(n) => `+${n} XP``. */
  format?: (n: number) => string
  className?: string
}

/** Cubic ease-out. */
const EASE_OUT_CUBIC = [0.33, 1, 0.68, 1] as const

/**
 * A number that runs up from 0 to `to`. The moving number is hidden from
 * screen readers, which get the final text straight away. Under reduced
 * motion the final value shows at once.
 */
export function CountUp({ to, delay = 0, duration = 0.7, format = String, className }: CountUpProps) {
  const reduceMotion = useReducedMotion()
  const [value, setValue] = useState(0)

  useEffect(() => {
    if (reduceMotion) return
    const controls = animate(0, to, {
      delay,
      duration,
      ease: EASE_OUT_CUBIC,
      onUpdate: (latest) => setValue(Math.round(latest)),
    })
    return () => controls.stop()
  }, [to, delay, duration, reduceMotion])

  const shown = reduceMotion ? to : value

  return (
    <span className={className}>
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">{format(to)}</span>
    </span>
  )
}
