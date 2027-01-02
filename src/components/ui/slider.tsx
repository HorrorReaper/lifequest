import { Slider as SliderPrimitive } from "@base-ui/react/slider"

import { cn } from "@/lib/utils"

function Slider({
  className,
  thumbLabel,
  unsetLabel,
  defaultValue,
  value,
  min = 0,
  max = 100,
  ...props
}: SliderPrimitive.Root.Props & {
  thumbLabel?: string
  /**
   * Set while nothing has been chosen yet: `value` is then only where the
   * thumb waits, drawn hollow on an empty track, and this text is what screen
   * readers hear instead of it. A tap that lands on the waiting value changes
   * nothing, so the caller has to listen to `onValueCommitted` as well.
   */
  unsetLabel?: string
}) {
  const unset = unsetLabel !== undefined
  const _values = Array.isArray(value)
    ? value
    : Array.isArray(defaultValue)
      ? defaultValue
      : [min, max]

  return (
    <SliderPrimitive.Root
      className={cn(
        // The padding is half a thumb, which overhangs the track at both ends.
        "data-[orientation=horizontal]:w-full data-[orientation=horizontal]:px-2.5 data-[orientation=vertical]:h-full data-[orientation=vertical]:py-2.5",
        className
      )}
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      // Not "edge": that hides the thumb until it has been measured, and the
      // journal mounts its steps hidden, where there is nothing to measure.
      thumbAlignment="center"
      {...props}
    >
      <SliderPrimitive.Control className="relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-[orientation=horizontal]:h-10 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-40 data-[orientation=vertical]:w-10 data-[orientation=vertical]:flex-col">
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="relative grow overflow-hidden rounded-full bg-muted-foreground/25 ring-1 ring-foreground/10 select-none data-[orientation=horizontal]:h-2 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-2"
        >
          <SliderPrimitive.Indicator
            data-slot="slider-range"
            className={cn(
              "bg-primary select-none data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full",
              unset && "opacity-0"
            )}
          />
        </SliderPrimitive.Track>
        {Array.from({ length: _values.length }, (_, index) => (
          <SliderPrimitive.Thumb
            data-slot="slider-thumb"
            key={index}
            aria-label={thumbLabel}
            getAriaValueText={unset ? () => unsetLabel : undefined}
            className={cn(
              "relative block size-5 shrink-0 rounded-full border-2 border-background bg-primary shadow-[0_2px_8px_rgb(0_0_0_/_0.22)] ring-1 ring-foreground/15 ring-ring/40 transition-[color,box-shadow,transform] select-none after:absolute after:-inset-3 hover:scale-110 hover:ring-3 focus-visible:ring-3 focus-visible:outline-hidden active:scale-105 active:ring-3 disabled:pointer-events-none disabled:opacity-50",
              unset && "border-primary bg-background"
            )}
          />
        ))}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }
