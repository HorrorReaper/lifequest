'use client'

import type { ReactNode } from 'react'
import { X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface StepFlowShellProps {
  title: ReactNode
  subtitle?: ReactNode
  /** Rendered inside a small rounded tile left of the title, aria-hidden. */
  icon?: ReactNode
  /** Right-hand header slot, e.g. "Step 2 of 5" or a save state. */
  status?: ReactNode
  closeLabel: string
  onClose: () => void
  stepCount: number
  /** Zero-based; segments 0..activeStep are filled. */
  activeStep: number
  hideProgress?: boolean
  /** Rounded, non-sticky variant used when the planner is embedded. */
  embedded?: boolean
  /** Footer content (buttons). The shell lays them out with justify-between. No footer when omitted. */
  footer?: ReactNode
  children: ReactNode
}

/**
 * The frame of a step-by-step flow: close button, title, status and a
 * segmented progress bar on top, the step in the middle, the actions at the
 * bottom (fixed on phones). Shared by the Daily Planning wizard and the
 * journal so both read as the same kind of screen. Holds layout only.
 */
export function StepFlowShell({
  title,
  subtitle,
  icon,
  status,
  closeLabel,
  onClose,
  stepCount,
  activeStep,
  hideProgress = false,
  embedded = false,
  footer,
  children,
}: StepFlowShellProps) {
  const Container = embedded ? 'div' : 'main'
  const segmentCount = Math.max(stepCount, 1)

  return (
    <Container
      className={cn(
        'bg-[radial-gradient(circle_at_top_left,hsl(var(--primary)/0.12),transparent_38%),hsl(var(--background))]',
        embedded ? 'rounded-3xl border pb-28 sm:pb-6' : 'min-h-svh pb-28 sm:pb-10'
      )}
    >
      <header
        className={cn(
          'border-b bg-background/92 backdrop-blur-xl',
          embedded ? 'rounded-t-3xl' : 'sticky top-0 z-30'
        )}
      >
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 sm:px-8">
          <Button type="button" variant="ghost" size="icon" aria-label={closeLabel} onClick={onClose}>
            <X className="size-5" />
          </Button>
          {icon != null && (
            <span
              aria-hidden="true"
              data-testid="step-flow-icon"
              className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-xl"
            >
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{title}</p>
            {subtitle != null && <p className="truncate text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          {status}
        </div>
        {!hideProgress && (
          <div
            data-testid="step-flow-progress"
            className="grid h-1 gap-1 px-4 sm:px-8"
            style={{ gridTemplateColumns: `repeat(${segmentCount}, 1fr)` }}
            aria-hidden="true"
          >
            {Array.from({ length: segmentCount }, (_, index) => (
              <span
                key={index}
                data-filled={index <= activeStep ? 'true' : 'false'}
                className={cn('rounded-full transition-colors', index <= activeStep ? 'bg-primary' : 'bg-muted')}
              />
            ))}
          </div>
        )}
      </header>

      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-10">{children}</div>

      {footer != null && (
        <footer className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/94 px-4 pb-[calc(0.75rem+var(--safe-area-bottom))] pt-3 backdrop-blur-xl sm:static sm:border-0 sm:bg-transparent sm:px-8 sm:pb-8 sm:backdrop-blur-none">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">{footer}</div>
        </footer>
      )}
    </Container>
  )
}
