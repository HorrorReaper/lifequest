import { beforeEach, describe, expect, it, vi } from 'vitest'
import { installLocalStorageStub } from '../../test/local-storage-stub'
import { claimDayCelebration, releaseDayCelebration } from './day-celebration'

describe('day celebration', () => {
  let store: Map<string, string>
  beforeEach(() => {
    store = installLocalStorageStub()
  })

  it('can be claimed once per user and day', () => {
    expect(claimDayCelebration('tasks', 'u1', '2027-01-01')).toBe(true)
    expect(claimDayCelebration('tasks', 'u1', '2027-01-01')).toBe(false)
    expect(claimDayCelebration('tasks', 'u2', '2027-01-01')).toBe(true)
    expect(claimDayCelebration('tasks', 'u1', '2027-01-02')).toBe(true)
    expect(claimDayCelebration('habits', 'u1', '2027-01-02')).toBe(true)
    expect(store.size).toBe(3)
  })

  it('can be claimed again after it was given back', () => {
    claimDayCelebration('tasks', 'u1', '2027-01-01')
    releaseDayCelebration('tasks', 'u1')
    expect(claimDayCelebration('tasks', 'u1', '2027-01-01')).toBe(true)
  })

  it('celebrates rather than never when storage is blocked', () => {
    vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(claimDayCelebration('tasks', 'u1', '2027-01-01')).toBe(true)
  })
})
