import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

const SIZES = {
  sm: 'size-9 rounded-lg text-lg',
  default: 'size-10 rounded-lg text-xl',
  lg: 'size-14 rounded-2xl text-3xl',
} as const

interface IconTileProps {
  size?: keyof typeof SIZES
  className?: string
  children: ReactNode
}

/** A tinted tile for an emoji. Decorative: the name next to it says the same. */
export function IconTile({ size = 'default', className, children }: IconTileProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center bg-primary/10 leading-none',
        SIZES[size],
        className
      )}
    >
      {children}
    </span>
  )
}
