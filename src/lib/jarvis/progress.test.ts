import { describe, expect, it } from 'vitest'
import { dailyProgress } from './progress'

describe('dailyProgress', () => {
  it('divides completed by completed + still due', () => {
    expect(dailyProgress(3, 1)).toEqual({ done: 3, total: 4, ratio: 0.75 })
  })
  it('is 0 of 0 when nothing is due', () => {
    expect(dailyProgress(0, 0)).toEqual({ done: 0, total: 0, ratio: 0 })
  })
})
