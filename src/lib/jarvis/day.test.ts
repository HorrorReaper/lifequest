import { describe, expect, it } from 'vitest'
import { dayBoundsUtc, localMidnightUtc, msUntilNextLocalMidnight } from './day'

describe('localMidnightUtc', () => {
  it('handles winter time in Berlin', () => {
    expect(new Date(localMidnightUtc('2026-11-27', 'Europe/Berlin')).toISOString()).toBe(
      '2026-11-26T23:00:00.000Z',
    )
  })
  it('handles summer time in Berlin', () => {
    expect(new Date(localMidnightUtc('2026-07-01', 'Europe/Berlin')).toISOString()).toBe(
      '2026-06-30T22:00:00.000Z',
    )
  })
  it('is midnight itself in UTC', () => {
    expect(new Date(localMidnightUtc('2026-11-27', 'UTC')).toISOString()).toBe(
      '2026-11-27T00:00:00.000Z',
    )
  })
})

describe('dayBoundsUtc', () => {
  it('spans one local day, including the DST switch day', () => {
    expect(dayBoundsUtc('2026-10-25', 'Europe/Berlin')).toEqual({
      start: '2026-10-24T22:00:00.000Z',
      end: '2026-10-25T23:00:00.000Z',
    })
  })
})

describe('msUntilNextLocalMidnight', () => {
  it('counts to the next local midnight', () => {
    const now = Date.parse('2026-11-27T22:30:00.000Z') // 23:30 in Berlin
    expect(msUntilNextLocalMidnight(now, 'Europe/Berlin')).toBe(30 * 60_000)
  })
})
