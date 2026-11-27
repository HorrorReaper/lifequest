import { describe, expect, it } from 'vitest'
import { JARVIS_BACKGROUNDS, backgroundForDate } from './backgrounds'

const list = [
  { src: '/a.jpg', alt: 'A', credit: 'a' },
  { src: '/b.jpg', alt: 'B', credit: 'b' },
  { src: '/c.jpg', alt: 'C', credit: 'c' },
]

describe('backgroundForDate', () => {
  it('is stable for a date and changes with the next day', () => {
    const today = backgroundForDate('2026-11-27', list)
    expect(backgroundForDate('2026-11-27', list)).toBe(today)
    expect(backgroundForDate('2026-11-28', list)).not.toBe(today)
  })
  it('cycles through every image', () => {
    const seen = new Set(['2026-11-27', '2026-11-28', '2026-11-29'].map((d) => backgroundForDate(d, list)?.src))
    expect(seen.size).toBe(3)
  })
  it('returns null for an empty list', () => {
    expect(backgroundForDate('2026-11-27', [])).toBeNull()
  })
  it('ships eight backgrounds', () => {
    expect(JARVIS_BACKGROUNDS).toHaveLength(8)
  })
})
