import { normalizeHabitName } from '@/lib/habits'
import type { SkillCategory } from '@/lib/skill-categories'

/**
 * What users say they want help with, and the small habits each answer leads
 * to. Asked in onboarding, changed in Settings, stored in
 * `user_personalization` (src/lib/personalization.ts). Anything in the app
 * that adapts to the user starts from these ids.
 *
 * The ids are stored, so never reuse one for something else. A removed area
 * is simply dropped when an old answer is read.
 */
export type FocusAreaId =
  | 'sleep'
  | 'focus'
  | 'stress'
  | 'phone'
  | 'movement'
  | 'routine'
  | 'starting'
  | 'people'

/** A habit ready to be created; `color` is a value of `HABIT_COLORS`. */
export interface HabitSuggestion {
  id: string
  name: string
  emoji: string
  color: string
  skillCategory: SkillCategory
}

export interface FocusArea {
  id: FocusAreaId
  label: string
  emoji: string
  /** Smallest first: the first ones are what gets suggested. */
  habits: readonly HabitSuggestion[]
}

export const MAX_FOCUS_AREAS = 3

export const FOCUS_AREAS: readonly FocusArea[] = [
  {
    id: 'sleep',
    label: 'Sleep better',
    emoji: '🌙',
    habits: [
      { id: 'phone-away-before-bed', name: 'Phone away 30 minutes before bed', emoji: '🌙', color: 'purple', skillCategory: 'physical_health' },
      { id: 'same-bedtime', name: 'Go to bed at the same time', emoji: '🛌', color: 'purple', skillCategory: 'physical_health' },
      { id: 'no-late-coffee', name: 'No coffee after 2 pm', emoji: '☕', color: 'purple', skillCategory: 'physical_health' },
    ],
  },
  {
    id: 'focus',
    label: 'Stay focused',
    emoji: '🎯',
    habits: [
      { id: 'most-important-task', name: 'Pick the one task that matters most', emoji: '🎯', color: 'blue', skillCategory: 'focus' },
      { id: 'focus-session', name: 'One 25-minute focus session', emoji: '⏱️', color: 'blue', skillCategory: 'focus' },
      { id: 'clear-desk', name: 'Clear my desk before I start', emoji: '🧹', color: 'blue', skillCategory: 'focus' },
    ],
  },
  {
    id: 'stress',
    label: 'Less stress',
    emoji: '🍃',
    habits: [
      { id: 'slow-breaths', name: 'Take 10 slow breaths', emoji: '🍃', color: 'green', skillCategory: 'mental_health' },
      { id: 'mind-on-paper', name: 'Write down what is on my mind', emoji: '📝', color: 'green', skillCategory: 'mental_health' },
      { id: 'time-outside', name: '15 minutes outside', emoji: '🌳', color: 'green', skillCategory: 'mental_health' },
    ],
  },
  {
    id: 'phone',
    label: 'Less phone',
    emoji: '📵',
    habits: [
      { id: 'meal-without-phone', name: 'Eat one meal without my phone', emoji: '🍽️', color: 'orange', skillCategory: 'focus' },
      { id: 'phone-free-morning', name: 'No phone for the first 30 minutes', emoji: '📵', color: 'orange', skillCategory: 'focus' },
      { id: 'phone-other-room', name: 'Phone in another room while I work', emoji: '🚪', color: 'orange', skillCategory: 'focus' },
    ],
  },
  {
    id: 'movement',
    label: 'Move more',
    emoji: '🚶',
    habits: [
      { id: 'short-walk', name: '10-minute walk', emoji: '🚶', color: 'green', skillCategory: 'physical_health' },
      { id: 'stretch', name: 'Stretch for 5 minutes', emoji: '🤸', color: 'green', skillCategory: 'physical_health' },
      { id: 'stairs', name: 'Take the stairs', emoji: '👟', color: 'green', skillCategory: 'physical_health' },
    ],
  },
  {
    id: 'routine',
    label: 'Keep a routine',
    emoji: '🔁',
    habits: [
      { id: 'make-bed', name: 'Make my bed', emoji: '🛏️', color: 'yellow', skillCategory: 'mental_health' },
      { id: 'plan-tomorrow', name: 'Plan tomorrow in the evening', emoji: '🗓️', color: 'yellow', skillCategory: 'focus' },
      { id: 'same-wake-up', name: 'Get up at the same time', emoji: '⏰', color: 'yellow', skillCategory: 'physical_health' },
    ],
  },
  {
    id: 'starting',
    label: 'Get started',
    emoji: '🚀',
    habits: [
      { id: 'five-minutes-hard', name: 'Work on the hardest task for 5 minutes', emoji: '🚀', color: 'pink', skillCategory: 'focus' },
      { id: 'small-win', name: 'Write down one small win', emoji: '⭐', color: 'pink', skillCategory: 'mental_health' },
      { id: 'one-before-noon', name: 'Finish one small task before noon', emoji: '☀️', color: 'pink', skillCategory: 'focus' },
    ],
  },
  {
    id: 'people',
    label: 'Time for people',
    emoji: '💬',
    habits: [
      { id: 'message-someone', name: 'Message someone I care about', emoji: '💬', color: 'pink', skillCategory: 'relationships' },
      { id: 'say-thanks', name: 'Say thank you to someone', emoji: '🙏', color: 'pink', skillCategory: 'relationships' },
      { id: 'full-attention', name: '10 minutes of full attention for someone', emoji: '👂', color: 'pink', skillCategory: 'relationships' },
    ],
  },
]

