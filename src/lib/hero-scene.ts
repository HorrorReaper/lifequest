import type { DayPlanCategory } from '@/lib/types'

/**
 * Where the dashboard hero's hiker is: out on the trail (the default), or in
 * the office while a Deep Work block of today's plan is running.
 */
export type HeroScene =
  | { kind: 'trail' }
  | {
      kind: 'office'
      /** The running block's title, for the speech bubble. */
      title: string
      /** When the block ends, "HH:mm". */
      until: string
    }

export const TRAIL_SCENE: HeroScene = { kind: 'trail' }

/**
 * Which plan categories move the hiker indoors. Everything not listed keeps
 * it on the trail; a new environment is a new entry here plus its drawing.
 */
const SCENE_BY_CATEGORY: Partial<Record<DayPlanCategory, 'office'>> = {
  deep_work: 'office',
}

interface SceneBlock {
  title: string
  category: DayPlanCategory
  endTime: string
  /** Runs right now: starts at or before now and ends after it. */
  isCurrent: boolean
}

/**
 * The hero's scene for this moment of the day, from the plan block that is
 * running now. Measured once, when the dashboard is rendered; the scene
 * changes on the next load after a block starts or ends.
 */
export function heroSceneFor(blocks: readonly SceneBlock[]): HeroScene {
  const running = blocks.find(
    (block) => block.isCurrent && SCENE_BY_CATEGORY[block.category] !== undefined
  )
  if (!running) return TRAIL_SCENE
  return { kind: 'office', title: running.title.trim(), until: running.endTime.slice(0, 5) }
}
