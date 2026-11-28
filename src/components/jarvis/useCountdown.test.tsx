import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useClockOffset, useCountdown } from './useCountdown'

const SERVER_NOW = Date.parse('2026-11-27T10:00:00.000Z')
const session = { started_at: '2026-11-27T10:00:00.000Z', planned_minutes: 1 }

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('useCountdown', () => {
  it('renders the first frame from serverNow, not from the client clock', () => {
    // The client clock is a day off; the first render must not depend on it.
    vi.setSystemTime(SERVER_NOW + 24 * 3600_000)
    const renders: number[] = []
    renderHook(() => {
      const value = useCountdown(session, SERVER_NOW, null)
      renders.push(value)
      return value
    })
    expect(renders[0]).toBe(60)
  })

  it('follows the server clock through the client offset once mounted', async () => {
    vi.setSystemTime(SERVER_NOW - 5 * 60_000) // client clock five minutes behind the server
    const { result } = renderHook(() => useCountdown(session, SERVER_NOW, 5 * 60_000))
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(result.current).toBe(59)
    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })
    expect(result.current).toBe(0)
  })

  it('renders from serverNow and does not tick while the offset is unknown', () => {
    vi.setSystemTime(SERVER_NOW + 3600_000)
    const { result } = renderHook(() => useCountdown(session, SERVER_NOW, null))
    expect(result.current).toBe(60)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('a countdown mounted late starts from the real clock, not the old snapshot', () => {
    vi.setSystemTime(SERVER_NOW + 10 * 60_000) // ten idle minutes after the snapshot
    const late = { started_at: new Date(SERVER_NOW + 10 * 60_000).toISOString(), planned_minutes: 1 }
    const { result } = renderHook(() => useCountdown(late, SERVER_NOW, 0))
    expect(result.current).toBe(60)
  })

  it('measures the clock offset once per serverNow, not on every render', async () => {
    vi.setSystemTime(SERVER_NOW - 1000)
    const { result, rerender } = renderHook(({ now }) => useClockOffset(now), { initialProps: { now: SERVER_NOW } })
    expect(result.current).toBe(1000)
    await act(async () => {
      vi.advanceTimersByTime(600_000)
    })
    rerender({ now: SERVER_NOW })
    expect(result.current).toBe(1000)
  })

  it('is 0 and does not tick without a session', () => {
    const { result } = renderHook(() => useCountdown(null, SERVER_NOW, 0))
    expect(result.current).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('stops its timers on unmount', () => {
    const { unmount } = renderHook(() => useCountdown(session, SERVER_NOW, 0))
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
