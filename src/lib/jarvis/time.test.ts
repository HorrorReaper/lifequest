import { describe, expect, it } from 'vitest'
import {
  FOCUS_DEFAULT,
  clampFocusMinutes,
  focusPrefill,
  formatCountdown,
  greetingFor,
  msUntilNextMinute,
  remainingSeconds,
} from './time'

const session = { started_at: '2026-11-27T10:00:00.000Z', planned_minutes: 90 }
const at = (iso: string) => Date.parse(iso)

describe('clampFocusMinutes', () => {
  it('keeps values inside 1–240 and rounds', () => {
    expect(clampFocusMinutes(0)).toBe(1)
    expect(clampFocusMinutes(241)).toBe(240)
    expect(clampFocusMinutes(44.6)).toBe(45)
  })
  it('falls back to the default for non-numbers', () => {
    expect(clampFocusMinutes(Number.NaN)).toBe(FOCUS_DEFAULT)
  })
})

describe('remainingSeconds', () => {
  it('counts down from the planned end', () => {
    expect(remainingSeconds(session, at('2026-11-27T10:30:00.000Z'))).toBe(60 * 60)
  })
  it('applies the server clock offset', () => {
    // Client clock is 2 minutes behind the server.
    expect(remainingSeconds(session, at('2026-11-27T10:28:00.000Z'), 120_000)).toBe(60 * 60)
  })
  it('never goes below zero', () => {
    expect(remainingSeconds(session, at('2026-11-27T13:00:00.000Z'))).toBe(0)
  })
  it('rounds a partial second up so 0 only shows at the end', () => {
    expect(remainingSeconds(session, at('2026-11-27T11:29:59.500Z'))).toBe(1)
  })
})

describe('formatCountdown', () => {
  it('uses MM:SS below an hour and H:MM:SS from an hour', () => {
    expect(formatCountdown(65)).toBe('01:05')
    expect(formatCountdown(5400)).toBe('1:30:00')
    expect(formatCountdown(-3)).toBe('00:00')
  })
})

describe('msUntilNextMinute', () => {
  it('returns the time to the next full minute', () => {
    expect(msUntilNextMinute(at('2026-11-27T10:00:45.250Z'))).toBe(14_750)
    expect(msUntilNextMinute(at('2026-11-27T10:01:00.000Z'))).toBe(60_000)
  })
})

describe('greetingFor', () => {
  it('greets by local hour', () => {
    expect(greetingFor(6)).toBe('Guten Morgen')
    expect(greetingFor(13)).toBe('Guten Tag')
    expect(greetingFor(19)).toBe('Guten Abend')
    expect(greetingFor(2)).toBe('Gute Nacht')
  })
})

describe('focusPrefill', () => {
  const open = ['t1', 't2']

  it('takes a valid duration and an open task from the link', () => {
    expect(focusPrefill({ dauer: '70', aufgabe: 't1' }, open)).toEqual({ minutes: 70, taskIds: ['t1'] })
  })

  it('falls back to the default and ignores unknown or closed tasks', () => {
    expect(focusPrefill({}, open)).toEqual({ minutes: FOCUS_DEFAULT, taskIds: [] })
    expect(focusPrefill({ dauer: 'abc', aufgabe: 'gone' }, open)).toEqual({ minutes: FOCUS_DEFAULT, taskIds: [] })
  })

  it('clamps the duration and ignores repeated parameters', () => {
    expect(focusPrefill({ dauer: '999' }, open).minutes).toBe(240)
    expect(focusPrefill({ dauer: ['30', '40'], aufgabe: ['t1', 't2'] }, open)).toEqual({ minutes: FOCUS_DEFAULT, taskIds: [] })
  })
})
