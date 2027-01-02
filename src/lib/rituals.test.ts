import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RITUAL_SETTINGS,
  RITUAL_IDS,
  normalizeRitualSettings,
  fillName,
  isDailyPlanWindow,
  isRitualWindow,
  ritualDismissKey,
  scheduledReminders,
} from '@/lib/rituals'
import { WEEKLY_PLAN_TEMPLATE_ID, WEEKLY_REVIEW_TEMPLATE_ID } from '@/lib/weekly-rituals'

describe('DEFAULT_RITUAL_SETTINGS', () => {
  it('matches the behaviour the dashboard hard-coded before the table existed', () => {
    expect(DEFAULT_RITUAL_SETTINGS.daily_plan).toMatchObject({ enabled: true, weekday: null, fromMinutes: 0, templateId: null, reminderMinutes: 8 * 60 })
    expect(DEFAULT_RITUAL_SETTINGS.evening_review).toMatchObject({ enabled: true, weekday: null, fromMinutes: 20 * 60, templateId: null })
    expect(DEFAULT_RITUAL_SETTINGS.weekly_review).toMatchObject({ enabled: true, weekday: 6, fromMinutes: 18 * 60, templateId: WEEKLY_REVIEW_TEMPLATE_ID })
    expect(DEFAULT_RITUAL_SETTINGS.weekly_plan).toMatchObject({ enabled: true, weekday: 0, fromMinutes: 0, templateId: WEEKLY_PLAN_TEMPLATE_ID })
  })

  it('lists the rituals in dashboard order', () => {
    expect(RITUAL_IDS).toEqual(['daily_plan', 'evening_review', 'weekly_review', 'weekly_plan'])
  })
})

describe('normalizeRitualSettings', () => {
  const row = {
    ritual: 'evening_review',
    enabled: false,
    weekday: null,
    from_minutes: 1290,
    template_id: 'tmpl-1',
    title: 'Evening, {name}',
    description: 'Wrap up.',
    cta_label: 'Go',
    updated_at: '2026-09-19T10:00:00Z',
    updated_by: null,
  }

  it('returns the defaults for every ritual when nothing was stored', () => {
    expect(normalizeRitualSettings(null)).toEqual(DEFAULT_RITUAL_SETTINGS)
    expect(normalizeRitualSettings([])).toEqual(DEFAULT_RITUAL_SETTINGS)
    expect(normalizeRitualSettings('nonsense')).toEqual(DEFAULT_RITUAL_SETTINGS)
  })

  it('maps a stored row onto the camelCase setting', () => {
    const settings = normalizeRitualSettings([row])

    expect(settings.evening_review).toEqual({
      ritual: 'evening_review',
      enabled: false,
      weekday: null,
      fromMinutes: 1290,
      templateId: 'tmpl-1',
      reminderMinutes: null,
      title: 'Evening, {name}',
      description: 'Wrap up.',
      ctaLabel: 'Go',
    })
    expect(settings.daily_plan).toEqual(DEFAULT_RITUAL_SETTINGS.daily_plan)
  })

  it('falls back per field, not per row, when a value is out of range', () => {
    const settings = normalizeRitualSettings([
      { ...row, from_minutes: 1440, weekday: 7, title: '   ', cta_label: 'Go' },
    ])

    expect(settings.evening_review.fromMinutes).toBe(DEFAULT_RITUAL_SETTINGS.evening_review.fromMinutes)
    expect(settings.evening_review.weekday).toBe(DEFAULT_RITUAL_SETTINGS.evening_review.weekday)
    expect(settings.evening_review.title).toBe(DEFAULT_RITUAL_SETTINGS.evening_review.title)
    expect(settings.evening_review.ctaLabel).toBe('Go')
    expect(settings.evening_review.enabled).toBe(false)
  })

  it('accepts weekday 0 and a null template as real values, not as missing', () => {
    const settings = normalizeRitualSettings([
      { ...row, ritual: 'weekly_plan', weekday: 0, template_id: null },
    ])

    expect(settings.weekly_plan.weekday).toBe(0)
    expect(settings.weekly_plan.templateId).toBeNull()
  })

  it('reads the daily plan reminder time, keeping null as "no reminder"', () => {
    const daily = { ...row, ritual: 'daily_plan', template_id: null }
    expect(normalizeRitualSettings([{ ...daily, reminder_minutes: 7 * 60 + 30 }]).daily_plan.reminderMinutes).toBe(450)
    expect(normalizeRitualSettings([{ ...daily, reminder_minutes: null }]).daily_plan.reminderMinutes).toBeNull()
    expect(normalizeRitualSettings([{ ...daily, reminder_minutes: 2000 }]).daily_plan.reminderMinutes).toBe(8 * 60)
    expect(normalizeRitualSettings([daily]).daily_plan.reminderMinutes).toBe(8 * 60)
  })

  it('ignores rows for rituals it does not know', () => {
    const settings = normalizeRitualSettings([{ ...row, ritual: 'lunch_break' }])

    expect(settings).toEqual(DEFAULT_RITUAL_SETTINGS)
  })
})

