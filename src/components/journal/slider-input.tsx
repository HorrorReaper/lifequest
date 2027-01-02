'use client'

import { Slider } from '@/components/ui/slider'
import { cn } from '@/lib/utils'

interface SliderInputProps {
  min: number
  max: number
  step?: number
  label?: string
  labels?: string[]
  value: number | null
  onChange: (value: number) => void
  disabled?: boolean
}

export function SliderInput({
  min = 1,
  max = 10,
  step = 1,
  label,
  labels,
  value,
  onChange,
  disabled = false,
}: SliderInputProps) {
  // Until the user picks a number there is no answer: the thumb waits in the
  // middle and the readout stays empty, so an untouched slider is never saved
  // as if its lowest value had been chosen.
  const unset = value === null
  // On a step, not between two: a form refuses to submit a value off its steps.
  const waiting = min + Math.round((max - min) / 2 / step) * step
  const pick = (next: number | readonly number[]) =>
    onChange(typeof next === 'number' ? next : next[0])

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 rounded-xl border bg-background/70 p-3">
        <Slider
          thumbLabel={label}
          unsetLabel={unset ? 'Not answered yet' : undefined}
          min={min}
          max={max}
          step={step}
          value={[value ?? waiting]}
          onValueChange={pick}
          // A tap on the waiting thumb is an answer too, but not a change.
          onValueCommitted={unset ? pick : undefined}
          disabled={disabled}
          className="flex-1"
        />
        <span
          className={cn(
            'min-w-[2.5rem] text-center text-lg font-semibold',
            unset ? 'text-muted-foreground' : 'text-primary'
          )}
        >
          {value ?? '–'}
        </span>
      </div>
      {labels && labels.length >= 2 && (
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>{labels[0]}</span>
          <span>{labels[1]}</span>
        </div>
      )}
    </div>
  )
}
