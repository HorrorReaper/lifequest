import { describe, expect, it } from 'vitest'
import {
  FOCUS_AREAS,
  MAX_FOCUS_AREAS,
  parseFocusAreas,
  suggestHabits,
  toggleFocusArea,
} from '@/lib/focus-areas'

describe('FOCUS_AREAS', () => {
  it('has at least three habits per area and no name or id twice', () => {
    const habits = FOCUS_AREAS.flatMap((area) => area.habits)
    for (const area of FOCUS_AREAS) expect(area.habits.length).toBeGreaterThanOrEqual(3)
    expect(new Set(habits.map((habit) => habit.id)).size).toBe(habits.length)
    expect(new Set(habits.map((habit) => habit.name.toLowerCase())).size).toBe(habits.length)
  })
})

describe('parseFocusAreas', () => {
  it('keeps known areas once, in order, up to the limit', () => {
    expect(parseFocusAreas(['sleep', 'gone', 'sleep', 'focus'])).toEqual(['sleep', 'focus'])
    expect(parseFocusAreas(['sleep', 'focus', 'stress', 'phone'])).toHaveLength(MAX_FOCUS_AREAS)
  })

  it('reads anything else as no answer', () => {
    expect(parseFocusAreas(null)).toEqual([])
    expect(parseFocusAreas('sleep')).toEqual([])
    expect(parseFocusAreas([1, {}])).toEqual([])
  })
})

describe('toggleFocusArea', () => {
  it('adds and removes, and ignores one more than the limit', () => {
    expect(toggleFocusArea(['sleep'], 'focus')).toEqual(['sleep', 'focus'])
    expect(toggleFocusArea(['sleep', 'focus'], 'sleep')).toEqual(['focus'])
    expect(toggleFocusArea(['sleep', 'focus', 'stress'], 'phone')).toEqual(['sleep', 'focus', 'stress'])
  })
})

describe('suggestHabits', () => {
  const areaOf = (id: string) => FOCUS_AREAS.find((area) => area.habits.some((habit) => habit.id === id))?.id

  it('takes three from a single area', () => {
    expect(suggestHabits(['sleep']).map((habit) => areaOf(habit.id))).toEqual(['sleep', 'sleep', 'sleep'])
  })

  it('takes turns between the areas, so each one is heard', () => {
    expect(suggestHabits(['sleep', 'people']).map((habit) => areaOf(habit.id))).toEqual([
      'sleep',
      'people',
      'sleep',
    ])
  })

  it('leaves out habits the user already has, whatever the case or spacing', () => {
    const [first] = suggestHabits(['movement'])
    const rest = suggestHabits(['movement'], { exclude: [`  ${first.name.toUpperCase()} `] })
    expect(rest.map((habit) => habit.id)).not.toContain(first.id)
  })

  it('offers a general start without an answer', () => {
    expect(suggestHabits([])).toHaveLength(3)
  })
})