/** The start for someone who skipped the question. */
const GENERAL_START = ['short-walk', 'small-win', 'make-bed']

const AREAS_BY_ID = new Map(FOCUS_AREAS.map((area) => [area.id as string, area]))

export function focusAreaLabels(ids: readonly FocusAreaId[]): string[] {
  return ids.flatMap((id) => AREAS_BY_ID.get(id)?.label ?? [])
}

/** A stored answer as known areas: each once, in order, up to the limit. */
export function parseFocusAreas(value: unknown): FocusAreaId[] {
  if (!Array.isArray(value)) return []
  const known = value.filter((id): id is FocusAreaId => typeof id === 'string' && AREAS_BY_ID.has(id))
  return [...new Set(known)].slice(0, MAX_FOCUS_AREAS)
}

/** Adds or removes an area; one more than the limit changes nothing. */
export function toggleFocusArea(current: readonly FocusAreaId[], id: FocusAreaId): FocusAreaId[] {
  if (current.includes(id)) return current.filter((item) => item !== id)
  return current.length >= MAX_FOCUS_AREAS ? [...current] : [...current, id]
}

/**
 * Small habits for the chosen areas, taking turns between them so each area
 * is heard. `exclude` holds names of habits the user already has.
 */
export function suggestHabits(
  areas: readonly FocusAreaId[],
  { limit = 3, exclude = [] }: { limit?: number; exclude?: readonly string[] } = {}
): HabitSuggestion[] {
  const taken = new Set(exclude.map(normalizeHabitName))
  const pools = areas.length
    ? areas.map((id) => AREAS_BY_ID.get(id)?.habits ?? [])
    : [GENERAL_START.flatMap((id) => FOCUS_AREAS.flatMap((area) => area.habits.filter((habit) => habit.id === id)))]
  const free = pools.map((pool) => pool.filter((habit) => !taken.has(normalizeHabitName(habit.name))))

  const suggestions: HabitSuggestion[] = []
  const rounds = Math.max(0, ...free.map((pool) => pool.length))
  for (let round = 0; round < rounds; round += 1) {
    for (const pool of free) if (pool[round]) suggestions.push(pool[round])
  }
  return suggestions.slice(0, limit)
}
