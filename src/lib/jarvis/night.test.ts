import { describe, expect, it } from 'vitest'
import { NIGHT_END_MINUTES, NIGHT_START_MINUTES, isNight, nightClockOffset } from './night'

const at = (h: number, m = 0) => h * 60 + m

describe('isNight', () => {
  it('runs from 20:00 to 06:00 across midnight', () => {
    expect(NIGHT_START_MINUTES).toBe(at(20))
    expect(NIGHT_END_MINUTES).toBe(at(6))
    expect(isNight(at(19, 59))).toBe(false)
    expect(isNight(at(20))).toBe(true)
    expect(isNight(at(23, 30))).toBe(true)
    expect(isNight(at(0))).toBe(true)
    expect(isNight(at(5, 59))).toBe(true)
    expect(isNight(at(6))).toBe(false)
    expect(isNight(at(12))).toBe(false)
  })

  it('also handles a window within one day', () => {
    expect(isNight(at(13), at(12), at(14))).toBe(true)
    expect(isNight(at(14), at(12), at(14))).toBe(false)
  })
})

describe('nightClockOffset', () => {
  it('stays put within five minutes and moves after', () => {
    expect(nightClockOffset(at(21, 0))).toEqual(nightClockOffset(at(21, 4)))
    expect(nightClockOffset(at(21, 5))).not.toEqual(nightClockOffset(at(21, 0)))
  })
})
