'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Reveal } from './Reveal'
import { prefersReducedMotion } from './useCountUp'

interface Step {
  id: string
  copy: ReactNode
  preview: ReactNode
}

/** The trail's shape, in the track's own pixel coordinates. */
type Trail = { segments: string[]; width: number; height: number }

/**
 * Where `el` sits inside `ancestor`, from layout alone.
 *
 * Not a single offsetTop read, because offsetTop is relative to the nearest
 * offsetParent and that is not always `ancestor`: an element carrying a CSS
 * transform is an offsetParent to everything inside it, and Reveal puts a
 * translate on every row still below the fold. A row's screenshot then
 * reports its position within the row -- a few pixels -- rather than within
 * the track, and the whole trail collapses into the top of the section.
 * Summing the chain up to `ancestor` is right whichever elements happen to
 * be offsetParents on the way.
 *
 * Still offset*, not getBoundingClientRect, for the reason it always was:
 * these are layout positions, untouched by whatever transform the fade has
 * on the row at the moment of measuring.
 */
function offsetWithin(el: HTMLElement, ancestor: HTMLElement) {
  let x = 0
  let y = 0
  let node: HTMLElement | null = el
  while (node && node !== ancestor) {
    x += node.offsetLeft
    y += node.offsetTop
    node = node.offsetParent as HTMLElement | null
  }
  // The chain never reached the track: something between is fixed, or the
  // tree is not what this expects. Fall back to the rects rather than to a
  // number that means nothing.
  if (node !== ancestor) {
    const a = ancestor.getBoundingClientRect()
    const b = el.getBoundingClientRect()
    return { x: b.left - a.left, y: b.top - a.top }
  }
  return { x, y }
}

export function StepTrail({
  steps,
  variant = 'nightfall',
}: {
  steps: Step[]
  variant?: 'nightfall' | 'trail'
}) {
  const interactive = variant === 'trail'
  const trackRef = useRef<HTMLDivElement>(null)
  const shotsRef = useRef<(HTMLDivElement | null)[]>([])
  const drawnRef = useRef<(SVGPathElement | null)[]>([])
  const [trail, setTrail] = useState<Trail | null>(null)

  // Where the trail runs. Measured rather than written by hand: it has to
  // land on the screenshots wherever the layout puts them, and they swap
  // sides, change width and change height between breakpoints.
  useEffect(() => {
    const track = trackRef.current
    if (!track) return

    const measure = () => {
      const shots = shotsRef.current.filter((el): el is HTMLDivElement => el !== null)
      if (shots.length < 2 || !track.offsetWidth || !track.offsetHeight) return

      const anchors = shots.map((el) => {
        const at = offsetWithin(el, track)
        return {
          x: at.x + el.offsetWidth / 2,
          top: at.y,
          rowTop: offsetWithin(el.parentElement!, track).y,
          bottom: at.y + el.offsetHeight,
        }
      })

      const stacked = anchors.every((a) => Math.abs(a.x - anchors[0].x) < 1)
      if (stacked && !interactive) {
        setTrail(null)
        return
      }

      const segments = anchors.slice(0, -1).map((from, index) => {
        const to = anchors[index + 1]
        // On phones the next row begins with text. Keep the curve in the row gap.
        if (stacked) {
          const start = from.bottom + 5
          const end = to.rowTop - 8
          const mid = (start + end) / 2
          const bend = Math.min(60, track.offsetWidth * 0.16) * (index % 2 ? -1 : 1)
          return `M ${from.x} ${start} C ${from.x + bend} ${mid}, ${to.x - bend} ${mid}, ${to.x} ${end}`
        }
        // Vertical control points, so the trail leaves one screenshot and
        // arrives at the next going straight down, and does its travelling
        // across the page in between.
        const bend = Math.max((to.top - from.bottom) * 0.55, 28)
        return `M ${from.x} ${from.bottom} C ${from.x} ${from.bottom + bend}, ${to.x} ${to.top - bend}, ${to.x} ${to.top}`
      })

      setTrail({ segments, width: track.offsetWidth, height: track.offsetHeight })
    }

    measure()
    if (typeof ResizeObserver === 'undefined') return
    // The track's height moves whenever a row reflows -- a breakpoint, the
    // display font landing, a zoom -- and that is every case the trail has to
    // be re-measured for.
    const observer = new ResizeObserver(measure)
    observer.observe(track)
    shotsRef.current.forEach((shot) => {
      if (shot) observer.observe(shot)
    })
    return () => observer.disconnect()
  }, [interactive, steps.length])

  // How much of it has been walked. Written straight to the nodes, the way
  // Reveal does it: no render depends on the scroll position.
  useEffect(() => {
    if (!trail) return
    const paths = drawnRef.current.filter((el): el is SVGPathElement => el !== null)
    if (!paths.length || !paths[0].getTotalLength) return

    const lengths = paths.map((path) => path.getTotalLength())
    const total = lengths.reduce((sum, length) => sum + length, 0)
    if (total === 0) return

    paths.forEach((path, index) => {
      path.style.strokeDasharray = `${lengths[index]}`
      path.style.strokeDashoffset = `${lengths[index]}`
      path.style.opacity = '1'
    })

    const draw = (progress: number) => {
      let walked = progress * total
      paths.forEach((path, index) => {
        const shown = Math.min(Math.max(walked, 0), lengths[index])
        walked -= lengths[index]
        path.style.strokeDashoffset = `${lengths[index] - shown}`
      })
    }

    if (prefersReducedMotion()) {
      draw(1)
      return
    }

    let frame = 0
    const update = () => {
      frame = 0
      const track = trackRef.current
      if (!track) return
      const rect = track.getBoundingClientRect()
      // The trail keeps pace with a line a little below the middle of the
      // screen: a step is joined up by the time the reader is looking at it.
      draw((window.innerHeight * 0.6 - rect.top) / rect.height)
    }

    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(update)
    }

    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [trail])

  return (
    <div ref={trackRef} className="relative flex flex-col gap-16 sm:gap-24">
      {trail ? (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox={`0 0 ${trail.width} ${trail.height}`}
          fill="none"
        >
          {/* The whole route, so the trail reads as a route rather than as
                  a line that stops wherever the reader stopped. */}
          {trail.segments.map((d, index) => (
            <path
              key={`route-${index}`}
              d={d}
              stroke={interactive ? 'var(--edge)' : '#e4ddcf'}
              strokeWidth={2}
              strokeLinecap="round"
              strokeDasharray="5 7"
            />
          ))}
          {/* And the part of it already walked. Hidden until the effect
                  has measured it, so it never flashes in fully drawn. */}
          {trail.segments.map((d, index) => (
            <path
              key={`walked-${index}`}
              ref={(el) => {
                drawnRef.current[index] = el
              }}
              d={d}
              stroke={interactive ? 'var(--primary)' : '#d1870b'}
              strokeWidth={2}
              strokeLinecap="round"
              opacity={0}
            />
          ))}
        </svg>
      ) : null}

      {steps.map(({ id, copy, preview }, index) => {
        const reversed = index % 2 === 1
        return (
          <div key={id} id={interactive ? id : undefined} className="scroll-mt-12">
            <Reveal delay={60} className="grid items-center gap-8 md:grid-cols-2 md:gap-16">
              <div className={reversed ? 'md:order-2' : undefined}>{copy}</div>
              <div
                ref={(el) => {
                  shotsRef.current[index] = el
                }}
                className={reversed ? 'min-w-0 md:order-1' : 'min-w-0'}
              >
                {preview}
              </div>
            </Reveal>
          </div>
        )
      })}
    </div>
  )
}
