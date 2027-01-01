import type { CSSProperties } from 'react'
import styles from './check-burst.module.css'

const LEAF_COLORS = ['hsl(142 42% 42%)', 'hsl(88 40% 48%)', 'hsl(40 75% 55%)']

/** Put on the circle of a check mark just made: it pops and draws its tick. */
export const CHECK_POP_CLASS = styles.pop

/** Put on a done circle with `--index`, its place in the list, for the day's closing wave. */
export const CHECK_WAVE_CLASS = styles.wave

/**
 * Leaves flying off a check mark just made. Centred in its positioned parent;
 * plays once when it mounts, and not at all under reduced motion.
 */
export function CheckBurst() {
  return (
    <span aria-hidden="true" data-testid="check-burst" className={styles.burst}>
      {Array.from({ length: 8 }, (_, index) => (
        <span
          key={index}
          className={styles.leaf}
          style={{ '--angle': `${index * 45 + 12}deg`, background: LEAF_COLORS[index % 3] } as CSSProperties}
        />
      ))}
    </span>
  )
}
