// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { NOTION_VERSION, NotionApiError, NotionTimeoutError, REQUEST_TIMEOUT_MS, createNotionClient } from './client'

function reply(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
}

function setup(responses: Response[]) {
  const fetch = vi.fn(async () => responses.shift() ?? reply(500, {}))
  const sleep = vi.fn(async () => {})
  let clock = 0
  const client = createNotionClient('ntn_test', { fetch, sleep, now: () => (clock += 1) })
  return { client, fetch, sleep }
}

describe('createNotionClient', () => {
  it('sends the secret and the pinned version', async () => {
    const { client, fetch } = setup([reply(200, { object: 'user', type: 'bot', bot: { workspace_name: 'Home' } })])
    const me = await client.me()
    expect(me.bot?.workspace_name).toBe('Home')
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.notion.com/v1/users/me')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer ntn_test')
    expect((init.headers as Record<string, string>)['Notion-Version']).toBe(NOTION_VERSION)
  })

  it('gives every request a 15-second timeout signal', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    const { client, fetch } = setup([reply(200, { properties: {} })])
    await client.getDataSource('ds1')
    expect(REQUEST_TIMEOUT_MS).toBe(15_000)
    expect(timeout).toHaveBeenCalledWith(15_000)
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('reports a request that times out as an error instead of hanging', async () => {
    // A fetch that only ends when its signal aborts, as a stalled connection would.
    const fetch = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        })
    )
    const client = createNotionClient('ntn_test', { fetch: fetch as unknown as typeof globalThis.fetch, timeoutMs: 20 })
    const error = await client.getDataSource('ds1').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(NotionTimeoutError)
    expect((error as Error).message).toBe('Notion did not answer within 0.02 seconds. Try again later.')
    expect(new NotionTimeoutError(REQUEST_TIMEOUT_MS).message).toBe('Notion did not answer within 15 seconds. Try again later.')
  })

  it('spaces requests at least 350 ms apart', async () => {
    const { client, sleep } = setup([reply(200, { properties: {} }), reply(200, { properties: {} })])
    await client.getDataSource('ds1')
    await client.getDataSource('ds1')
    // The fake clock advances 1 ms per read, so the second request waits.
    expect(sleep).toHaveBeenCalled()
    expect((sleep.mock.calls[0] as unknown as [number])[0]).toBeGreaterThan(300)
  })

  it('retries a 429 once after Retry-After, capped at 10 s', async () => {
    const { client, sleep } = setup([
      reply(429, { code: 'rate_limited', message: 'slow down' }, { 'retry-after': '30' }),
      reply(200, { properties: {} }),
    ])
    await client.getDataSource('ds1')
    expect(sleep).toHaveBeenCalledWith(10_000)
  })

  it('throws NotionApiError after a second failure', async () => {
    const { client } = setup([
      reply(429, { code: 'rate_limited', message: 'slow down' }, { 'retry-after': '1' }),
      reply(429, { code: 'rate_limited', message: 'slow down' }, { 'retry-after': '1' }),
    ])
    await expect(client.getDataSource('ds1')).rejects.toMatchObject({ status: 429, code: 'rate_limited' })
  })

  it('throws NotionApiError with the status on a 401', async () => {
    const { client } = setup([reply(401, { code: 'unauthorized', message: 'API token is invalid.' })])
    const error = await client.me().catch((e: unknown) => e)
    expect(error).toBeInstanceOf(NotionApiError)
    expect((error as NotionApiError).status).toBe(401)
  })

  it('lists data sources across pages with their titles', async () => {
    const { client, fetch } = setup([
      reply(200, { results: [{ id: 'a', title: [{ plain_text: 'Journal' }] }], has_more: true, next_cursor: 'c1' }),
      reply(200, { results: [{ id: 'b', title: [] }], has_more: false, next_cursor: null }),
    ])
    expect(await client.searchDataSources()).toEqual([
      { id: 'a', title: 'Journal' },
      { id: 'b', title: 'Untitled' },
    ])
    const body = JSON.parse((fetch.mock.calls[1] as unknown as [string, RequestInit])[1].body as string)
    expect(body).toMatchObject({ filter: { property: 'object', value: 'data_source' }, start_cursor: 'c1' })
  })

  it('reads a data source schema as a list of properties', async () => {
    const { client } = setup([
      reply(200, { properties: { Name: { id: 'title', name: 'Name', type: 'title' }, Kind: { id: 'k1', name: 'Kind', type: 'select' } } }),
    ])
    expect(await client.getDataSource('ds1')).toEqual([
      { id: 'title', name: 'Name', type: 'title' },
      { id: 'k1', name: 'Kind', type: 'select' },
    ])
  })

  it('creates a page under a data source and trashes with in_trash', async () => {
    const { client, fetch } = setup([reply(200, { id: 'page1' }), reply(200, { id: 'page1' })])
    expect(await client.createPage('ds1', { title: {} }, [])).toEqual({ id: 'page1' })
    await client.trashPage('page1')
    const create = JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(create.parent).toEqual({ type: 'data_source_id', data_source_id: 'ds1' })
    const trash = fetch.mock.calls[1] as unknown as [string, RequestInit]
    expect(trash[0]).toBe('https://api.notion.com/v1/pages/page1')
    expect(JSON.parse(trash[1].body as string)).toEqual({ in_trash: true })
  })

  it('replaces a page body: deletes every old block, then appends', async () => {
    const { client, fetch } = setup([
      reply(200, { results: [{ id: 'b1' }, { id: 'b2' }], has_more: false, next_cursor: null }),
      reply(200, {}),
      reply(200, {}),
      reply(200, {}),
    ])
    await client.replaceBody('page1', [{ type: 'paragraph' }])
    const calls = fetch.mock.calls.map((call) => {
      const [url, init] = call as unknown as [string, RequestInit]
      return `${init.method} ${url.replace('https://api.notion.com/v1', '')}`
    })
    expect(calls).toEqual([
      'GET /blocks/page1/children?page_size=100',
      'DELETE /blocks/b1',
      'DELETE /blocks/b2',
      'PATCH /blocks/page1/children',
    ])
  })
})
