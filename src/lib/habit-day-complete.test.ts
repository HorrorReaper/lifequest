import { describe, expect, it } from 'vitest'
import { completesHabitDay } from '@/lib/habit-day-complete'

describe('completesHabitDay', () => {
  it('is true for the check-in that ticks off the last open habit', () => {
    expect(completesHabitDay({ doneBefore: 4, doneAfter: 5, total: 5 })).toBe(true)
    expect(completesHabitDay({ doneBefore: 0, doneAfter: 1, total: 1 })).toBe(true)
  })

  it('is false while habits are still open', () => {
    expect(completesHabitDay({ doneBefore: 3, doneAfter: 4, total: 5 })).toBe(false)
  })

  it('is false when the day was already complete', () => {
    expect(completesHabitDay({ doneBefore: 5, doneAfter: 5, total: 5 })).toBe(false)
  })

  it('is false without any habits', () => {
    expect(completesHabitDay({ doneBefore: 0, doneAfter: 0, total: 0 })).toBe(false)
  })
})
