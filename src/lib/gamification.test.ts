import { describe, expect, it } from 'vitest'
import { getLevel, getXpProgress } from '@/lib/gamification'

describe('getXpProgress', () => {
  it('fills level 1 from the first XP', () => {
    expect(getXpProgress(0)).toEqual({ current: 0, next: 150, pct: 0 })
    expect(getXpProgress(50).pct).toBe(33)
    expect(getXpProgress(149).pct).toBe(99)
  })

  it('starts each later level empty', () => {
    expect(getLevel(150)).toBe(2)
    expect(getXpProgress(150)).toEqual({ current: 150, next: 300, pct: 0 })
    expect(getXpProgress(225).pct).toBe(50)
  })

  it('never leaves 0 to 100', () => {
    for (let xp = 0; xp < 5000; xp += 7) {
      const { pct } = getXpProgress(xp)
      expect(pct).toBeGreaterThanOrEqual(0)
      expect(pct).toBeLessThanOrEqual(100)
    }
  })
})
