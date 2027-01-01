import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import styles from './scene-box.module.css'

/** The size of a drawing in its own units. */
export type Box = { readonly width: number; readonly height: number }

/** A place in a box, in the drawing's own units, for HTML laid over it. */
export function place(box: Box, { x, y, width, height }: { x: number; y: number; width?: number; height?: number }): CSSProperties {
  const percent = (value: number, of: number) => `${(value / of) * 100}%`
  return {
    left: percent(x, box.width),
    top: percent(y, box.height),
    width: width === undefined ? undefined : percent(width, box.width),
    height: height === undefined ? undefined : percent(height, box.height),
  }
}

/** The figure's box around its feet, `height` units tall. */
export function hikerAt(box: Box, feet: { x: number; y: number }, height: number) {
  const width = (height * 40) / 64
  // The soles are at 61 of the figure's 64 units.
  return place(box, { x: feet.x - width / 2, y: feet.y - (height * 61) / 64, width, height })
}

/**
 * Fills its positioned parent with a landscape: the drawing keeps its
 * proportions on the lower edge, whatever shape the space has.
 */
export function SceneBox({ box, children }: { box: Box; children: ReactNode }) {
  return (
    <div className={cn(styles.slot, 'absolute inset-0')}>
      <div className={styles.box} style={{ '--box-ratio': box.width / box.height } as CSSProperties}>
        {children}
      </div>
    </div>
  )
}
