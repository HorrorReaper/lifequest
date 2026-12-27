import { cn } from '@/lib/utils'

interface LevelBarProps {
  level: number
  /** Progress to the next level in percent; clamped to 0 to 100. */
  pct: number
  /** Height, and anything else about the track. */
  className?: string
}

/**
 * How far the way to the next level has been walked.
 *
 * The track is a tint of the fill's own colour rather than `bg-muted`, which
 * is so close to the page background in the light themes (1.1:1) that the
 * part still to go could not be seen.
 */
export function LevelBar({ level, pct, className }: LevelBarProps) {
  // Below zero for a brand-new account: level 1 starts above 0 XP, so the
  // raw figure is negative until the first level-up threshold is crossed.
  const shown = Math.min(100, Math.max(0, pct))

  return (
    <div
      role="progressbar"
      aria-label={`XP progress to level ${level + 1}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={shown}
      className={cn('h-1.5 overflow-hidden rounded-full bg-primary/25', className)}
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-500"
        style={{ width: `${shown}%` }}
      />
    </div>
  )
}
