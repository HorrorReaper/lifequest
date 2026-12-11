import 'server-only'

import type { NotionDataSource, NotionProperty } from './types'

/** Pinned on purpose; see docs/features/notion-export.md before changing it. */
export const NOTION_VERSION = '2025-09-03'
const API = 'https://api.notion.com/v1'

/** Notion allows an average of 3 requests a second per integration. */
export const MIN_REQUEST_GAP_MS = 350
const MAX_RETRY_WAIT_SECONDS = 10
/** One request (sending and reading the answer) is given up after this long. */
export const REQUEST_TIMEOUT_MS = 15_000

export class NotionApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'NotionApiError'
  }
}

/** Notion did not answer within the per-request timeout. */
export class NotionTimeoutError extends Error {
  constructor(ms: number) {
    super(`Notion did not answer within ${ms / 1000} seconds. Try again later.`)
    this.name = 'NotionTimeoutError'
  }
}

export interface NotionBotUser {
  object: 'user'
  type: string
  bot?: { workspace_name?: string | null }
}

interface ClientOptions {
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  now?: () => number
  /** Per-request timeout in ms; defaults to REQUEST_TIMEOUT_MS. */
  timeoutMs?: number
}

type RichText = { plain_text?: string }

interface Paged<T> {
  results: T[]
  has_more: boolean
  next_cursor: string | null
}

export function createNotionClient(secret: string, options: ClientOptions = {}) {
  const doFetch = options.fetch ?? fetch
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const now = options.now ?? Date.now
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS
  let lastRequestAt = Number.NEGATIVE_INFINITY

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const wait = lastRequestAt + MIN_REQUEST_GAP_MS - now()
      if (wait > 0) await sleep(wait)
      lastRequestAt = now()

      let response: Response
      let data: unknown
      try {
        response = await doFetch(`${API}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${secret}`,
            'Notion-Version': NOTION_VERSION,
            'Content-Type': 'application/json',
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
        })
        data = response.ok ? await response.json() : await response.json().catch(() => ({}))
      } catch (error) {
        // AbortSignal.timeout rejects with a DOMException named TimeoutError.
        if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
          throw new NotionTimeoutError(timeoutMs)
        }
        throw error
      }
      if (response.ok) return data as T

      const failure = data as { code?: string; message?: string }
      if ((response.status === 429 || response.status === 529) && attempt === 0) {
        const seconds = Number(response.headers.get('retry-after'))
        const waitSeconds = Number.isFinite(seconds) && seconds > 0 ? seconds : 1
        await sleep(Math.min(waitSeconds, MAX_RETRY_WAIT_SECONDS) * 1000)
        continue
      }
      throw new NotionApiError(response.status, failure.code ?? 'unknown', failure.message ?? `Notion answered ${response.status}.`)
    }
  }

  return {
    /** The integration's bot user: validates the secret. */
    me: () => request<NotionBotUser>('GET', '/users/me'),

    /** Every data source shared with the integration. */
    async searchDataSources(): Promise<NotionDataSource[]> {
      const sources: NotionDataSource[] = []
      let cursor: string | null = null
      do {
        const page: Paged<{ id: string; title?: RichText[] }> = await request('POST', '/search', {
          filter: { property: 'object', value: 'data_source' },
          page_size: 100,
          ...(cursor ? { start_cursor: cursor } : {}),
        })
        for (const result of page.results) {
          const title = (result.title ?? []).map((part) => part.plain_text ?? '').join('').trim()
          sources.push({ id: result.id, title: title || 'Untitled' })
        }
        cursor = page.has_more ? page.next_cursor : null
      } while (cursor)
      return sources
    },

    /** The data source's columns. */
    async getDataSource(id: string): Promise<NotionProperty[]> {
      const source = await request<{ properties: Record<string, NotionProperty> }>('GET', `/data_sources/${id}`)
      return Object.values(source.properties).map(({ id: propertyId, name, type }) => ({ id: propertyId, name, type }))
    },

    createPage: (dataSourceId: string, properties: Record<string, unknown>, children: unknown[]) =>
      request<{ id: string }>('POST', '/pages', {
        parent: { type: 'data_source_id', data_source_id: dataSourceId },
        properties,
        children,
      }),

    updatePage: (pageId: string, properties: Record<string, unknown>) =>
      request<{ id: string }>('PATCH', `/pages/${pageId}`, { properties }),

    trashPage: (pageId: string) => request<{ id: string }>('PATCH', `/pages/${pageId}`, { in_trash: true }),

    /** Deletes every block of the page, then appends `children`. */
    async replaceBody(pageId: string, children: unknown[]): Promise<void> {
      const blockIds: string[] = []
      let cursor: string | null = null
      do {
        const query: string = `?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`
        const page: Paged<{ id: string }> = await request('GET', `/blocks/${pageId}/children${query}`)
        blockIds.push(...page.results.map((block) => block.id))
        cursor = page.has_more ? page.next_cursor : null
      } while (cursor)
      for (const blockId of blockIds) await request('DELETE', `/blocks/${blockId}`)
      if (children.length > 0) await request('PATCH', `/blocks/${pageId}/children`, { children })
    },
  }
}

export type NotionClient = ReturnType<typeof createNotionClient>
