// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { GoogleApiError, GoogleTimeoutError, createCalendarClient } from './client'

function reply(status: number, body?: unknown, headers: Record<string, string> = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })
}

function setup(replies: Response[]) {
  const fetch = vi.fn(async () => replies.shift() ?? reply(500, {}))
  const sleep = vi.fn(async () => {})
  const client = createCalendarClient('access-1', { fetch: fetch as unknown as typeof globalThis.fetch, sleep })
  return { client, fetch, sleep }
}

const call = (fetch: ReturnType<typeof vi.fn>, n = 0) => fetch.mock.calls[n] as unknown as [string, RequestInit]

describe('createCalendarClient', () => {
  it('sends the access token and a timeout signal', async () => {
    const { client, fetch } = setup([reply(200, { items: [] })])
    await client.listCalendars()
    const [, init] = call(fetch)
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer access-1')
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('lists calendars across pages, filtered by access role', async () => {
    const { client, fetch } = setup([
      reply(200, { items: [{ id: 'a', summary: 'A', accessRole: 'owner', primary: true }], nextPageToken: 'p2' }),
      reply(200, { items: [{ id: 'b', summary: 'B', accessRole: 'writer' }] }),
    ])
    expect((await client.listCalendars('writer')).map((entry) => entry.id)).toEqual(['a', 'b'])
    expect(call(fetch, 0)[0]).toBe('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=writer')
    expect(call(fetch, 1)[0]).toBe('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=writer&pageToken=p2')
  })

  it('inserts, patches and deletes events, encoding the calendar id', async () => {
    const { client, fetch } = setup([reply(200, { id: 'ev1' }), reply(200, { id: 'ev1' }), reply(204)])
    expect(await client.insertEvent('me@example.com', { summary: 'A' })).toEqual({ id: 'ev1' })
    await client.patchEvent('me@example.com', 'ev1', { summary: 'B' })
    await client.deleteEvent('me@example.com', 'ev1')
    expect(call(fetch, 0)[0]).toBe('https://www.googleapis.com/calendar/v3/calendars/me%40example.com/events')
    expect(call(fetch, 0)[1].method).toBe('POST')
    expect(JSON.parse(call(fetch, 0)[1].body as string)).toEqual({ summary: 'A' })
    expect(call(fetch, 1)[0]).toBe('https://www.googleapis.com/calendar/v3/calendars/me%40example.com/events/ev1')
    expect(call(fetch, 1)[1].method).toBe('PATCH')
    expect(call(fetch, 2)[1].method).toBe('DELETE')
  })

  it('retries a 429 once after Retry-After, capped at 10 s', async () => {
    const { client, sleep } = setup([reply(429, {}, { 'retry-after': '30' }), reply(200, { id: 'ev1' })])
    expect(await client.insertEvent('c', {})).toEqual({ id: 'ev1' })
    expect(sleep).toHaveBeenCalledWith(10_000)
  })

  it('does not retry a quota 403 (a daily cap will not clear in a second)', async () => {
    for (const reason of ['dailyLimitExceeded', 'quotaExceeded']) {
      const body = { error: { code: 403, message: 'Quota', errors: [{ reason }] } }
      const { client, fetch, sleep } = setup([reply(403, body), reply(200, { items: [] })])
      await expect(client.listCalendars()).rejects.toMatchObject({ status: 403, reason })
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(sleep).not.toHaveBeenCalled()
    }
  })

  it('retries a rate-limit 403 and a 5xx, but not another 403', async () => {
    const rateLimited = { error: { code: 403, message: 'Rate Limit Exceeded', errors: [{ reason: 'rateLimitExceeded' }] } }
    const first = setup([reply(403, rateLimited), reply(200, { id: 'x' })])
    expect(await first.client.insertEvent('c', {})).toEqual({ id: 'x' })
    expect(first.sleep).toHaveBeenCalledWith(1000)

    const second = setup([reply(503, {}), reply(200, {})])
    await second.client.patchEvent('c', 'e', {})
    expect(second.fetch).toHaveBeenCalledTimes(2)

    const forbidden = { error: { code: 403, message: 'Forbidden', errors: [{ reason: 'forbidden' }] } }
    const third = setup([reply(403, forbidden)])
    const error = await third.client.insertEvent('c', {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(GoogleApiError)
    expect(error).toMatchObject({ status: 403, reason: 'forbidden', message: 'Forbidden' })
    expect(third.fetch).toHaveBeenCalledTimes(1)
  })

  it('does not retry an insert that fails with a 5xx (Google may have applied it)', async () => {
    const { client, fetch, sleep } = setup([reply(503, { error: { message: 'Unavailable' } }), reply(200, { id: 'dup' })])
    const error = await client.insertEvent('c', {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(GoogleApiError)
    expect(error).toMatchObject({ status: 503, message: 'Unavailable' })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })

  it('gives up after the second failure', async () => {
    const { client, fetch } = setup([reply(500, {}), reply(500, { error: { message: 'Backend Error' } })])
    await expect(client.deleteEvent('c', 'e')).rejects.toMatchObject({ status: 500, message: 'Backend Error' })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('reports a 410 for an event already deleted', async () => {
    const { client } = setup([reply(410, { error: { code: 410, message: 'Resource has been deleted', errors: [{ reason: 'deleted' }] } })])
    await expect(client.deleteEvent('c', 'e')).rejects.toMatchObject({ status: 410, reason: 'deleted' })
  })

  it('turns a request that times out into GoogleTimeoutError', async () => {
    const fetch = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        })
    )
    const client = createCalendarClient('a', { fetch: fetch as unknown as typeof globalThis.fetch, timeoutMs: 20 })
    const error = await client.insertEvent('c', {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(GoogleTimeoutError)
    expect(new GoogleTimeoutError(15_000).message).toBe('Google Calendar did not answer within 15 seconds. Try again later.')
  })

  it('lists events across pages with the window, single events and start order', async () => {
    const { client, fetch } = setup([
      reply(200, { items: [{ id: 'e1' }], nextPageToken: 'p2' }),
      reply(200, { items: [{ id: 'e2' }] }),
    ])
    const events = await client.listEvents('team@group.calendar.google.com', {
      timeMin: '2026-12-11T00:00:00Z',
      timeMax: '2026-12-14T00:00:00Z',
    })
    expect(events.map((event) => event.id)).toEqual(['e1', 'e2'])
    const first = new URL(call(fetch, 0)[0])
    expect(first.pathname).toBe('/calendar/v3/calendars/team%40group.calendar.google.com/events')
    expect(Object.fromEntries(first.searchParams)).toEqual({
      timeMin: '2026-12-11T00:00:00Z',
      timeMax: '2026-12-14T00:00:00Z',
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '250',
    })
    expect(new URL(call(fetch, 1)[0]).searchParams.get('pageToken')).toBe('p2')
  })

  it('retries a listEvents read on a 5xx', async () => {
    const { client, fetch } = setup([reply(500, {}), reply(200, { items: [{ id: 'e1' }] })])
    const events = await client.listEvents('c', { timeMin: '2026-12-11T00:00:00Z', timeMax: '2026-12-14T00:00:00Z' })
    expect(events.map((event) => event.id)).toEqual(['e1'])
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
