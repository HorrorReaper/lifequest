import type { DayPlanCategory } from '@/lib/types'

/** A scene the running plan block puts the hiker in. */
export type BlockSceneKind = 'office' | 'exercise' | 'break'

/**
 * Where the dashboard hero's hiker is: out walking the trail (the default),
 * or what the running block of today's plan has it doing: at a desk in the
 * office (Deep Work), jogging the trail (Exercise) or on a bench with a
 * coffee (Break).
 */
export type HeroScene =
  | { kind: 'trail' }
  | {
      kind: BlockSceneKind
      /** The running block's title, for the speech bubble. */
      title: string
      /** When the block ends, "HH:mm". */
      until: string
    }

export const TRAIL_SCENE: HeroScene = { kind: 'trail' }

/**
 * Which plan categories have a scene of their own. Everything not listed
 * keeps the hiker walking the trail; a new environment is a new entry here
 * plus its drawing.
 */
const SCENE_BY_CATEGORY: Partial<Record<DayPlanCategory, BlockSceneKind>> = {
  deep_work: 'office',
  exercise: 'exercise',
  break: 'break',
}

/** What the speech bubble calls each scene's block. */
const SCENE_LABEL: Record<BlockSceneKind, string> = {
  office: 'Deep work',
  exercise: 'Exercise',
  break: 'Break',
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
  for (const block of blocks) {
    const kind = block.isCurrent ? SCENE_BY_CATEGORY[block.category] : undefined
    if (kind) return { kind, title: block.title.trim(), until: block.endTime.slice(0, 5) }
  }
  return TRAIL_SCENE
}

/**
 * The line the hiker adds under its greeting about the running block, time
 * first so a long title is what gets cut short: "Break until 15:30: Coffee".
 * None on the plain trail.
 */
export function sceneLine(scene: HeroScene): string | null {
  if (scene.kind === 'trail') return null
  const head = `${SCENE_LABEL[scene.kind]} until ${scene.until}`
  return scene.title ? `${head}: ${scene.title}` : head
}
