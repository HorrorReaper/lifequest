import { addDays, dateInTimezone, daysBetween } from '@/lib/dates'

// The journaling streak transition, isolated from the submission pipeline that
// applies it. The pipeline is a long sequence of Supabase writes and cannot be
// exercised in a unit test; this decision can be, and it is the part that is
// easy to get wrong — it used to compare a wall-clock "yesterday" against a
// UTC-formatted date, which drifted apart at daylight-saving transitions and
// reset streaks that were still alive.

export interface StreakInput {
  /** The user's current calendar day, as a date key. */
  today: string
  /** Date key of the last completed entry, or null if there is none. */
  lastJournalDate: string | null
  currentStreak: number
  streakFreezes: number
}

export interface BrokenStreak {
  length: number
  startedOn: string
  endedOn: string
}

export interface StreakTransition {
  reason: 'same_day' | 'continued' | 'first_entry' | 'frozen' | 'reset'
  /** The streak value to persist. */
  streak: number
  /** True when a freeze was spent and the remaining count must be decremented. */
  usedFreeze: boolean
  /** Set when a streak ended and should be archived; null when nothing broke. */
  brokenStreak: BrokenStreak | null
}

export interface StreakMilestone {
  days: number
  /** XP paid once on the day the streak reaches `days`. */
  bonus: number
}

/** Also the stops a user can pick as a streak goal (src/lib/streak-goal.ts). */
export const STREAK_MILESTONES: readonly StreakMilestone[] = [
  { days: 2, bonus: 10 },
  { days: 5, bonus: 25 },
  { days: 7, bonus: 50 },
  { days: 14, bonus: 100 },
  { days: 30, bonus: 200 },
  { days: 100, bonus: 500 },
]

export function resolveStreak({
  today,
  lastJournalDate,
  currentStreak,
  streakFreezes,
}: StreakInput): StreakTransition {
  const unchanged = { usedFreeze: false, brokenStreak: null } as const

  if (lastJournalDate === today) {
    return { reason: 'same_day', streak: currentStreak, ...unchanged }
  }

  if (!lastJournalDate) {
    return { reason: 'first_entry', streak: 1, ...unchanged }
  }

  if (lastJournalDate === addDays(today, -1)) {
    return { reason: 'continued', streak: currentStreak + 1, ...unchanged }
  }

  // Exactly one missed day is what a freeze covers. A larger gap — or a last
  // entry dated ahead of today, which a timezone change can produce — falls
  // through to a reset.
  if (daysBetween(lastJournalDate, today) === 2 && streakFreezes > 0) {
    return {
      reason: 'frozen',
      streak: currentStreak + 1,
      usedFreeze: true,
      brokenStreak: null,
    }
  }

  return {
    reason: 'reset',
    streak: 1,
    usedFreeze: false,
    brokenStreak:
      currentStreak > 0
        ? {
            length: currentStreak,
            startedOn: addDays(lastJournalDate, -(currentStreak - 1)),
            endedOn: lastJournalDate,
          }
        : null,
  }
}

/**
 * The streak as it stands today, for display.
 *
 * `profiles.current_streak` only changes when an entry is saved, so after a
 * missed day it still holds the old length until the next entry resets it.
 * This reads the stored value through the same rules `resolveStreak` applies:
 * a streak the next entry would continue (today, yesterday, or one missed day
 * a freeze still covers) is shown as stored; one it would reset is shown as 0.
 * The stored value itself is left alone.
 */
export function displayedStreak(input: StreakInput): number {
  if (!input.lastJournalDate || input.currentStreak <= 0) return 0
  return resolveStreak(input).reason === 'reset' ? 0 : input.currentStreak
}

/** The profile columns {@link streakFromProfile} reads. */
export interface ProfileStreakRow {
  current_streak: number | null
  last_journal_date: string | null
  streak_freezes: number | null
  timezone: string | null
}

/** {@link displayedStreak} for a profile row, with "today" in the profile's timezone. */
export function streakFromProfile(profile: ProfileStreakRow, now: Date): number {
  return displayedStreak({
    today: dateInTimezone(now, profile.timezone ?? 'UTC'),
    lastJournalDate: profile.last_journal_date,
    currentStreak: profile.current_streak ?? 0,
    streakFreezes: profile.streak_freezes ?? 0,
  })
}

/**
 * The one-off XP bonus a transition earns by reaching a milestone, or 0.
 *
 * Takes the transition rather than the bare streak value: a further entry on
 * the same day keeps the streak at the milestone, and paying on the value
 * alone granted the bonus again for every such entry.
 */
export function streakMilestoneBonus(transition: StreakTransition): number {
  if (transition.reason === 'same_day') return 0
  return STREAK_MILESTONES.find((milestone) => milestone.days === transition.streak)?.bonus ?? 0
}

/** The first milestone above `streak`, or null once the last one is passed. */
export function nextStreakMilestone(streak: number): StreakMilestone | null {
  return STREAK_MILESTONES.find((milestone) => milestone.days > streak) ?? null
}

/**
 * A streak that just started or grew, waiting to be celebrated
 * (StreakTrailOverlay on the first day and at the user's goal, StreakOverlay
 * on every other day).
 */
export interface StreakCelebration {
  from: number
  to: number
  usedFreeze: boolean
  /** Milestone XP the extension earned; 0 on a non-milestone day. */
  bonusXp: number
}

/**
 * What a transition gives the streak celebration, or null for a further entry
 * on a day that already counted. A first entry and a reset both start at 0:
 * day one is celebrated the same way whether or not there was a streak before,
 * and never mentions the one that broke.
 */
export function streakCelebration(
  transition: StreakTransition,
  previousStreak: number
): StreakCelebration | null {
  if (transition.reason === 'same_day') return null
  const started = transition.reason === 'first_entry' || transition.reason === 'reset'
  return {
    from: started ? 0 : previousStreak,
    to: transition.streak,
    usedFreeze: transition.usedFreeze,
    bonusXp: streakMilestoneBonus(transition),
  }
}
