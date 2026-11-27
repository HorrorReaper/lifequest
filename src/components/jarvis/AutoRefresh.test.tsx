import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AutoRefresh } from './AutoRefresh'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(Date.parse('2026-11-27T12:00:00.000Z'))
  refresh.mockReset()
  setOnline(true)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('AutoRefresh', () => {
  it('refreshes every five minutes', () => {
    render(<AutoRefresh timezone="UTC" />)
    act(() => {
      vi.advanceTimersByTime(5 * 60_000)
    })
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('refreshes at local midnight', () => {
    render(<AutoRefresh timezone="UTC" />)
    act(() => {
      vi.advanceTimersByTime(12 * 60 * 60_000 + 1000)
    })
    // 144 five-minute ticks plus the midnight refresh.
    expect(refresh).toHaveBeenCalledTimes(145)
  })

  it('shows Offline and refreshes once back online', () => {
    render(<AutoRefresh timezone="UTC" />)
    setOnline(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByText('Offline')).toBeTruthy()
    setOnline(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.queryByText('Offline')).toBeNull()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('does not refresh on schedule or visibility while offline', () => {
    render(<AutoRefresh timezone="UTC" />)
    setOnline(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    act(() => {
      vi.advanceTimersByTime(5 * 60_000)
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(refresh).not.toHaveBeenCalled()
  })

  it('shows Offline on mount when the browser is already offline', () => {
    setOnline(false)
    render(<AutoRefresh timezone="UTC" />)
    expect(screen.getByText('Offline')).toBeTruthy()
  })

  it('recovers within 30 seconds even without an online event', () => {
    setOnline(false)
    render(<AutoRefresh timezone="UTC" />)
    setOnline(true)
    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Offline')).toBeNull()
  })

  it('clears all timers on unmount', () => {
    const { unmount } = render(<AutoRefresh timezone="UTC" />)
    unmount()
    act(() => {
      vi.advanceTimersByTime(10 * 60_000)
    })
    expect(refresh).not.toHaveBeenCalled()
  })
})
