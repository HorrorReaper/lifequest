'use client'

import { ChevronRight } from 'lucide-react'
import { useUserStore } from '@/lib/stores/user-store'
import { activeStreakGoal, stopBonus } from '@/lib/streak-goal'
import { TrailFlag } from './TrailFlag'

interface StreakGoalRowProps {
  /** The server's values, used until the store is synced. */
  streak: number
  goal: number | null
}

/**
 * The dashboard's reminder of the streak goal: "Day 3 of 5" and how far the
 * way to the flag is. Opens the trail. Shown only while a goal is ahead, so a
 * broken streak or a skipped goal leaves no trace here.
 */
export function StreakGoalRow(initial: StreakGoalRowProps) {
  const synced = useUserStore((s) => s.shellSynced)
  const liveStreak = useUserStore((s) => s.currentStreak)
  const liveGoal = useUserStore((s) => s.streakGoal)
  const openTrail = useUserStore((s) => s.setStreakTrailOpen)

  const streak = synced ? liveStreak : initial.streak
  const goal = activeStreakGoal(synced ? liveGoal : initial.goal, streak)
  if (goal === null) return null

  return (
    <button
      type="button"
      onClick={() => openTrail(true)}
      className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-2xl border bg-card px-4 py-2.5 text-left shadow-sm transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="shrink-0 font-semibold tabular-nums">
        Day {streak} of {goal}
      </span>
      <span aria-hidden="true" className="relative h-1.5 min-w-0 flex-1 rounded-full bg-primary/15">
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-primary"
          style={{ width: `${(streak / goal) * 100}%` }}
        />
        <TrailFlag flutter={false} className="absolute right-[-0.4rem] bottom-0 h-6 w-auto" />
      </span>
      <span className="shrink-0 pl-2 text-sm text-muted-foreground tabular-nums">+{stopBonus(goal)} XP</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  )
}
