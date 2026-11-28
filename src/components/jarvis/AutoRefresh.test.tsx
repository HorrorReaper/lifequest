import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AutoRefresh } from './AutoRefresh'

const refresh = vi.fn()
// Stable like the real router: a new object per render would restart the effect.
const router = { refresh }
vi.mock('next/navigation', () => ({ useRouter: () => router }))

// The reachability probe before each refresh. Resolves with 200 unless a test says otherwise.
const probe = vi.fn()

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value })
}

// Timers and the probe's promise both have to run, so advance with the async variant.
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(Date.parse('2026-11-27T12:00:00.000Z'))
  refresh.mockReset()
  probe.mockReset()
  probe.mockResolvedValue(new Response(null, { status: 200 }))
  vi.stubGlobal('fetch', probe)
  setOnline(true)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('AutoRefresh', () => {
  it('refreshes every five minutes', async () => {
    render(<AutoRefresh timezone="UTC" />)
    await advance(5 * 60_000)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('probes a small public file without caching before refreshing', async () => {
    render(<AutoRefresh timezone="UTC" />)
    await advance(5 * 60_000)
    expect(probe).toHaveBeenCalledWith(
      '/logo.svg',
      expect.objectContaining({ method: 'HEAD', cache: 'no-store', signal: expect.any(AbortSignal) }),
    )
  })

  it('refreshes at local midnight', async () => {
    render(<AutoRefresh timezone="UTC" />)
    await advance(12 * 60 * 60_000 + 1000)
    // 144 five-minute ticks plus the midnight refresh.
    expect(refresh).toHaveBeenCalledTimes(145)
  })

  it('shows Offline and refreshes once back online', async () => {
    render(<AutoRefresh timezone="UTC" />)
    setOnline(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByText('Offline')).toBeTruthy()
    setOnline(true)
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.queryByText('Offline')).toBeNull()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('does not refresh on schedule or visibility while offline', async () => {
    render(<AutoRefresh timezone="UTC" />)
    setOnline(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    await advance(5 * 60_000)
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(refresh).not.toHaveBeenCalled()
  })

  it('shows Offline on mount when the browser is already offline', () => {
    setOnline(false)
    render(<AutoRefresh timezone="UTC" />)
    expect(screen.getByText('Offline')).toBeTruthy()
  })

  it('recovers within 30 seconds even without an online event', async () => {
    setOnline(false)
    render(<AutoRefresh timezone="UTC" />)
    setOnline(true)
    await advance(30_000)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Offline')).toBeNull()
  })

  it('does not refresh when the server is unreachable although the browser says online', async () => {
    probe.mockRejectedValue(new TypeError('Failed to fetch'))
    render(<AutoRefresh timezone="UTC" />)
    await advance(5 * 60_000)
    expect(refresh).not.toHaveBeenCalled()
    expect(screen.getByText('Offline')).toBeTruthy()
  })

  it('treats an error response as unreachable', async () => {
    probe.mockResolvedValue(new Response(null, { status: 503 }))
    render(<AutoRefresh timezone="UTC" />)
    await advance(5 * 60_000)
    expect(refresh).not.toHaveBeenCalled()
    expect(screen.getByText('Offline')).toBeTruthy()
  })

  it('gives up on a probe after five seconds', async () => {
    probe.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        }),
    )
    render(<AutoRefresh timezone="UTC" />)
    await advance(5 * 60_000)
    expect(screen.queryByText('Offline')).toBeNull()
    await advance(5_000)
    expect(screen.getByText('Offline')).toBeTruthy()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('refreshes once when the 30-second retry reaches the server again', async () => {
    probe.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    render(<AutoRefresh timezone="UTC" />)
    await advance(5 * 60_000)
    expect(screen.getByText('Offline')).toBeTruthy()
    expect(refresh).not.toHaveBeenCalled()
    await advance(30_000)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Offline')).toBeNull()
    // The retry stops once recovered.
    await advance(60_000)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('probes before the recovery refresh after an online event', async () => {
    render(<AutoRefresh timezone="UTC" />)
    setOnline(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    probe.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    setOnline(true)
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    expect(refresh).not.toHaveBeenCalled()
    expect(screen.getByText('Offline')).toBeTruthy()
  })

  it('clears all timers on unmount', async () => {
    const { unmount } = render(<AutoRefresh timezone="UTC" />)
    unmount()
    await advance(10 * 60_000)
    expect(refresh).not.toHaveBeenCalled()
    expect(probe).not.toHaveBeenCalled()
  })
})
