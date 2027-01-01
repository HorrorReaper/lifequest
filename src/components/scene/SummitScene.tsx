import type { CSSProperties } from 'react'
import { AvatarFigure } from '@/components/profile/AvatarFigure'
import type { EquippedItems } from '@/lib/avatar'
import { cn } from '@/lib/utils'
import { hikerAt, SceneBox } from './SceneBox'
import styles from './summit-scene.module.css'

const BOX = { width: 360, height: 196 } as const
const SUMMIT = { x: 180, y: 130 }
const SUN = { x: 180, y: 84 }

/** Where each leaf ends up from the summit, its delay (s) and its turn (deg). */
const LEAVES = [
  [-60, -34, 0, 160], [58, -40, 0.1, -190], [-84, 8, 0.16, 240], [86, 4, 0.05, -150],
  [-30, -62, 0.22, 120], [34, -66, 0.28, -220], [-104, -22, 0.3, 200], [108, -26, 0.2, -160],
]
const LEAF_COLORS = ['#3f8a57', '#e0a33e', '#7fa548']

function Tree({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x="-2.5" y="-16" width="5" height="18" fill="var(--trunk)" />
      <circle cy="-28" r="16" fill="var(--leaf)" />
    </g>
  )
}

interface SummitSceneProps {
  equippedItems: EquippedItems
  /** Walk up and cheer once; otherwise the hiker simply stands on top. */
  playing?: boolean
}

/**
 * The day's work is done: the sun comes up, the hiker climbs the last slope
 * and cheers on top. Fills its positioned parent. Decorative.
 */
export function SummitScene({ equippedItems, playing = false }: SummitSceneProps) {
  const hiker = hikerAt(BOX, SUMMIT, 67)
  return (
    <div
      aria-hidden="true"
      data-testid="summit-scene"
      data-playing={playing || undefined}
      className={cn('absolute inset-0 overflow-hidden', styles.sky, playing && styles.playing)}
    >
      <SceneBox box={BOX}>
        <svg viewBox={`0 0 ${BOX.width} ${BOX.height}`} className="absolute inset-0 size-full overflow-visible">
          <g className={styles.sun}>
            <g className={styles.rays} stroke="var(--ray)" strokeWidth="4" strokeLinecap="round" opacity="0.8">
              {Array.from({ length: 12 }, (_, index) => (
                <path
                  key={index}
                  d={`M${SUN.x} ${SUN.y - 48}v-12`}
                  transform={`rotate(${index * 30} ${SUN.x} ${SUN.y})`}
                />
              ))}
            </g>
            <circle cx={SUN.x} cy={SUN.y} r="38" fill="var(--sun)" />
          </g>
          <path
            d="M-400 150Q-200 96 -40 138Q40 96 110 136T250 130T360 126Q520 92 760 140V300H-400Z"
            fill="var(--far)"
          />
          <path
            d="M-400 176Q-120 130 20 160Q90 136 150 160T300 152Q480 130 760 170V300H-400Z"
            fill="var(--mid)"
          />
          <Tree x={-90} y={172} scale={1} />
          <Tree x={22} y={172} scale={1} />
          <Tree x={292} y={168} scale={0.7} />
          <Tree x={322} y={172} scale={1.1} />
          <Tree x={440} y={172} scale={1} />
          <path
            d="M-400 190Q-120 182 40 176C100 168 140 140 168 131Q180 127 194 132C230 146 270 168 330 176Q500 184 760 190V300H-400Z"
            fill="var(--near)"
          />
          <path d="M168 131Q180 127 194 132Q186 137 180 135Q174 138 168 131Z" fill="var(--grass)" />
        </svg>
        {playing && (
          <div className={cn(styles.climber, 'absolute')} style={hiker}>
            <AvatarFigure equippedItems={equippedItems} walking decorative className="size-full text-[#27543f]" />
          </div>
        )}
        <div className={cn(styles.cheer, 'absolute', playing && 'avatar-waving')} style={hiker}>
          <AvatarFigure equippedItems={equippedItems} pose="greet" decorative className="size-full text-[#27543f]" />
        </div>
        {playing && (
          <svg viewBox={`0 0 ${BOX.width} ${BOX.height}`} className="absolute inset-0 size-full overflow-visible">
            <g transform={`translate(${SUN.x} ${SUN.y + 8})`}>
              {LEAVES.map(([x, y, delay, turn], index) => (
                <path
                  key={`${x}:${y}`}
                  className={styles.flying}
                  d="M-6 0Q-5 -6 6 -5Q5 5 -6 0Z"
                  fill={LEAF_COLORS[index % LEAF_COLORS.length]}
                  style={
                    { '--x': `${x}px`, '--y': `${y}px`, '--delay': `${delay}s`, '--turn': `${turn}deg` } as CSSProperties
                  }
                />
              ))}
            </g>
          </svg>
        )}
      </SceneBox>
    </div>
  )
}
