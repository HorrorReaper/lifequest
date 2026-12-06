import { cn } from '@/lib/utils'

// Small pieces the dashboard hero adds around the hiker on the trail for the
// running plan block (`heroSceneFor`). Like the office's desk, each is drawn
// in the hiker's own 40 x 64 coordinate space and laid in a box of the same
// size as the figure, so it lines up with it at every size. Both go behind
// the figure; reaching past its edges is fine (`overflow-visible`).

const LAYER = 'pointer-events-none absolute inset-0 h-full w-full overflow-visible'

/**
 * A park bench by the path for a Break block. The hiker sits on it in
 * `AvatarFigure`'s `rest` pose, whose hips drop to the seat (y 48 here).
 */
export function TrailBench({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" data-slot="hero-bench" viewBox="0 0 40 64" className={cn(LAYER, className)}>
      <g className="fill-[#8c6a45] dark:fill-[#5f4c37]">
        <rect x="3" y="30" width="3" height="36" rx="1" />
        <rect x="36" y="30" width="3" height="36" rx="1" />
      </g>
      <g className="fill-[#a9825a] dark:fill-[#6b5a43]">
        <rect x="-1" y="32" width="44" height="4" rx="1.2" />
        <rect x="-1" y="38.5" width="44" height="4" rx="1.2" />
      </g>
      <rect x="-3" y="48.6" width="48" height="3.6" rx="1.2" className="fill-[#b88f62] dark:fill-[#7a6448]" />
    </svg>
  )
}

/** Speed lines and a puff of dust behind the hiker jogging an Exercise block. */
export function JogTrail({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" data-slot="hero-jog-trail" viewBox="0 0 40 64" className={cn(LAYER, className)}>
      {/* Right behind its back (the body starts at x 13), clear of the
          speech bubble to the left of the figure. */}
      <g strokeWidth="1.2" strokeLinecap="round" className="stroke-[#4c4538]/40 dark:stroke-white/35">
        <path d="M3 27 H11" />
        <path d="M0 34 H10" />
        <path d="M4 41 H11" />
      </g>
      <g className="fill-[#e3d6b4] dark:fill-[#5a5240]">
        <circle cx="4" cy="61" r="2" />
        <circle cx="-1" cy="60" r="1.4" />
        <circle cx="-5" cy="61.4" r="1" />
      </g>
    </svg>
  )
}
