"use client"

import type { CSSProperties } from "react"
import { Check, Loader2 } from "lucide-react"

import { CHECK_POP_CLASS, CHECK_WAVE_CLASS, CheckBurst } from "@/components/ui/check-burst"
import { cn } from "@/lib/utils"

interface CompletionToggleProps {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  /** The item's own name; the label becomes "Complete …" or "Reopen …". */
  itemLabel: string
  /** The whole name of the control, where "Complete …" does not say it. */
  label?: string
  disabled?: boolean
  busy?: boolean
  /** It was ticked off just now: pop, draw the tick and let the leaves fly. */
  celebrating?: boolean
  /** Every item of the day is done: the filled circle turns green. */
  allDone?: boolean
  /** Its place in the list while the day's closing wave runs over it. */
  waveIndex?: number
  className?: string
  /** Classes for the open circle, e.g. a priority's colour. */
  openClassName?: string
}

/**
 * The one control that marks an item done or not done.
 *
 * A plain button with role="checkbox" rather than the Checkbox primitive,
 * which pairs its visible box with a hidden native input. That pair showed up
 * in accessibility tooling as two checkboxes per task, one of them unnamed.
 * Here there is exactly one element, it has a name that says what pressing it
 * does, and the hit area is 44px even though the circle is smaller.
 *
 * While a tick is being saved the circle already shows it, without a spinner:
 * the change is optimistic and its animation is playing.
 */
export function CompletionToggle({
  checked,
  onCheckedChange,
  itemLabel,
  label,
  disabled = false,
  busy = false,
  celebrating = false,
  allDone = false,
  waveIndex,
  className,
  openClassName,
}: CompletionToggleProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label ?? (checked ? `Reopen ${itemLabel}` : `Complete ${itemLabel}`)}
      aria-busy={busy || undefined}
      disabled={disabled || busy}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "group/toggle relative -m-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full outline-none disabled:cursor-not-allowed",
        className
      )}
    >
      {celebrating && <CheckBurst />}
      <span
        aria-hidden="true"
        className={cn(
          "flex size-7 items-center justify-center rounded-full border-2 transition-colors",
          "group-focus-visible/toggle:ring-3 group-focus-visible/toggle:ring-ring/50",
          disabled && "opacity-50",
          celebrating && CHECK_POP_CLASS,
          waveIndex !== undefined && CHECK_WAVE_CLASS,
          checked
            ? allDone
              ? "border-green-700 bg-green-700 text-white dark:border-green-600 dark:bg-green-600"
              : "border-primary bg-primary text-primary-foreground"
            : cn("border-muted-foreground/45 bg-background group-hover/toggle:border-primary", openClassName)
        )}
        style={waveIndex === undefined ? undefined : ({ "--index": waveIndex } as CSSProperties)}
      >
        {busy && !checked ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          checked && <Check className="size-4" strokeWidth={3} />
        )}
      </span>
    </button>
  )
}
