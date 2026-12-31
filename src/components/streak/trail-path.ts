/**
 * The path up the mountain on the streak trail, in the units of `TRAIL_BOX`
 * (origin top left). Kept as plain curves so the points along it can be
 * computed anywhere: the browser's `getPointAtLength` does not exist on the
 * server or in tests.
 */

export interface Point {
  x: number
  y: number
}

type Curve = readonly [Point, Point, Point]

export const TRAIL_BOX = { width: 360, height: 458 } as const

const at = (x: number, y: number): Point => ({ x, y })

const START = at(-14, 445)
const CURVES: readonly Curve[] = [
  [at(90, 446), at(190, 440), at(260, 432)],
  [at(332, 422), at(332, 344), at(262, 338)],
  [at(200, 333), at(150, 341), at(98, 333)],
  [at(34, 322), at(38, 246), at(98, 240)],
  [at(150, 235), at(200, 243), at(248, 237)],
  [at(304, 229), at(302, 156), at(248, 150)],
  [at(200, 145), at(170, 153), at(132, 147)],
  [at(84, 138), at(88, 94), at(130, 86)],
  [at(158, 80), at(172, 66), at(180, 46)],
]

export const TRAIL_PATH =
  `M${START.x} ${START.y}` +
  CURVES.map((curve) => `C${curve.map((point) => `${point.x} ${point.y}`).join(' ')}`).join('')

/** A place on the trail where a goal can stand, and where its button goes. */
export interface TrailSlot {
  marker: Point
  /** Left edge and width of the button; it is centred on `y`. */
  button: { left: number; width: number; y: number }
}

/** From the foot of the mountain to the summit, one in each bend. */
export const TRAIL_SLOTS: readonly TrailSlot[] = [
  { marker: at(313, 385), button: { left: 112, width: 184, y: 386 } },
  { marker: at(52, 286), button: { left: 72, width: 196, y: 287 } },
  { marker: at(289, 194), button: { left: 76, width: 196, y: 194 } },
  { marker: at(180, 46), button: { left: 112, width: 184, y: 117 } },
]

/**
 * The slots for `count` stops. Fewer stops than slots leave the lower bends
 * empty, so the furthest one always stands on the summit.
 */
export function slotsFor(count: number): TrailSlot[] {
  return count > 0 ? TRAIL_SLOTS.slice(-count) : []
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

function sampleTrail(stepsPerCurve = 60): Point[] {
  const points = [START]
  let from = START
  for (const [c1, c2, to] of CURVES) {
    for (let i = 1; i <= stepsPerCurve; i += 1) {
      const t = i / stepsPerCurve
      const u = 1 - t
      const axis = (key: 'x' | 'y') =>
        u ** 3 * from[key] + 3 * u ** 2 * t * c1[key] + 3 * u * t ** 2 * c2[key] + t ** 3 * to[key]
      points.push(at(axis('x'), axis('y')))
    }
    from = to
  }
  return points
}

const SAMPLES = sampleTrail()

/** Evenly spaced points from the start of the trail up to `end`. */
export function footstepsTo(end: Point, spacing = 11): Point[] {
  const last = SAMPLES.reduce(
    (best, point, index) => (distance(point, end) < distance(SAMPLES[best], end) ? index : best),
    0
  )
  const steps: Point[] = []
  let walked = 0
  for (let i = 1; i <= last; i += 1) {
    walked += distance(SAMPLES[i - 1], SAMPLES[i])
    if (walked >= spacing) {
      // One decimal is plenty for a dot, and keeps the markup short.
      steps.push(at(Math.round(SAMPLES[i].x * 10) / 10, Math.round(SAMPLES[i].y * 10) / 10))
      walked = 0
    }
  }
  return steps
}
