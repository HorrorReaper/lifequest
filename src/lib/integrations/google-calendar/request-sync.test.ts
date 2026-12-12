import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestCalendarSync, setCalendarSyncEnabled } from './request-sync'

afterEach(() => setCalendarSyncEnabled(false))

describe('requestCalendarSync', () => {
  it('sends nothing while switched off', () => {
    const fetcher = vi.fn()
    requestCalendarSync(fetcher as unknown as typeof fetch)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('posts to the sync route with keepalive, without waiting', () => {
    setCalendarSyncEnabled(true)
    const fetcher = vi.fn(() => new Promise(() => {}))
    requestCalendarSync(fetcher as unknown as typeof fetch)
    expect(fetcher).toHaveBeenCalledWith('/api/integrations/google-calendar/sync', { method: 'POST', keepalive: true })
  })

  it('never throws', async () => {
    setCalendarSyncEnabled(true)
    expect(() => requestCalendarSync((() => { throw new Error('offline') }) as unknown as typeof fetch)).not.toThrow()
    const rejecting = vi.fn(() => Promise.reject(new Error('offline')))
    expect(() => requestCalendarSync(rejecting as unknown as typeof fetch)).not.toThrow()
    await Promise.resolve()
  })
})
