'use client'

import { FOCUS_AREAS, MAX_FOCUS_AREAS, toggleFocusArea, type FocusAreaId } from '@/lib/focus-areas'
import { cn } from '@/lib/utils'

interface FocusAreaPickerProps {
  value: FocusAreaId[]
  onChange: (next: FocusAreaId[]) => void
  disabled?: boolean
}

/** The focus areas as chips, up to three on; for onboarding and Settings. */
export function FocusAreaPicker({ value, onChange, disabled = false }: FocusAreaPickerProps) {
  const full = value.length >= MAX_FOCUS_AREAS
  return (
    <div role="group" aria-label="Focus areas" className="flex flex-wrap gap-2">
      {FOCUS_AREAS.map((area) => {
        const on = value.includes(area.id)
        return (
          <button
            key={area.id}
            type="button"
            aria-pressed={on}
            disabled={disabled || (full && !on)}
            onClick={() => onChange(toggleFocusArea(value, area.id))}
            className={cn(
              'flex min-h-11 items-center gap-2 rounded-full border px-4 text-[15px] transition-colors',
              'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50',
              on
                ? 'border-primary bg-primary font-semibold text-primary-foreground'
                : 'bg-card font-medium enabled:hover:border-primary/40'
            )}
          >
            <span aria-hidden="true">{area.emoji}</span>
            {area.label}
          </button>
        )
      })}
    </div>
  )
}
