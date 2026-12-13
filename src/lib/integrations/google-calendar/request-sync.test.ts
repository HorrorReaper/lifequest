import { afterEach, describe, expect, it, vi } from 'vitest'
import { FOLLOW_UP_DELAY_MS, requestCalendarSync, setCalendarSyncEnabled } from './request-sync'

afterEach(() => setCalendarSyncEnabled(false))

const answer = (remaining: number) => new Response(JSON.stringify({ remaining }), { status: 200 })
const asFetch = (fn: unknown) => fn as typeof fetch
/** Lets the pending promise chain run to its next wait or its end. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

function chain(replies: (Response | Error)[]) {
  const fetcher = vi.fn(async () => {
    const next = replies.shift() ?? answer(0)
    if (next instanceof Error) throw next
    return next
  })
  const releases: (() => void)[] = []
  const sleep = vi.fn(() => new Promise<void>((resolve) => releases.push(resolve)))
  return { fetcher, sleep, releases }
}

describe('requestCalendarSync', () => {
  it('sends nothing while switched off', () => {
    const fetcher = vi.fn()
    requestCalendarSync(asFetch(fetcher))
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('posts to the sync route with keepalive, without waiting', () => {
    setCalendarSyncEnabled(true)
    const fetcher = vi.fn(() => new Promise(() => {}))
    requestCalendarSync(asFetch(fetcher))
    expect(fetcher).toHaveBeenCalledWith('/api/integrations/google-calendar/sync', { method: 'POST', keepalive: true })
  })

  it('never throws', async () => {
    setCalendarSyncEnabled(true)
    expect(() => requestCalendarSync(asFetch(() => { throw new Error('offline') }))).not.toThrow()
    const rejecting = vi.fn(() => Promise.reject(new Error('offline')))
    expect(() => requestCalendarSync(asFetch(rejecting))).not.toThrow()
    await settle()
  })

  it('asks again after 3 s when another run held the lock (-1)', async () => {
    setCalendarSyncEnabled(true)
    const { fetcher, sleep, releases } = chain([answer(-1), answer(0)])
    requestCalendarSync(asFetch(fetcher), sleep)
    await settle()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(sleep).toHaveBeenCalledWith(FOLLOW_UP_DELAY_MS)
    expect(FOLLOW_UP_DELAY_MS).toBe(3000)
    releases[0]()
    await settle()
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('asks again when the write cap left work (remaining above 0)', async () => {
    setCalendarSyncEnabled(true)
    const { fetcher, sleep, releases } = chain([answer(5), answer(0)])
    requestCalendarSync(asFetch(fetcher), sleep)
    await settle()
    releases[0]()
    await settle()
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledTimes(1)
  })

  it('stops when nothing remains, on a 204 and on an unreadable body', async () => {
    setCalendarSyncEnabled(true)
    for (const reply of [answer(0), new Response(null, { status: 204 }), new Response('not json', { status: 200 }), new Response('{"error":"x"}', { status: 401 })]) {
      const { fetcher, sleep } = chain([reply])
      requestCalendarSync(asFetch(fetcher), sleep)
      await settle()
      expect(fetcher).toHaveBeenCalledTimes(1)
      expect(sleep).not.toHaveBeenCalled()
    }
  })

  it('stops after 3 follow-ups', async () => {
    setCalendarSyncEnabled(true)
    const { fetcher, sleep, releases } = chain([answer(-1), answer(-1), answer(-1), answer(-1), answer(-1)])
    requestCalendarSync(asFetch(fetcher), sleep)
    for (let i = 0; i < 5; i++) {
      await settle()
      releases[i]?.()
    }
    await settle()
    expect(fetcher).toHaveBeenCalledTimes(4)
    expect(sleep).toHaveBeenCalledTimes(3)
  })

  it('lets a newer request replace a chain that is waiting', async () => {
    setCalendarSyncEnabled(true)
    const first = chain([answer(-1)])
    requestCalendarSync(asFetch(first.fetcher), first.sleep)
    await settle()
    expect(first.sleep).toHaveBeenCalledTimes(1)

    const second = chain([answer(0)])
    requestCalendarSync(asFetch(second.fetcher), second.sleep)
    await settle()
    expect(second.fetcher).toHaveBeenCalledTimes(1)

    first.releases[0]()
    await settle()
    expect(first.fetcher).toHaveBeenCalledTimes(1)
  })

  it('stops following up once switched off', async () => {
    setCalendarSyncEnabled(true)
    const { fetcher, sleep, releases } = chain([answer(-1), answer(0)])
    requestCalendarSync(asFetch(fetcher), sleep)
    await settle()
    setCalendarSyncEnabled(false)
    releases[0]()
    await settle()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('leaves no unhandled rejection when a follow-up request fails', async () => {
    setCalendarSyncEnabled(true)
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    try {
      const { fetcher, sleep, releases } = chain([answer(-1), new Error('offline')])
      requestCalendarSync(asFetch(fetcher), sleep)
      await settle()
      releases[0]()
      await settle()
      await settle()
      expect(fetcher).toHaveBeenCalledTimes(2)
      expect(unhandled).not.toHaveBeenCalled()
    } finally {
      process.off('unhandledRejection', unhandled)
    }
  })
})
