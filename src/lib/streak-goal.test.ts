import { describe, expect, it } from 'vitest'
import { activeStreakGoal, parseStreakGoal, stopBonus, streakMoment, streakStops } from './streak-goal'

const days = (streak: number) => streakStops(streak).map((stop) => stop.days)

describe('streakStops', () => {
  it('offers the next four stops ahead of the streak', () => {
    expect(days(1)).toEqual([2, 5, 7, 14])
    expect(days(2)).toEqual([5, 7, 14, 30])
    expect(days(6)).toEqual([7, 14, 30, 100])
  })

  it('runs out towards the last stop', () => {
    expect(days(14)).toEqual([30, 100])
    expect(days(100)).toEqual([])
  })
})

describe('parseStreakGoal', () => {
  it('keeps a stop and drops anything else', () => {
    expect(parseStreakGoal(5)).toBe(5)
    expect(parseStreakGoal(6)).toBeNull()
    expect(parseStreakGoal('5')).toBeNull()
    expect(parseStreakGoal(null)).toBeNull()
    expect(parseStreakGoal(undefined)).toBeNull()
  })
})

describe('activeStreakGoal', () => {
  it('is the goal while it lies ahead of a living streak', () => {
    expect(activeStreakGoal(5, 3)).toBe(5)
  })

  it('is gone once reached, once the streak broke, and without a goal', () => {
    expect(activeStreakGoal(5, 5)).toBeNull()
    expect(activeStreakGoal(5, 0)).toBeNull()
    expect(activeStreakGoal(null, 3)).toBeNull()
  })
})

describe('stopBonus', () => {
  it('is what the streak pays on that day', () => {
    expect(stopBonus(5)).toBe(25)
    expect(stopBonus(6)).toBe(0)
  })
})

describe('streakMoment', () => {
  const grew = (to: number) => ({ from: to - 1, to, usedFreeze: false, bonusXp: 0 })

  it('tells day one, the goal and every other day apart', () => {
    expect(streakMoment(grew(1), null)).toBe('day_one')
    expect(streakMoment(grew(1), 5)).toBe('day_one')
    expect(streakMoment(grew(5), 5)).toBe('goal_reached')
    expect(streakMoment(grew(5), 7)).toBe('another_day')
    expect(streakMoment(grew(5), null)).toBe('another_day')
  })
})
