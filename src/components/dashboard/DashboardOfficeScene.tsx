import { TILE, SCENE_HEIGHT } from '@/components/dashboard/DashboardHeroScene'
import { cn } from '@/lib/utils'

// The hero's indoor scene, for while a Deep Work block of today's plan runs
// (`heroSceneFor` in src/lib/hero-scene.ts). Two pieces: the room behind the
// hiker, and the desk in front of it. The desk is drawn in the hiker's own
// 40 x 64 coordinate space and sits on top of the figure, so it hides the
// legs and the laptop meets the hands at every size the figure is drawn.

/**
 * The room: wall, floor, a clock, a plant and a window out onto the
 * trail's hills.
 * Purely decorative, like the trail scene, and cropped the same way
 * (`xMidYMax slice` on the same 480 x 140 frame): a phone shows about
 * x 85-395, so the window stays inside that.
 */
export function DashboardOfficeScene({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      data-slot="hero-office"
      viewBox={`0 0 ${TILE} ${SCENE_HEIGHT}`}
      preserveAspectRatio="xMidYMax slice"
      className={cn('h-full w-full', className)}
    >
      <rect width={TILE} height={SCENE_HEIGHT} className="fill-[#efe7d8] dark:fill-[#25221d]" />
      <rect y="116" width={TILE} height="24" className="fill-[#d4c19f] dark:fill-[#3a3228]" />
      <rect y="114" width={TILE} height="3" className="fill-[#c4ae88] dark:fill-[#4a4033]" />

      {/* The window, with the trail's hills and sun outside. */}
      <g>
        <rect x="300" y="22" width="84" height="62" rx="4" className="fill-[#fbf8f1] dark:fill-[#3b362e]" />
        <rect x="304" y="26" width="76" height="54" rx="2" className="fill-[#dcebf0] dark:fill-[#1f2a33]" />
        <circle cx="362" cy="40" r="7" className="fill-[#f2c96a] dark:fill-[#d9cf9f]" />
        <path d="M304 66 Q330 54 352 62 T380 58 V80 H304 Z" className="fill-[#b9d19a] dark:fill-[#3d5c37]" />
        <path d="M304 74 Q342 68 380 72 V80 H304 Z" className="fill-[#9cc37f] dark:fill-[#34502f]" />
        <path d="M342 26 V80" strokeWidth="3" className="stroke-[#fbf8f1] dark:stroke-[#3b362e]" />
        <rect x="296" y="84" width="92" height="4" rx="1.5" className="fill-[#c4ae88] dark:fill-[#4a4033]" />
      </g>

      {/* A wall clock above the hiker's head. */}
      <g>
        <circle cx="276" cy="32" r="9" className="fill-[#fbf8f1] stroke-[#a9825a] dark:fill-[#3b362e] dark:stroke-[#6b5d44]" strokeWidth="2" />
        <path d="M276 32 V26.5 M276 32 L279.5 34" strokeWidth="1.4" strokeLinecap="round" className="stroke-[#4c4538] dark:stroke-[#c9c2b0]" />
      </g>

      {/* A plant on the floor, right of the desk on a wide screen. */}
      <g>
        <rect x="420" y="98" width="20" height="18" rx="3" fill="#b4643c" />
        <path
          d="M430 98 Q420 80 425 68 M430 98 Q436 82 446 76 M430 98 Q430 84 433 72"
          fill="none"
          stroke="#6e9e58"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>
    </svg>
  )
}

/**
 * The desk in front of the hiker, with a laptop seen from the side and a mug.
 * Lay it over the figure in a box of the same size; it reaches past the
 * figure's edges and below its feet (`overflow-visible`), down to the
 * hero's bottom edge.
 */
export function OfficeDesk({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      data-slot="hero-desk"
      viewBox="0 0 40 64"
      className={cn('pointer-events-none overflow-visible', className)}
    >
      {/* The screen's glow on the hiker's side. */}
      <ellipse cx="33" cy="31" rx="7" ry="5" fill="#dcebf0" opacity="0.45" />
      {/* Laptop: the base on the desk, the screen tilted up away from the hiker. */}
      <rect x="26" y="34.6" width="15" height="1.9" rx="0.6" fill="#c9ced3" stroke="#8d949b" strokeWidth="0.5" />
      <path d="M40.4 35 L37.6 22.6" stroke="#8d949b" strokeWidth="1.8" strokeLinecap="round" />
      {/* Mug. */}
      <rect x="45" y="31" width="4.4" height="5.5" rx="1" fill="#efe9dd" stroke="#b9ae9c" strokeWidth="0.5" />
      <path d="M49.4 32.4 Q51.6 33.6 49.4 35.2" fill="none" stroke="#b9ae9c" strokeWidth="0.7" />
      {/* Desk top and front panel. */}
      <rect x="-14" y="36.5" width="74" height="3" rx="0.8" className="fill-[#a9825a] dark:fill-[#7a6448]" />
      <rect x="-11" y="39.5" width="68" height="34" className="fill-[#94704a] dark:fill-[#5f4c37]" />
      <path d="M-11 39.5 H57" strokeWidth="0.8" className="stroke-[#7f5e3d] dark:stroke-[#4c3d2c]" />
    </svg>
  )
}
