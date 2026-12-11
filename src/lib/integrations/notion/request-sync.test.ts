import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestNotionSync, setNotionSyncEnabled } from './request-sync'

afterEach(() => setNotionSyncEnabled(false))

describe('requestNotionSync', () => {
  it('sends nothing while switched off', () => {
    const fetcher = vi.fn()
    requestNotionSync(fetcher as unknown as typeof fetch)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('posts to the sync route with keepalive, without waiting', () => {
    setNotionSyncEnabled(true)
    const fetcher = vi.fn(() => new Promise(() => {}))
    requestNotionSync(fetcher as unknown as typeof fetch)
    expect(fetcher).toHaveBeenCalledWith('/api/integrations/notion/sync', { method: 'POST', keepalive: true })
  })

  it('never throws', async () => {
    setNotionSyncEnabled(true)
    expect(() => requestNotionSync((() => { throw new Error('offline') }) as unknown as typeof fetch)).not.toThrow()
    const rejecting = vi.fn(() => Promise.reject(new Error('offline')))
    expect(() => requestNotionSync(rejecting as unknown as typeof fetch)).not.toThrow()
    await Promise.resolve()
  })
})
