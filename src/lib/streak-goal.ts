import { STREAK_MILESTONES, type StreakCelebration, type StreakMilestone } from '@/lib/streak'

// The streak goal: a stop the user picks on the trail, a few days ahead. It
// is a direction, not a contract: missing it costs nothing, and it is stored
// as a bare streak length (`user_personalization.streak_goal`), so whether it
// is still ahead follows from the streak and needs no bookkeeping of its own.

/** How many stops the trail has room for. */
export const STOPS_ON_TRAIL = 4

/** The next stops ahead of a streak, nearest first; empty past the last one. */
export function streakStops(streak: number): StreakMilestone[] {
  return STREAK_MILESTONES.filter((stop) => stop.days > streak).slice(0, STOPS_ON_TRAIL)
}

/** The stored goal, or null for anything that is not one of the stops. */
export function parseStreakGoal(value: unknown): number | null {
  return STREAK_MILESTONES.some((stop) => stop.days === value) ? (value as number) : null
}

/**
 * The goal while the user is on the way to it. One that has been reached, and
 * one whose streak has broken, is not shown any more.
 */
export function activeStreakGoal(goal: number | null, streak: number): number | null {
  return goal !== null && streak > 0 && goal > streak ? goal : null
}

/** What a stop is worth on the day it is reached. */
export function stopBonus(days: number): number {
  return STREAK_MILESTONES.find((stop) => stop.days === days)?.bonus ?? 0
}

export type StreakMoment = 'day_one' | 'goal_reached' | 'another_day'

/** Which celebration a streak that started or grew gets. */
export function streakMoment(celebration: StreakCelebration, goal: number | null): StreakMoment {
  if (celebration.to === 1) return 'day_one'
  return celebration.to === goal ? 'goal_reached' : 'another_day'
}
