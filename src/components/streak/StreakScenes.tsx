import type { CSSProperties, ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { AvatarFigure } from '@/components/profile/AvatarFigure'
import type { EquippedItems } from '@/lib/avatar'
import { stopBonus } from '@/lib/streak-goal'
import type { StreakMilestone } from '@/lib/streak'
import { cn } from '@/lib/utils'
import { TrailFlag } from './TrailFlag'
import { footstepsTo, slotsFor, TRAIL_BOX, TRAIL_PATH, type TrailSlot } from './trail-path'
import styles from './streak-trail.module.css'

const DAY_BOX = { width: 360, height: 364 } as const

type Box = { readonly width: number; readonly height: number }

/** A place in a box, in the drawing's own units, for HTML laid over it. */
function place(box: Box, { x, y, width, height }: { x: number; y: number; width?: number; height?: number }): CSSProperties {
  const percent = (value: number, of: number) => `${(value / of) * 100}%`
  return {
    left: percent(x, box.width),
    top: percent(y, box.height),
    width: width === undefined ? undefined : percent(width, box.width),
    height: height === undefined ? undefined : percent(height, box.height),
  }
}

function SceneBox({ box, children }: { box: Box; children: ReactNode }) {
  return (
    <div className={cn(styles.slot, 'absolute inset-0')}>
      <div className={styles.box} style={{ '--box-ratio': box.width / box.height } as CSSProperties}>
        {children}
      </div>
    </div>
  )
}

function Tree({ x, y, scale, deep = false }: { x: number; y: number; scale: number; deep?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x="-3" y="-22" width="6" height="22" fill="#7a6a4c" />
      <circle cy="-36" r="19" fill={deep ? 'var(--leaf-deep)' : 'var(--leaf)'} />
      <circle cx="-6" cy="-41" r="9" fill="#fff" opacity="0.12" />
    </g>
  )
}

/** The figure's box around its feet, `height` units tall. */
function hikerAt(box: Box, feet: { x: number; y: number }, height: number) {
  const width = (height * 40) / 64
  // The soles are at 61 of the figure's 64 units.
  return place(box, { x: feet.x - width / 2, y: feet.y - (height * 61) / 64, width, height })
}

/**
 * The hiker of either scene. The shared `layoutId` makes it one figure: when
 * the sunrise gives way to the mountain it shrinks to its place at the foot of
 * the trail instead of fading out and in.
 */
function SceneHiker({ style, children }: { style: CSSProperties; children: ReactNode }) {
  const reduceMotion = useReducedMotion()
  return (
    <motion.div
      layoutId="streak-hiker"
      className="absolute"
      style={style}
      transition={{ duration: reduceMotion ? 0 : 0.8, ease: [0.4, 0.1, 0.15, 1] }}
    >
      {children}
    </motion.div>
  )
}

const WEEK_PATH =
  'M-300 300C-160 320 -80 316 -14 296C50 272 96 312 150 300S250 268 300 290S360 304 400 294S560 280 660 300'
const WEEK_DOTS = [30, 81, 132, 183, 234, 285, 333]
const WEEK_HEIGHTS = [291, 294, 300, 291, 281, 284, 301]
const LEAF_COLORS = ['var(--flag)', 'var(--leaf)', 'var(--sun)', 'var(--title)']

interface DaySceneProps {
  equippedItems: EquippedItems
  /** Labels for the coming week, today first. Left out once a goal is reached. */
  week?: readonly string[]
  /** Plant the flag next to the hiker: the goal has been reached. */
  flag?: boolean
}

/** Sunrise behind the cheering hiker, on day one and at every goal. */
export function DayScene({ equippedItems, week, flag = false }: DaySceneProps) {
  const feet = { x: flag ? 150 : 180, y: 230 }
  return (
    <SceneBox box={DAY_BOX}>
      <svg
        viewBox={`0 0 ${DAY_BOX.width} ${DAY_BOX.height}`}
        aria-hidden="true"
        className="absolute inset-0 size-full overflow-visible"
      >
        {[176, 140, 104].map((radius, index) => (
          <circle
            key={radius}
            cx="180"
            cy="110"
            r={radius}
            fill="var(--sun)"
            opacity={[0.2, 0.34, 1][index]}
            className={styles.rays}
            style={{ animationDelay: `${(2 - index) * 0.1}s` }}
          />
        ))}
        <path d="M-300 150Q-140 110 0 158Q60 114 130 150T260 142T360 130Q460 100 660 150V900H-300Z" fill="var(--far)" />
        <path d="M-300 210Q-120 170 0 200Q80 158 190 192T360 174Q470 150 660 200V900H-300Z" fill="var(--mid)" />
        <Tree x={34} y={212} scale={1.25} />
        <Tree x={66} y={204} scale={0.8} />
        <Tree x={326} y={206} scale={1.4} />
        <Tree x={290} y={200} scale={0.75} />
        <path d="M-300 260Q-120 246 0 238Q90 206 180 222T360 228Q470 236 660 260V900H-300Z" fill="var(--near)" />
        <ellipse cx={feet.x} cy="231" rx="54" ry="7" fill="var(--leaf-deep)" opacity="0.4" />

        <path d={WEEK_PATH} fill="none" stroke="var(--path)" strokeWidth="22" />
        {week ? (
          <>
            {week.map((label, index) => (
              <g key={label} transform={`translate(${WEEK_DOTS[index]} ${WEEK_HEIGHTS[index]})`}>
                {index === 0 ? (
                  <g className={styles.stamp}>
                    <circle r="17" fill="#285541" />
                    <path
                      d="M-7 .5l5 5 9-10"
                      fill="none"
                      stroke="#fbf6e6"
                      strokeWidth="3.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                ) : (
                  <circle r="8" fill="var(--stone)" />
                )}
                {index === 6 && (
                  <>
                    <path d="M0 0V-32" stroke="#5c4630" strokeWidth="3" strokeLinecap="round" />
                    <path d="M1 -32L-20 -25L1 -17Z" fill="var(--flag)" />
                    <text x="14" y="-39" textAnchor="end" fontSize="13" fontWeight="700" fill="var(--ink)">
                      +{stopBonus(7)} XP
                    </text>
                  </>
                )}
                <text
                  y="34"
                  textAnchor="middle"
                  fontSize="13"
                  fontWeight={index === 0 ? 700 : 500}
                  fill="var(--ink)"
                >
                  {label}
                </text>
              </g>
            ))}
          </>
        ) : (
          // The way that was walked.
          <path
            d={WEEK_PATH}
            fill="none"
            stroke="var(--step)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray="0.1 13"
          />
        )}

        {Array.from({ length: 18 }, (_, index) => (
          <ellipse
            key={index}
            cx={14 + index * 19.5}
            cy={-220 + ((index * 37) % 90)}
            rx="4"
            ry="8"
            fill={LEAF_COLORS[index % LEAF_COLORS.length]}
            className={styles.leaf}
            style={
              {
                '--drift': `${(index % 2 ? 1 : -1) * (12 + (index % 5) * 8)}px`,
                '--turn': `${200 + index * 30}deg`,
                animationDelay: `${((index * 7) % 10) / 10}s`,
              } as CSSProperties
            }
          />
        ))}
      </svg>
      <SceneHiker style={hikerAt(DAY_BOX, feet, 226)}>
        <div className={cn(styles.cheer, 'size-full')}>
          <AvatarFigure
            equippedItems={equippedItems}
            pose="greet"
            decorative
            className="avatar-waving size-full text-primary dark:text-[#7fb08f]"
          />
        </div>
      </SceneHiker>
      {flag && (
        <div className="absolute" style={place(DAY_BOX, { x: 228, y: 116, width: 84, height: 116 })}>
          <TrailFlag className={cn(styles.plant, 'size-full')} />
        </div>
      )}
    </SceneBox>
  )
}

const STOP_CAPTIONS: Record<number, string> = {
  2: 'First steps',
  5: 'A good stretch',
  7: 'One full week',
  14: 'Two full weeks',
  30: 'A whole month',
  100: 'Triple digits',
}

interface TrailSceneProps {
  equippedItems: EquippedItems
  stops: readonly StreakMilestone[]
  /** Length of the stop the flag stands at, or null while none is picked. */
  picked: number | null
  /** Called with a stop's length; without it only the picked stop is shown. */
  onPick?: (days: number) => void
}

/** The mountain with the hiker at its foot and a stop in every bend. */
export function TrailScene({ equippedItems, stops, picked, onPick }: TrailSceneProps) {
  const slots = slotsFor(stops.length)
  const slotOf = (days: number | null): TrailSlot | undefined =>
    slots[stops.findIndex((stop) => stop.days === days)]
  const goal = slotOf(picked)
  const steps = goal ? footstepsTo(goal.marker) : []

  return (
    <SceneBox box={TRAIL_BOX}>
      <svg
        viewBox={`0 0 ${TRAIL_BOX.width} ${TRAIL_BOX.height}`}
        aria-hidden="true"
        className="absolute inset-0 size-full overflow-visible"
      >
        <circle cx="292" cy="36" r="30" fill="var(--sun)" />
        <path d="M-300 170Q-120 60 0 134Q50 54 96 104T200 104T300 86T360 104Q470 60 660 170V900H-300Z" fill="var(--far)" />
        <path
          d="M180 34C206 48 226 80 286 104C338 126 372 180 400 240C450 330 560 400 660 420V900H-300V420C-200 400 -90 330 -40 240C-10 176 38 126 82 102C130 76 156 48 180 34Z"
          fill="var(--near)"
        />
        <path d="M180 34C206 48 226 80 286 104C250 118 226 92 196 98C160 106 128 84 82 102C130 76 156 48 180 34Z" fill="var(--peak)" />
        <Tree x={26} y={220} scale={0.62} />
        <Tree x={338} y={244} scale={0.72} />
        <Tree x={334} y={318} scale={0.8} />
        <Tree x={20} y={392} scale={0.8} />
        <Tree x={318} y={154} scale={0.5} />
        <Tree x={62} y={146} scale={0.45} />
        <path d="M-300 500Q-120 470 0 478Q90 454 190 468T360 460Q480 450 660 490V900H-300Z" fill="var(--fore)" />
        <Tree x={300} y={556} scale={1.1} deep />
        <Tree x={338} y={570} scale={1.4} deep />
        <Tree x={24} y={568} scale={1.2} deep />
        <path
          d={`M-300 440C-200 452 -100 446 -14 445${TRAIL_PATH.replace(/^M[^C]*/, '')}`}
          fill="none"
          stroke="var(--path)"
          strokeWidth="13"
          strokeLinecap="round"
        />
        <g key={picked} fill="var(--step)">
          {steps.map((step, index) => (
            <circle
              key={index}
              cx={step.x}
              cy={step.y}
              r="2.3"
              className={styles.step}
              style={{ animationDelay: `${index * 7}ms` }}
            />
          ))}
        </g>
        {slots.map((slot) => (
          <circle
            key={slot.marker.y}
            cx={slot.marker.x}
            cy={slot.marker.y}
            r="8.5"
            fill="var(--stone)"
            stroke="var(--stone-edge)"
            strokeWidth="3"
          />
        ))}
      </svg>

      <SceneHiker style={hikerAt(TRAIL_BOX, { x: 60, y: 446 }, 80)}>
        <AvatarFigure
          equippedItems={equippedItems}
          pose={onPick ? 'stride' : 'greet'}
          decorative
          className={cn('size-full text-primary dark:text-[#7fb08f]', !onPick && 'avatar-waving')}
        />
      </SceneHiker>

      {goal && (
        <div
          key={`flag-${picked}`}
          data-testid="streak-flag"
          className="pointer-events-none absolute z-10"
          style={place(TRAIL_BOX, { x: goal.marker.x - 2, y: goal.marker.y - 42, width: 32, height: 44 })}
        >
          <TrailFlag className={cn(styles.plant, 'size-full')} />
        </div>
      )}

      {onPick ? (
        <div role="group" aria-label="Stops on the trail">
          {stops.map((stop, index) => (
            <button
              key={stop.days}
              type="button"
              aria-pressed={stop.days === picked}
              onClick={() => onPick(stop.days)}
              className={cn(
                stopClasses,
                'cursor-pointer transition active:scale-[.98] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[var(--title)]',
                stop.days === picked
                  ? 'bg-[#285541] text-[#fbf6e6] dark:bg-[#f2d9a0] dark:text-[#1c2822]'
                  : 'bg-[var(--pill)] text-[var(--pill-ink)] hover:brightness-[1.03] dark:hover:brightness-125'
              )}
              style={place(TRAIL_BOX, { x: slots[index].button.left, y: slots[index].button.y, width: slots[index].button.width })}
            >
              <StopLabel stop={stop} />
            </button>
          ))}
        </div>
      ) : (
        stops.map((stop, index) =>
          stop.days === picked ? (
            <div
              key={stop.days}
              aria-hidden="true"
              className={cn(stopClasses, 'bg-[#285541] text-[#fbf6e6] dark:bg-[#f2d9a0] dark:text-[#1c2822]')}
              style={place(TRAIL_BOX, { x: slots[index].button.left, y: slots[index].button.y, width: slots[index].button.width })}
            >
              <StopLabel stop={stop} />
            </div>
          ) : null
        )
      )}
    </SceneBox>
  )
}

const stopClasses =
  'absolute flex min-h-11 min-w-max -translate-y-1/2 items-center justify-between gap-2 rounded-[0.95rem] px-3 py-1.5 text-left leading-tight whitespace-nowrap'

function StopLabel({ stop }: { stop: StreakMilestone }) {
  return (
    <>
      <span>
        <span className="block text-base font-bold">{stop.days} days</span>
        <span className={cn(styles.caption, 'text-xs opacity-80')}>{STOP_CAPTIONS[stop.days]}</span>
      </span>
      <span className="text-[0.8125rem] font-semibold">+{stop.bonus} XP</span>
    </>
  )
}
