// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { NotionApiError, NotionTimeoutError } from './client'
import { hashInsight } from './plan'
import type { NotionConnectionRow, NotionStore } from './store'
import { MAX_RUN_MS, MAX_WRITES_PER_RUN, runNotionSync } from './sync'
import type { NotionInsight, NotionMapping, SyncedRow } from './types'

const mapping: NotionMapping = { type: 'k', date: null, tags: null, link: null }

const connection: NotionConnectionRow = {
  id: 'c1',
  userId: 'u1',
  secretCiphertext: 'v1:x:y:z',
  settings: { dataSourceId: 'ds1', dataSourceTitle: 'Journal', workspaceName: 'Home', mapping },
  status: 'connected',
  lastSyncedAt: null,
  lastError: null,
}

function insight(n: number): NotionInsight {
  return {
    entryId: `e${n}`,
    fieldId: 'f',
    type: 'win',
    title: `Win ${n}`,
    body: `Win ${n}`,
    date: `2026-12-${String(n % 28 + 1).padStart(2, '0')}`,
    tags: [],
    link: `https://x/journal/e${n}`,
  }
}

function fakeStore(rows: SyncedRow[] = [], lock = true) {
  const store = {
    rows: [...rows],
    finished: [] as { error: string | null; status?: string }[],
    getConnection: vi.fn(),
    saveSecret: vi.fn(),
    saveSettings: vi.fn(),
    deleteConnection: vi.fn(),
    acquireLock: vi.fn(async () => (lock ? 'token-1' : null)),
    finishRun: vi.fn(async (_id: string, _token: string, outcome: { error: string | null; status?: string }) => {
      store.finished.push(outcome)
    }),
    listSynced: vi.fn(async () => store.rows),
    countSynced: vi.fn(async () => store.rows.length),
    upsertSynced: vi.fn(async (_u: string, row: SyncedRow) => {
      store.rows = [...store.rows.filter((r) => r.entryId !== row.entryId || r.fieldId !== row.fieldId), row]
    }),
    deleteSynced: vi.fn(async (_u: string, entryId: string, fieldId: string) => {
      store.rows = store.rows.filter((r) => r.entryId !== entryId || r.fieldId !== fieldId)
    }),
    deleteAllSynced: vi.fn(),
  }
  return store
}

function fakeClient() {
  let pages = 0
  return {
    getDataSource: vi.fn(async () => [
      { id: 'title', name: 'Name', type: 'title' },
      { id: 'k', name: 'Kind', type: 'select' },
    ]),
    createPage: vi.fn(async () => ({ id: `page${++pages}` })),
    updatePage: vi.fn(async () => ({ id: 'page' })),
    trashPage: vi.fn(async () => ({ id: 'page' })),
    replaceBody: vi.fn(async () => {}),
  }
}

function run(
  store: ReturnType<typeof fakeStore>,
  client: ReturnType<typeof fakeClient>,
  insights: NotionInsight[],
  now?: () => number
) {
  return runNotionSync({
    now,
    userId: 'u1',
    connection,
    store: store as unknown as NotionStore,
    client,
    loadInsights: async () => insights,
  })
}

