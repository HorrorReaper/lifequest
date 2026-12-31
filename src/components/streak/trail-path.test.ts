import { describe, expect, it } from 'vitest'
import { footstepsTo, slotsFor, TRAIL_SLOTS } from './trail-path'

describe('slotsFor', () => {
  it('keeps the furthest stop on the summit when there are fewer stops', () => {
    const summit = TRAIL_SLOTS.at(-1)
    expect(slotsFor(4)).toEqual(TRAIL_SLOTS)
    expect(slotsFor(2)).toHaveLength(2)
    expect(slotsFor(2).at(-1)).toBe(summit)
    expect(slotsFor(0)).toEqual([])
  })
})

describe('footstepsTo', () => {
  it('ends at every stop, and a further stop takes more steps', () => {
    const walks = TRAIL_SLOTS.map((slot) => footstepsTo(slot.marker))

    walks.forEach((steps, index) => {
      const end = steps.at(-1)!
      const { marker } = TRAIL_SLOTS[index]
      expect(Math.hypot(end.x - marker.x, end.y - marker.y)).toBeLessThan(14)
      if (index > 0) expect(steps.length).toBeGreaterThan(walks[index - 1].length)
    })
  })
})
