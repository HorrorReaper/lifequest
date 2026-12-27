import { describe, expect, it } from 'vitest'
import {
  FOCUS_AREAS,
  focusAreaOf,
  parseFocusAnswers,
  suggestHabits,
  toggleFocusArea,
  toggleFocusOption,
  type FocusAnswer,
  type FocusAreaId,
} from '@/lib/focus-areas'

const answer = (area: FocusAreaId, ...options: string[]): FocusAnswer => ({ area, options })
const names = (answers: FocusAnswer[], exclude: string[] = []) =>
  suggestHabits(answers, { exclude }).map((habit) => habit.name)

describe('FOCUS_AREAS', () => {
  it('asks a question per area with two habits per answer, and no habit twice', () => {
    for (const area of FOCUS_AREAS) {
      expect(area.question).toMatch(/\?$/)
      expect(new Set(area.options.map((option) => option.id)).size).toBe(area.options.length)
      for (const option of area.options) expect(option.habits).toHaveLength(2)
    }
    const habits = FOCUS_AREAS.flatMap((area) => area.options.flatMap((option) => option.habits))
    expect(new Set(habits.map((habit) => habit.id)).size).toBe(habits.length)
    expect(new Set(habits.map((habit) => habit.name.toLowerCase())).size).toBe(habits.length)
  })
})

describe('parseFocusAnswers', () => {
  it('keeps known areas once, in order, with their known answers', () => {
    expect(
      parseFocusAnswers(['stress', 'gone', 'stress', 'focus'], { stress: ['night', 'old'], focus: 'phone', routine: ['day'] })
    ).toEqual([answer('stress', 'night'), answer('focus')])
    const all = FOCUS_AREAS.map((area) => area.id)
    expect(parseFocusAnswers(all, {}).map((item) => item.area)).toEqual(all)
  })

  it('reads anything else as no answer', () => {
    expect(parseFocusAnswers(null, null)).toEqual([])
    expect(parseFocusAnswers('stress', {})).toEqual([])
    expect(parseFocusAnswers([1, {}], {})).toEqual([])
    expect(parseFocusAnswers(['stress'], undefined)).toEqual([answer('stress')])
  })
})

describe('toggleFocusArea and toggleFocusOption', () => {
  it('adds and removes areas, as many as there are', () => {
    expect(toggleFocusArea([answer('stress', 'night')], 'focus')).toEqual([answer('stress', 'night'), answer('focus')])
    expect(toggleFocusArea([answer('stress', 'night'), answer('focus')], 'stress')).toEqual([answer('focus')])
    const all = FOCUS_AREAS.reduce<FocusAnswer[]>((answers, area) => toggleFocusArea(answers, area.id), [])
    expect(all).toHaveLength(FOCUS_AREAS.length)
  })

  it('takes several answers for one area and leaves the others alone', () => {
    let answers = [answer('stress'), answer('focus', 'phone')]
    answers = toggleFocusOption(answers, 'stress', 'night')
    answers = toggleFocusOption(answers, 'stress', 'work')
    expect(answers).toEqual([answer('stress', 'night', 'work'), answer('focus', 'phone')])
    expect(toggleFocusOption(answers, 'stress', 'night')[0]).toEqual(answer('stress', 'work'))
  })
})

describe('suggestHabits', () => {
  const habitsOf = (area: FocusAreaId, option: string) =>
    focusAreaOf(area).options.find((item) => item.id === option)?.habits.map((habit) => habit.name) ?? []

  it('suggests only what fits the answer', () => {
    expect(names([answer('stress', 'night')])).toEqual(habitsOf('stress', 'night'))
  })

  it('takes turns between the answers, and between the areas', () => {
    const [night] = habitsOf('stress', 'night')
    const [work, work2] = habitsOf('stress', 'work')
    const [phone] = habitsOf('focus', 'phone')
    expect(names([answer('stress', 'work', 'night')])).toEqual([work, night, work2])
    expect(names([answer('stress', 'work', 'night'), answer('focus', 'phone')])).toEqual([work, phone, night])
  })

  it('takes three from the whole area without an answer', () => {
    const area = focusAreaOf('people').options.flatMap((option) => option.habits.map((habit) => habit.name))
    const suggested = names([answer('people')])
    expect(suggested).toHaveLength(3)
    for (const name of suggested) expect(area).toContain(name)
  })

  it('leaves out habits the user already has, and widens to the area once none is left', () => {
    const [first, second] = habitsOf('movement', 'time')
    expect(names([answer('movement', 'time')], [`  ${first.toUpperCase()} `])).toEqual([second])
    const wider = names([answer('movement', 'time')], [first, second])
    expect(wider).toHaveLength(3)
    expect(wider).not.toContain(first)
  })

  it('has a habit for every area, however many are chosen', () => {
    const suggested = suggestHabits(FOCUS_AREAS.map((area) => answer(area.id)))
    expect(suggested.map((habit) => habit.id)).toEqual(
      FOCUS_AREAS.map((area) => area.options[0].habits[0].id)
    )
  })

  it('offers a general start without any area', () => {
    expect(names([])).toEqual(['10-minute walk', 'Write down one small win', 'Make my bed'])
  })
})