describe('runNotionSync', () => {
  it('creates pages and records them', async () => {
    const store = fakeStore()
    const client = fakeClient()
    const result = await run(store, client, [insight(1), insight(2)])
    expect(result).toEqual({ created: 2, updated: 0, trashed: 0, remaining: 0, error: null })
    expect(store.rows.map((row) => row.notionPageId)).toEqual(['page1', 'page2'])
    expect(store.finished).toEqual([{ error: null, status: undefined }])
  })

  it('stops after 25 writes and reports what is left', async () => {
    const store = fakeStore()
    const client = fakeClient()
    const insights = Array.from({ length: 30 }, (_, n) => insight(n))
    const result = await run(store, client, insights)
    expect(result.created).toBe(MAX_WRITES_PER_RUN)
    expect(result.remaining).toBe(5)
  })

  it('returns -1 without touching anything when another run holds the lock', async () => {
    const store = fakeStore([], false)
    const client = fakeClient()
    const result = await run(store, client, [insight(1)])
    expect(result.remaining).toBe(-1)
    expect(client.createPage).not.toHaveBeenCalled()
    expect(store.finishRun).not.toHaveBeenCalled()
  })

  it('updates a changed answer and trashes one that lost its label', async () => {
    const stale = { entryId: 'e1', fieldId: 'f', notionPageId: 'p1', contentHash: 'old' }
    const gone = { entryId: 'e9', fieldId: 'f', notionPageId: 'p9', contentHash: 'x' }
    const store = fakeStore([stale, gone])
    const client = fakeClient()
    const result = await run(store, client, [insight(1)])
    expect(result).toMatchObject({ updated: 1, trashed: 1 })
    expect(client.updatePage).toHaveBeenCalledWith('p1', expect.any(Object))
    expect(client.replaceBody).toHaveBeenCalledWith('p1', expect.any(Array))
    expect(client.trashPage).toHaveBeenCalledWith('p9')
    expect(store.rows).toEqual([{ ...stale, contentHash: hashInsight(insight(1), mapping) }])
  })

  it('recreates a page that was deleted in Notion', async () => {
    const store = fakeStore([{ entryId: 'e1', fieldId: 'f', notionPageId: 'p1', contentHash: 'old' }])
    const client = fakeClient()
    client.updatePage.mockRejectedValueOnce(new NotionApiError(404, 'object_not_found', 'Could not find page'))
    const result = await run(store, client, [insight(1)])
    expect(result).toMatchObject({ created: 1, updated: 0 })
    expect(store.rows[0].notionPageId).toBe('page1')
  })

  it('marks the connection broken when Notion rejects the secret', async () => {
    const store = fakeStore()
    const client = fakeClient()
    client.getDataSource.mockRejectedValueOnce(new NotionApiError(401, 'unauthorized', 'API token is invalid.'))
    const result = await run(store, client, [insight(1)])
    expect(result.error).toBe('Notion no longer accepts the saved secret. Reconnect to continue.')
    expect(store.finished).toEqual([{ error: result.error, status: 'error' }])
  })

  it('changes nothing when the answers cannot be read', async () => {
    const store = fakeStore([{ entryId: 'e1', fieldId: 'f', notionPageId: 'p1', contentHash: 'x' }])
    const client = fakeClient()
    const result = await runNotionSync({
      userId: 'u1',
      connection,
      store: store as unknown as NotionStore,
      client,
      loadInsights: async () => {
        throw new Error('Could not read your journal answers: timeout')
      },
    })
    expect(client.trashPage).not.toHaveBeenCalled()
    expect(client.createPage).not.toHaveBeenCalled()
    expect(client.updatePage).not.toHaveBeenCalled()
    expect(store.deleteSynced).not.toHaveBeenCalled()
    expect(result.error).toContain('Could not read your journal answers')
    expect(store.finishRun).toHaveBeenCalledTimes(1)
    expect(store.finished).toEqual([{ error: result.error, status: undefined }])
  })

  it('reports a mapped column that no longer fits, and still syncs the title', async () => {
    const store = fakeStore()
    const client = fakeClient()
    client.getDataSource.mockResolvedValueOnce([{ id: 'title', name: 'Name', type: 'title' }])
    const result = await run(store, client, [insight(1)])
    expect(result.created).toBe(1)
    expect(result.error).toBe('These mapped columns no longer exist or changed type: Type. Edit the mapping.')
  })

  it('hands the lock token from acquireLock to finishRun', async () => {
    const store = fakeStore()
    await run(store, fakeClient(), [insight(1)])
    expect(store.acquireLock).toHaveBeenCalledWith('c1', 120)
    expect(store.finishRun).toHaveBeenCalledWith('c1', 'token-1', { error: null, status: undefined })
  })

  it('stops starting operations once the time budget is spent and counts them as remaining', async () => {
    const store = fakeStore()
    const client = fakeClient()
    let t = 0
    // One reading at the start, then one before each operation: 0, 15s, 30s, 45s (over 40s).
    const now = () => {
      const value = t
      t += MAX_RUN_MS * 0.375
      return value
    }
    const result = await run(store, client, [1, 2, 3, 4, 5].map(insight), now)
    expect(result).toEqual({ created: 2, updated: 0, trashed: 0, remaining: 3, error: null })
    expect(client.createPage).toHaveBeenCalledTimes(2)
  })

  it('adds the cap overflow and the time-budget overflow together', async () => {
    const store = fakeStore()
    let t = 0
    const now = () => {
      const value = t
      t += MAX_RUN_MS * 0.375
      return value
    }
    const result = await run(store, fakeClient(), Array.from({ length: 30 }, (_, n) => insight(n)), now)
    expect(result.created).toBe(2)
    expect(result.remaining).toBe(28)
  })

  it('recreates a page that Notion reports as archived (400 validation_error)', async () => {
    const store = fakeStore([{ entryId: 'e1', fieldId: 'f', notionPageId: 'p1', contentHash: 'old' }])
    const client = fakeClient()
    client.updatePage.mockRejectedValueOnce(
      new NotionApiError(400, 'validation_error', "Can't edit block that is archived. You must unarchive the block before editing.")
    )
    const result = await run(store, client, [insight(1)])
    expect(result).toMatchObject({ created: 1, updated: 0, error: null })
    expect(client.replaceBody).not.toHaveBeenCalledWith('p1', expect.anything())
    expect(store.rows[0].notionPageId).toBe('page1')
  })

  it('drops the row when trashing a page that is already archived', async () => {
    const gone = { entryId: 'e9', fieldId: 'f', notionPageId: 'p9', contentHash: 'x' }
    const store = fakeStore([gone])
    const client = fakeClient()
    client.trashPage.mockRejectedValueOnce(new NotionApiError(400, 'validation_error', 'Page is archived.'))
    const result = await run(store, client, [])
    expect(result).toMatchObject({ trashed: 1, error: null })
    expect(store.rows).toEqual([])
  })

  it('drops the row when trashing a page that no longer exists (404)', async () => {
    const gone = { entryId: 'e9', fieldId: 'f', notionPageId: 'p9', contentHash: 'x' }
    const store = fakeStore([gone])
    const client = fakeClient()
    client.trashPage.mockRejectedValueOnce(new NotionApiError(404, 'object_not_found', 'Could not find page'))
    const result = await run(store, client, [])
    expect(result).toMatchObject({ trashed: 1, error: null })
    expect(store.rows).toEqual([])
  })

  it('does not recreate when only the body replacement fails with a 404', async () => {
    const store = fakeStore([{ entryId: 'e1', fieldId: 'f', notionPageId: 'p1', contentHash: 'old' }])
    const client = fakeClient()
    client.replaceBody.mockRejectedValueOnce(new NotionApiError(404, 'object_not_found', 'Could not find block'))
    const result = await run(store, client, [insight(1)])
    expect(client.createPage).not.toHaveBeenCalled()
    expect(result.created).toBe(0)
    expect(result.error).toBe('The database is no longer shared with your integration. Share it again in Notion.')
  })

  it('still returns the result when recording the run fails', async () => {
    const store = fakeStore()
    store.finishRun.mockRejectedValueOnce(new Error('db down'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await run(store, fakeClient(), [insight(1)])
    expect(result).toMatchObject({ created: 1, error: null })
    expect(spy).toHaveBeenCalledWith('Notion sync: could not record the run', 'db down')
    spy.mockRestore()
  })

  it('reports a request that timed out as the run error, keeping what was applied', async () => {
    const store = fakeStore()
    const client = fakeClient()
    client.createPage.mockResolvedValueOnce({ id: 'page1' }).mockRejectedValueOnce(new NotionTimeoutError(15_000))
    const result = await run(store, client, [insight(1), insight(2)])
    expect(result).toMatchObject({ created: 1, error: 'Notion did not answer within 15 seconds. Try again later.' })
    expect(store.rows).toHaveLength(1)
    expect(store.finished).toEqual([{ error: 'Notion did not answer within 15 seconds. Try again later.', status: undefined }])
  })
})
