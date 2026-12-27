import { describe, expect, it } from 'vitest'
import {
  ageGreeting,
  birthYearFromAge,
  clockFromMinutes,
  isValidAge,
  PLAN_START_HREF,
  questionSteps,
  sceneStageFor,
  startOptions,
  type OnboardingTemplate,
} from '@/lib/onboarding'

const template = (over: Partial<OnboardingTemplate>): OnboardingTemplate => ({
  id: 't',
  name: 'Free Write',
  description: 'No prompts.',
  entry_type: 'free_write',
  xp_reward: 10,
  ...over,
})

describe('isValidAge', () => {
  it('takes whole numbers from 13 to 120', () => {
    expect(isValidAge('13')).toBe(true)
    expect(isValidAge('120')).toBe(true)
    expect(isValidAge('12')).toBe(false)
    expect(isValidAge('121')).toBe(false)
    expect(isValidAge('2a')).toBe(false)
    expect(isValidAge('')).toBe(false)
  })
})

describe('birthYearFromAge', () => {
  it('subtracts the age from this year', () => {
    expect(birthYearFromAge(30, new Date('2026-11-18T12:00:00Z'))).toBe(1996)
  })
})

describe('ageGreeting', () => {
  it('calls anyone under 40 in their prime and tells everyone older it is never too late', () => {
    expect(ageGreeting(13)).toBe("You're in your prime!")
    expect(ageGreeting(39)).toBe("You're in your prime!")
    expect(ageGreeting(40)).toBe('Never too late to start!')
    expect(ageGreeting(87)).toBe('Never too late to start!')
  })
})

describe('questionSteps', () => {
  it('counts the questions, with or without the reminders step', () => {
    expect(questionSteps(true)).toEqual(['name', 'look', 'age', 'focus', 'habits', 'reminders', 'start'])
    expect(questionSteps(false)).toEqual(['name', 'look', 'age', 'focus', 'habits', 'start'])
  })
})

describe('sceneStageFor', () => {
  it('grows the scene as the answers come in', () => {
    expect(sceneStageFor('welcome')).toBe(0)
    expect(sceneStageFor('name')).toBe(0)
    expect(sceneStageFor('look')).toBe(0)
    expect(sceneStageFor('age')).toBe(1)
    expect(sceneStageFor('focus')).toBe(1)
    expect(sceneStageFor('detail')).toBe(1)
    expect(sceneStageFor('habits')).toBe(1)
    expect(sceneStageFor('reminders')).toBe(2)
    expect(sceneStageFor('done')).toBe(2)
  })
})

describe('startOptions', () => {
  it('offers the daily plan and three journals, whatever else there is', () => {
    const options = startOptions([
      template({ id: 'free', name: 'Free Write' }),
      template({ id: 'quick', name: 'Quick Insight' }),
      template({ id: 'daily', name: 'Daily Reflection' }),
      template({ id: 'weekly', name: 'Weekly Review' }),
      template({ id: 'evening', name: 'Evening Review' }),
      template({ id: 'morning', name: 'Morning Reflection', xp_reward: 25 }),
    ])

    expect(options.map((option) => option.id)).toEqual(['plan', 'morning', 'evening', 'free'])
    expect(options[0]).toMatchObject({ kind: 'plan', href: PLAN_START_HREF })
    expect(options[1]).toMatchObject({
      kind: 'template',
      xpReward: 25,
      href: '/journal/new/morning?firstEntry=1',
    })
  })

  it('leaves out a journal that is not there', () => {
    expect(startOptions([]).map((option) => option.id)).toEqual(['plan'])
    expect(
      startOptions([template({ id: 'free', name: 'Free Write' })]).map((option) => option.id)
    ).toEqual(['plan', 'free'])
  })
})

describe('clockFromMinutes', () => {
  it('writes minutes after midnight as a 24-hour time', () => {
    expect(clockFromMinutes(480)).toBe('08:00')
    expect(clockFromMinutes(1200)).toBe('20:00')
    expect(clockFromMinutes(65)).toBe('01:05')
  })
})
