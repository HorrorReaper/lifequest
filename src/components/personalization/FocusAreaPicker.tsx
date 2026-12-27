'use client'

import { FOCUS_AREAS, MAX_FOCUS_AREAS, toggleFocusArea, type FocusAnswer } from '@/lib/focus-areas'
import { cn } from '@/lib/utils'

interface FocusAreaPickerProps {
  value: FocusAnswer[]
  onChange: (next: FocusAnswer[]) => void
  disabled?: boolean
}

/** The focus areas as tiles, up to three on; for onboarding and Settings. */
export function FocusAreaPicker({ value, onChange, disabled = false }: FocusAreaPickerProps) {
  const full = value.length >= MAX_FOCUS_AREAS
  return (
    <div role="group" aria-label="Focus areas" className="grid grid-cols-2 gap-2">
      {FOCUS_AREAS.map((area) => {
        const on = value.some((answer) => answer.area === area.id)
        return (
          <button
            key={area.id}
            type="button"
            aria-pressed={on}
            disabled={disabled || (full && !on)}
            onClick={() => onChange(toggleFocusArea(value, area.id))}
            className={cn(
              'flex min-h-16 items-center gap-2.5 rounded-2xl border px-3 py-2 text-left text-sm leading-tight font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50',
              on
                ? 'border-primary bg-primary text-primary-foreground'
                : 'bg-card enabled:hover:border-primary/40'
            )}
          >
            <span aria-hidden="true" className="text-lg">
              {area.emoji}
            </span>
            {area.label}
          </button>
        )
      })}
    </div>
  )
}
