import { useId, type ReactNode } from 'react'
import { AvatarFigure, STARTER_OUTFIT } from '@/components/profile/AvatarFigure'
import { SpeechBubble } from '@/components/ui/speech-bubble'
import type { AvatarSlot } from '@/lib/avatar'
import { cn } from '@/lib/utils'

type Equipped = Record<AvatarSlot, string | null>

interface RitualGreetingSceneProps {
  /** Sunrise over the hills, or night with a campfire. */
  time: 'morning' | 'evening'
  /** What the hiker wears; the starter outfit when left out (admin preview). */
  equippedItems?: Equipped
  /** What the hiker says: the dialog's title. */
  children: ReactNode
}

/**
 * The top of a ritual dialog (the daily briefing in the morning, the evening
 * review at night): a small scene where the avatar says hello and the
 * dialog's title in a speech bubble. In the morning it faces you head to toe
 * in all the gear worn, both arms raised (`greet`); at night it turns to the
 * campfire and raises one hand (`wave`). Place it first in `DialogContent`; it
 * reaches out over the dialog's padding to its edges.
 *
 * The scene and the hiker are decorative; the bubble's content keeps its own
 * semantics (the dialog's title). The band grows with the bubble, so a long
 * title an admin wrote wraps instead of being cut off.
 */
export function RitualGreetingScene({
  time,
  equippedItems = STARTER_OUTFIT,
  children,
}: RitualGreetingSceneProps) {
  const evening = time === 'evening'
  return (
    <div
      data-slot="ritual-greeting"
      data-time={time}
      className="relative -mx-4 -mt-4 flex min-h-36 items-start overflow-hidden rounded-t-xl"
    >
      {evening ? <EveningSky /> : <MorningSky />}

      <div className="relative z-10 max-w-[60%] py-5 pr-3 pl-4">
        <SpeechBubble>{children}</SpeechBubble>
      </div>

      {evening ? (
        <div className="avatar-waving absolute bottom-1 left-[64%] z-10">
          <AvatarFigure
            // By the fire for the night: cap and pack off, turned to the fire.
            equippedItems={{ ...equippedItems, hat: null, backpack: null }}
            pose="wave"
            decorative
            className="h-24 w-auto text-primary"
          />
        </div>
      ) : (
        // Morning: facing you head to toe in everything worn, both arms up.
        <div className="avatar-waving absolute bottom-1 left-[62%] z-10">
          <AvatarFigure
            equippedItems={equippedItems}
            pose="greet"
            decorative
            className="h-32 w-auto text-primary"
          />
        </div>
      )}
    </div>
  )
}

const SCENE = 'absolute inset-0 h-full w-full'

/**
 * Sunrise: a pale blue sky with a peach glow around the sun coming up behind
 * the hills, and the path. The sky stays blue so the waving hand, in skin
 * tone, stands out against it.
 */
function MorningSky() {
  const glow = `${useId().replace(/[^a-zA-Z0-9_-]/g, '')}-dawn`
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 360 144"
      preserveAspectRatio="xMidYMax slice"
      className={SCENE}
    >
      <defs>
        <radialGradient id={glow} cx="300" cy="100" r="120" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#f8d9bb" />
          <stop offset="1" stopColor="#f8d9bb" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="360" height="144" className="fill-[#dde9ee] dark:fill-[#29313d]" />
      <rect width="360" height="144" fill={`url(#${glow})`} className="dark:opacity-30" />
      <circle cx="300" cy="100" r="26" className="fill-[#f5b971] dark:fill-[#d99a5a]" />
      <path d="M0 100 Q100 78 200 94 T360 88 V144 H0 Z" className="fill-[#d9caa4] dark:fill-[#4a4236]" />
      <path d="M0 118 Q130 104 250 114 T360 110 V144 H0 Z" className="fill-[#b9cf98] dark:fill-[#384d33]" />
      <path
        d="M0 134 Q180 124 360 132"
        fill="none"
        strokeWidth="8"
        strokeLinecap="round"
        className="stroke-[#e3d6b4] dark:stroke-[#5a5240]"
      />
    </svg>
  )
}

const STARS = [
  [36, 22],
  [110, 14],
  [176, 30],
  [232, 12],
  [330, 60],
  [214, 54],
  [70, 50],
]

/** Night: stars, a crescent moon, dark hills and a campfire the hiker faces. */
function EveningSky() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 360 144"
      preserveAspectRatio="xMidYMax slice"
      className={cn(SCENE, 'text-[#2b3550]')}
    >
      <rect width="360" height="144" fill="currentColor" />
      {STARS.map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="1.2" fill="#f3ebd2" />
      ))}
      <circle cx="300" cy="32" r="12" fill="#f3ebd2" />
      <circle cx="306" cy="27" r="10.5" fill="currentColor" />
      <path d="M0 104 Q100 86 200 98 T360 92 V144 H0 Z" fill="#3e4a5e" />
      <path d="M0 122 Q130 110 250 118 T360 116 V144 H0 Z" fill="#46553f" />
      {/* The campfire, right of the hiker. */}
      <ellipse cx="322" cy="134" rx="26" ry="7" fill="#f5b971" opacity="0.25" />
      <path d="M308 136 L336 131 M308 131 L336 136" stroke="#7a5b3a" strokeWidth="4" strokeLinecap="round" />
      <path d="M322 132 Q313 122 318 110 Q320 118 324 116 Q322 108 328 102 Q335 118 327 132 Z" fill="#f08a4b" />
      <path d="M322 132 Q318 125 321 119 Q324 124 326 122 Q329 128 325 132 Z" fill="#f7d27a" />
    </svg>
  )
}