describe('isRitualWindow', () => {
  const SUNDAY = '2026-09-20'
  const MONDAY = '2026-09-21'
  const weekly = { ...DEFAULT_RITUAL_SETTINGS.weekly_review } // Sunday from 18:00
  const daily = { ...DEFAULT_RITUAL_SETTINGS.evening_review } // every day from 20:00

  it('is closed while the ritual is disabled, whatever the time', () => {
    expect(isRitualWindow({ ...daily, enabled: false }, SUNDAY, 22 * 60)).toBe(false)
  })

  it('opens a daily ritual on any weekday once its time is reached', () => {
    expect(isRitualWindow(daily, MONDAY, 20 * 60)).toBe(true)
    expect(isRitualWindow(daily, SUNDAY, 20 * 60)).toBe(true)
    expect(isRitualWindow(daily, MONDAY, 19 * 60 + 59)).toBe(false)
  })

  it('opens a weekly ritual only on its weekday', () => {
    expect(isRitualWindow(weekly, SUNDAY, 18 * 60)).toBe(true)
    expect(isRitualWindow(weekly, SUNDAY, 17 * 60 + 59)).toBe(false)
    expect(isRitualWindow(weekly, MONDAY, 18 * 60)).toBe(false)
  })

  it('treats weekday 0 as Monday, not as "no weekday"', () => {
    expect(isRitualWindow({ ...weekly, weekday: 0, fromMinutes: 0 }, MONDAY, 0)).toBe(true)
    expect(isRitualWindow({ ...weekly, weekday: 0, fromMinutes: 0 }, SUNDAY, 0)).toBe(false)
  })
})

describe('isDailyPlanWindow', () => {
  const MONDAY = '2026-09-21'
  const settings = DEFAULT_RITUAL_SETTINGS // plan from 00:00, evening review from 20:00

  it('offers the morning briefing until the evening review starts', () => {
    expect(isDailyPlanWindow(settings, MONDAY, 7 * 60)).toBe(true)
    expect(isDailyPlanWindow(settings, MONDAY, 19 * 60 + 59)).toBe(true)
  })

  it('leaves the evening to the evening review alone', () => {
    expect(isDailyPlanWindow(settings, MONDAY, 20 * 60)).toBe(false)
    expect(isDailyPlanWindow(settings, MONDAY, 23 * 60)).toBe(false)
  })

  it('keeps the briefing all day when the evening review is switched off', () => {
    const noEvening = { ...settings, evening_review: { ...settings.evening_review, enabled: false } }
    expect(isDailyPlanWindow(noEvening, MONDAY, 23 * 60)).toBe(true)
  })

  it('follows an evening start an admin moved', () => {
    const earlyEvening = { ...settings, evening_review: { ...settings.evening_review, fromMinutes: 17 * 60 } }
    expect(isDailyPlanWindow(earlyEvening, MONDAY, 17 * 60 + 30)).toBe(false)
  })
})

describe('fillName', () => {
  it('replaces every {name} with the username', () => {
    expect(fillName('Hi {name}, {name}!', 'Alex')).toBe('Hi Alex, Alex!')
  })

  it('falls back to the same default name as the dashboard hero', () => {
    expect(fillName('Hi {name}', null)).toBe('Hi Adventurer')
  })

  it('leaves text without a placeholder alone', () => {
    expect(fillName('Plan the week', 'Alex')).toBe('Plan the week')
  })

  it('treats the username literally, not as a replacement pattern', () => {
    expect(fillName('Hi {name}', '$&')).toBe('Hi $&')
  })
})

describe('ritualDismissKey', () => {
  it('names the key by ritual and period', () => {
    expect(ritualDismissKey('evening_review', '2026-09-20')).toBe('lifequest-ritual-evening_review-dismissed-2026-09-20')
    expect(ritualDismissKey('weekly_plan', '2026-09-14')).toBe('lifequest-ritual-weekly_plan-dismissed-2026-09-14')
  })
})

describe('scheduledReminders', () => {
  const settings = {
    ...DEFAULT_RITUAL_SETTINGS,
    evening_review: { ...DEFAULT_RITUAL_SETTINGS.evening_review, templateId: 'tpl-evening' },
  }

  it('lists both reminders with the time they go out', () => {
    expect(scheduledReminders(settings)).toEqual([
      { kind: 'daily_plan', time: '08:00' },
      { kind: 'evening_review', time: '20:00' },
    ])
  })

  it('leaves out a reminder the server would not send every day', () => {
    const { daily_plan, evening_review } = settings
    const evening = [{ kind: 'evening_review', time: '20:00' }]
    const morning = [{ kind: 'daily_plan', time: '08:00' }]

    expect(scheduledReminders({ daily_plan: { ...daily_plan, enabled: false }, evening_review })).toEqual(evening)
    expect(scheduledReminders({ daily_plan: { ...daily_plan, reminderMinutes: null }, evening_review })).toEqual(evening)
    expect(scheduledReminders({ daily_plan, evening_review: { ...evening_review, enabled: false } })).toEqual(morning)
    expect(scheduledReminders({ daily_plan, evening_review: { ...evening_review, templateId: null } })).toEqual(morning)
    expect(scheduledReminders({ daily_plan, evening_review: { ...evening_review, weekday: 4 } })).toEqual(morning)
  })
})
