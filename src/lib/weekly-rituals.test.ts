import { describe, expect, it } from 'vitest'
import {
  WEEKLY_PLAN_TEMPLATE_ID,
  WEEKLY_REVIEW_TEMPLATE_ID,
  plannedWeekStart,
  weeklyEntryExists,
  weeklyPlanExists,
} from '@/lib/weekly-rituals'

const SUNDAY = '2026-09-20'
const MONDAY = '2026-09-21'
const TUESDAY = '2026-09-22'

describe('plannedWeekStart', () => {
  it('is the Monday of the same week from Monday to Saturday, and the next Monday on Sunday', () => {
    expect(plannedWeekStart(MONDAY)).toBe(MONDAY)
    expect(plannedWeekStart('2026-09-26')).toBe(MONDAY)
    expect(plannedWeekStart(SUNDAY)).toBe(MONDAY)
  })
})

describe('weeklyPlanExists', () => {
  const plan = (entry_date: string) => [{ template_id: WEEKLY_PLAN_TEMPLATE_ID, entry_date }]

  it('counts a plan written on Sunday for the week that starts the next day', () => {
    expect(weeklyPlanExists(plan(SUNDAY), WEEKLY_PLAN_TEMPLATE_ID, SUNDAY)).toBe(true)
    expect(weeklyPlanExists(plan(SUNDAY), WEEKLY_PLAN_TEMPLATE_ID, MONDAY)).toBe(true)
    expect(weeklyPlanExists(plan(SUNDAY), WEEKLY_PLAN_TEMPLATE_ID, '2026-09-26')).toBe(true)
  })

  it('does not count the ending week\'s plan on Sunday, nor a plan of another week', () => {
    expect(weeklyPlanExists(plan(MONDAY), WEEKLY_PLAN_TEMPLATE_ID, '2026-09-27')).toBe(false)
    expect(weeklyPlanExists(plan(SUNDAY), WEEKLY_PLAN_TEMPLATE_ID, '2026-09-19')).toBe(false)
  })

  it('ignores other templates and a ritual without a template', () => {
    expect(weeklyPlanExists(plan(MONDAY), WEEKLY_REVIEW_TEMPLATE_ID, TUESDAY)).toBe(false)
    expect(weeklyPlanExists(plan(MONDAY), null, TUESDAY)).toBe(false)
  })
})

describe('weeklyEntryExists', () => {
  const entries = [
    { template_id: WEEKLY_REVIEW_TEMPLATE_ID, entry_date: '2026-09-13' }, // last week's Sunday
    { template_id: WEEKLY_PLAN_TEMPLATE_ID, entry_date: MONDAY },
  ]

  it('finds an entry for the template dated inside the week of today', () => {
    expect(weeklyEntryExists(entries, WEEKLY_PLAN_TEMPLATE_ID, TUESDAY)).toBe(true)
  })

  it('ignores an entry from a previous week', () => {
    expect(weeklyEntryExists(entries, WEEKLY_REVIEW_TEMPLATE_ID, SUNDAY)).toBe(false)
  })

  it('ignores entries of other templates', () => {
    expect(weeklyEntryExists(entries, 'some-other-template', TUESDAY)).toBe(false)
  })

  it('is never done for a ritual without a target template', () => {
    expect(weeklyEntryExists(entries, null, TUESDAY)).toBe(false)
  })
})
