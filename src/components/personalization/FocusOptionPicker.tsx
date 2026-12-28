'use client'

import { CheckIcon, PlusIcon } from 'lucide-react'
import { focusAreaOf, toggleFocusOption, type FocusAnswer, type FocusAreaId } from '@/lib/focus-areas'
import { cn } from '@/lib/utils'

interface FocusOptionPickerProps {
  area: FocusAreaId
  value: FocusAnswer[]
  onChange: (next: FocusAnswer[]) => void
  disabled?: boolean
}

/**
 * The answers to one area's follow-up question, as many as fit. For onboarding
 * and Settings, which both show the question itself as their heading.
 */
export function FocusOptionPicker({ area: id, value, onChange, disabled = false }: FocusOptionPickerProps) {
  const area = focusAreaOf(id)
  const chosen = value.find((answer) => answer.area === id)?.options ?? []
  return (
    <div role="group" aria-label={area.question} className="space-y-2">
      {area.options.map((option) => {
        const on = chosen.includes(option.id)
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChange(toggleFocusOption(value, id, option.id))}
            className={cn(
              'flex min-h-14 w-full items-center gap-3 rounded-2xl border bg-card px-4 py-2.5 text-left font-semibold transition-colors',
              'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50',
              on ? 'border-primary bg-primary/10' : 'enabled:hover:border-primary/40'
            )}
          >
            <span aria-hidden="true" className="text-2xl leading-none">
              {option.emoji}
            </span>
            <span className="min-w-0 flex-1">{option.label}</span>
            <span
              aria-hidden="true"
              className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-full',
                on ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
              )}
            >
              {on ? <CheckIcon className="size-4" strokeWidth={3} /> : <PlusIcon className="size-4" strokeWidth={2.5} />}
            </span>
          </button>
        )
      })}
    </div>
  )
}
