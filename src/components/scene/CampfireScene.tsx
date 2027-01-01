import { useId, type CSSProperties } from 'react'
import { AvatarFigure } from '@/components/profile/AvatarFigure'
import type { EquippedItems } from '@/lib/avatar'
import { cn } from '@/lib/utils'
import styles from './campfire-scene.module.css'
import { hikerAt, SceneBox } from './SceneBox'

const BOX = { width: 360, height: 226 } as const
const FEET = { x: 135, y: 176 }

const STARS = [
  [40, 40], [88, 50], [126, 32], [178, 34], [214, 4], [236, 58], [336, 64], [20, 64],
  [150, -28], [310, -24], [70, -48], [240, -88], [28, -116], [190, -124], [330, -130], [110, -176], [270, -190],
  [-60, 20], [-120, 54], [-90, -60], [-180, -10], [420, 30], [480, -20], [440, -90], [540, 44],
]
const SPARKS = [
  { x: -4, y: -44, drift: -14 },
  { x: 5, y: -40, drift: 12 },
  { x: 0, y: -48, drift: 5 },
]

function Tree({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x="-3" y="-22" width="6" height="22" fill="#4d4a35" />
      <circle cy="-36" r="19" fill="#305a45" />
    </g>
  )
}

/**
 * Night has fallen: the hiker stands by the campfire and waves. Fills its
 * positioned parent; where there is more room the sky grows, not the hiker.
 * The ground ends in a curve filled with `--card`, so the page goes on
 * underneath on a card background. The same picture after every kind of day:
 * a smaller fire after a weak one would be a grade.
 *
 * Decorative. It brings its own night colours in every theme.
 */
export function CampfireScene({ equippedItems }: { equippedItems: EquippedItems }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  return (
    <div aria-hidden="true" data-testid="campfire-scene" className="absolute inset-0 overflow-hidden bg-[#274a4d]">
      <SceneBox box={BOX}>
        <svg viewBox={`0 0 ${BOX.width} ${BOX.height}`} className="absolute inset-0 size-full overflow-visible">
          <defs>
            <linearGradient id={`${id}-sky`} gradientUnits="userSpaceOnUse" x1="0" y1="-54" x2="0" y2="226">
              <stop offset="0" stopColor="#274a4d" />
              <stop offset="0.45" stopColor="#5f8079" />
              <stop offset="0.72" stopColor="#e2ab69" />
            </linearGradient>
            <radialGradient id={`${id}-glow`}>
              <stop offset="0" stopColor="#ffd27a" stopOpacity="0.75" />
              <stop offset="1" stopColor="#ffd27a" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect x="-400" y="-54" width="1160" height="280" fill={`url(#${id}-sky)`} />
          {STARS.map(([x, y], index) => (
            <circle key={`${x}:${y}`} cx={x} cy={y} r={index % 3 ? 1.1 : 1.7} fill="#f8ebc6" opacity="0.85" />
          ))}
          <path transform="translate(298 64)" d="M6 -18A18 18 0 1 0 16 9A15 15 0 0 1 6 -18Z" fill="#f8ebc6" />

          <path d="M-400 130Q-180 80 0 122Q40 74 86 104T176 96T268 84T360 108Q520 70 760 130V300H-400Z" fill="#55776a" />
          <path d="M-400 150Q-140 120 0 150Q80 112 180 136T360 124Q540 110 760 150V300H-400Z" fill="#3a6250" />
          <Tree x={-52} y={172} scale={1.1} />
          <Tree x={28} y={168} scale={1.3} />
          <Tree x={62} y={162} scale={0.8} />
          <Tree x={334} y={166} scale={1.35} />
          <Tree x={298} y={162} scale={0.8} />
          <Tree x={408} y={170} scale={1} />
          <path d="M-400 190Q-160 160 0 174Q90 152 180 160T360 164Q520 170 760 190V300H-400Z" fill="#2c5240" />

          <ellipse className={styles.glow} cx="222" cy="168" rx="104" ry="46" fill={`url(#${id}-glow)`} />
          <ellipse cx={FEET.x} cy={FEET.y} rx="30" ry="4" fill="#16302a" opacity="0.45" />
          <g transform="translate(222 176)">
            <path d="M-22 1L20 -9M22 1L-20 -9" stroke="#5c4630" strokeWidth="7" strokeLinecap="round" />
            <path
              className={styles.flame}
              d="M0 -58C5 -40 21 -32 17 -13C15 -3 7 0 0 0C-7 0 -16 -3 -17 -14C-18 -26 -8 -29 -7 -41C-3 -38 -1 -46 0 -58Z"
              fill="#dd6b2c"
            />
            <path
              className={cn(styles.flame, styles.core)}
              d="M1 -34C4 -24 11 -19 9 -9C8 -3 4 -1 0 -1C-5 -1 -9 -4 -9 -10C-9 -17 -3 -19 1 -34Z"
              fill="#f8cf6c"
            />
            {SPARKS.map(({ x, y, drift }, index) => (
              <circle
                key={drift}
                className={styles.spark}
                cx={x}
                cy={y}
                r="1.6"
                fill="#f8cf6c"
                style={{ '--drift': `${drift}px`, animationDelay: `${index}s` } as CSSProperties}
              />
            ))}
          </g>
          <path d="M-400 214Q-180 188 0 208Q100 190 200 202T360 196Q560 184 760 214V300H-400Z" fill="var(--card)" />
        </svg>
        <div className="avatar-waving absolute" style={hikerAt(BOX, FEET, 125)}>
          <AvatarFigure equippedItems={equippedItems} pose="hello" decorative className="size-full text-[#3b7a5b]" />
        </div>
      </SceneBox>
    </div>
  )
}
