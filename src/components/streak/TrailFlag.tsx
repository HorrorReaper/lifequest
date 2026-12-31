import { cn } from '@/lib/utils'
import styles from './streak-trail.module.css'

/** The goal's flag. Its pole stands on the lower left corner of the box. */
export function TrailFlag({ className, flutter = true }: { className?: string; flutter?: boolean }) {
  return (
    <svg viewBox="-2 0 32 44" aria-hidden="true" className={cn('block overflow-visible', className)}>
      <path d="M0 44V2" stroke="#5c4630" strokeWidth="3.5" strokeLinecap="round" />
      <path
        d="M1.5 2L28 11L1.5 21Z"
        fill="var(--flag, #cf5230)"
        className={flutter ? styles.cloth : undefined}
      />
    </svg>
  )
}
