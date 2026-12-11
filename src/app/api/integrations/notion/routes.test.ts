// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  me: vi.fn(),
  searchDataSources: vi.fn(),
  getDataSource: vi.fn(),
  runNotionSync: vi.fn(),
}))

vi.mock('@/lib/integrations/notion/route-context', async () => {
  const actual = await vi.importActual<typeof import('@/lib/integrations/notion/route-context')>(
    '@/lib/integrations/notion/route-context'
  )
  return { ...actual, notionRouteContext: mocks.context }
})
vi.mock('@/lib/integrations/notion/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/integrations/notion/client')>('@/lib/integrations/notion/client')
  return {
    ...actual,
    createNotionClient: () => ({ me: mocks.me, searchDataSources: mocks.searchDataSources, getDataSource: mocks.getDataSource }),
  }
})
vi.mock('@/lib/integrations/notion/sync', async () => {
  const actual = await vi.importActual<typeof import('@/lib/integrations/notion/sync')>('@/lib/integrations/notion/sync')
  return { ...actual, runNotionSync: mocks.runNotionSync }
})
vi.mock('@/lib/integrations/crypto', () => ({
  encryptSecret: (plain: string) => `enc(${plain})`,
  decryptSecret: (stored: string) => {
    if (!/^enc\(.*\)$/.test(stored)) throw new Error('Unreadable stored secret.')
    return stored.replace(/^enc\((.*)\)$/, '$1')
  },
  INTEGRATIONS_NOT_CONFIGURED: 'Integrations are not configured on this server.',
}))

import { DELETE, GET } from './route'
import { POST as connect } from './connect/route'
import { PUT as mapping } from './mapping/route'
import { GET as dataSource } from './data-sources/[id]/route'
import { POST as sync, maxDuration } from './sync/route'

const EMPTY = { type: null, date: null, tags: null, link: null }

function store(connection: unknown = null) {
  return {
    getConnection: vi.fn(async () => connection),
    saveSecret: vi.fn(),
    saveSettings: vi.fn(),
    deleteConnection: vi.fn(),
    countSynced: vi.fn(async () => 3),
    deleteAllSynced: vi.fn(),
    markBroken: vi.fn(),
  }
}

const connected = {
  id: 'c1',
  userId: 'u1',
  secretCiphertext: 'enc(ntn_x)',
  settings: { dataSourceId: 'ds1', dataSourceTitle: 'Journal', workspaceName: 'Home', mapping: EMPTY },
  status: 'connected',
  lastSyncedAt: '2026-12-10T20:00:00Z',
  lastError: null,
}

function json(body: unknown) {
  return { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }
}

describe('Notion integration routes', () => {
  let current: ReturnType<typeof store>

  beforeEach(() => {
    current = store()
    mocks.context.mockImplementation(async () => ({ user: { id: 'u1' }, supabase: {}, store: current }))
  })

  it('passes the admin and configuration checks through', async () => {
    mocks.context.mockResolvedValue({ response: Response.json({ error: 'Trusted admin access required.' }, { status: 403 }) })
    expect((await GET()).status).toBe(403)
    mocks.context.mockResolvedValue({ response: Response.json({ error: 'Integrations are not configured on this server.' }, { status: 503 }) })
    expect((await sync(new Request('http://localhost/api/integrations/notion/sync', { method: 'POST' }))).status).toBe(503)
  })

  it('reports no connection, and a connection without its secret', async () => {
    expect(await (await GET()).json()).toMatchObject({ status: 'none', syncedCount: 0 })
    current = store(connected)
    const body = await (await GET()).json()
    expect(body).toMatchObject({ status: 'connected', dataSourceTitle: 'Journal', syncedCount: 3 })
    expect(JSON.stringify(body)).not.toContain('ntn_x')
  })

  it('stores a secret Notion accepts and lists the shared databases', async () => {
    mocks.me.mockResolvedValue({ object: 'user', type: 'bot', bot: { workspace_name: 'Home' } })
    mocks.searchDataSources.mockResolvedValue([{ id: 'ds1', title: 'Journal' }])
    const response = await connect(new Request('http://localhost/api/integrations/notion/connect', json({ secret: ' ntn_x ' })))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ workspaceName: 'Home', dataSources: [{ id: 'ds1', title: 'Journal' }] })
    expect(current.saveSecret).toHaveBeenCalledWith('u1', 'enc(ntn_x)', 'Home')
  })

  it('refuses a secret Notion rejects without storing it', async () => {
    const { NotionApiError } = await import('@/lib/integrations/notion/client')
    mocks.me.mockRejectedValue(new NotionApiError(401, 'unauthorized', 'API token is invalid.'))
    const response = await connect(new Request('http://localhost/api/integrations/notion/connect', json({ secret: 'bad' })))
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'Notion did not accept that secret.' })
    expect(current.saveSecret).not.toHaveBeenCalled()
  })

  it('rejects a mapping to a column of the wrong type', async () => {
    current = store({ ...connected, status: 'setup' })
    mocks.getDataSource.mockResolvedValue([
      { id: 'title', name: 'Name', type: 'title' },
      { id: 'k', name: 'Kind', type: 'select' },
      { id: 'd', name: 'When', type: 'date' },
    ])
    const bad = await mapping(
      new Request('http://localhost/api/integrations/notion/mapping', { ...json({ dataSourceId: 'ds1', mapping: { ...EMPTY, date: 'k' } }), method: 'PUT' })
    )
    expect(bad.status).toBe(400)
    const good = await mapping(
      new Request('http://localhost/api/integrations/notion/mapping', { ...json({ dataSourceId: 'ds1', mapping: { ...EMPTY, type: 'k', date: 'd' } }), method: 'PUT' })
    )
    expect(good.status).toBe(200)
    expect(current.saveSettings).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ dataSourceId: 'ds1', mapping: { ...EMPTY, type: 'k', date: 'd' } }),
      'connected'
    )
  })

  it('forgets the synced pages when the database changes', async () => {
    current = store(connected)
    mocks.getDataSource.mockResolvedValue([{ id: 'title', name: 'Name', type: 'title' }])
    mocks.searchDataSources.mockResolvedValue([{ id: 'ds2', title: 'Other' }])
    await mapping(new Request('http://localhost/api/integrations/notion/mapping', { ...json({ dataSourceId: 'ds2', mapping: EMPTY }), method: 'PUT' }))
    expect(current.deleteAllSynced).toHaveBeenCalledWith('u1')
  })

  it('answers 204 to a sync without a connected connection, and runs one otherwise', async () => {
    expect((await sync(new Request('http://localhost/api/integrations/notion/sync', { method: 'POST' }))).status).toBe(204)
    current = store(connected)
    mocks.runNotionSync.mockResolvedValue({ created: 1, updated: 0, trashed: 0, remaining: 0, error: null })
    const response = await sync(new Request('http://localhost/api/integrations/notion/sync', { method: 'POST' }))
    expect(await response.json()).toEqual({ created: 1, updated: 0, trashed: 0, remaining: 0, error: null })
  })

  it('gives the sync function 60 seconds', () => {
    expect(maxDuration).toBe(60)
  })

  describe('a saved secret that can no longer be decrypted', () => {
    const unreadable = { ...connected, secretCiphertext: 'v1:written:with:another-key' }
    const message = "The saved secret can't be read. Reconnect to continue."

    it('marks the connection broken and answers 409 to a sync, without running it', async () => {
      current = store(unreadable)
      const response = await sync(new Request('http://localhost/api/integrations/notion/sync', { method: 'POST' }))
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ error: message })
      expect(current.markBroken).toHaveBeenCalledWith('u1', message)
      expect(mocks.runNotionSync).not.toHaveBeenCalled()
    })

    it('does the same when the mapping step reads the columns', async () => {
      current = store(unreadable)
      const response = await dataSource(new Request('http://localhost/api/integrations/notion/data-sources/ds1'), {
        params: Promise.resolve({ id: 'ds1' }),
      })
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ error: message })
      expect(current.markBroken).toHaveBeenCalledWith('u1', message)
      expect(mocks.getDataSource).not.toHaveBeenCalled()
    })

    it('does the same when a mapping is saved, leaving the settings alone', async () => {
      current = store(unreadable)
      const response = await mapping(
        new Request('http://localhost/api/integrations/notion/mapping', { ...json({ dataSourceId: 'ds1', mapping: EMPTY }), method: 'PUT' })
      )
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ error: message })
      expect(current.markBroken).toHaveBeenCalledWith('u1', message)
      expect(current.saveSettings).not.toHaveBeenCalled()
    })

    it('still answers 409 when recording the broken state fails', async () => {
      current = store(unreadable)
      current.markBroken.mockRejectedValueOnce(new Error('db down'))
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const response = await sync(new Request('http://localhost/api/integrations/notion/sync', { method: 'POST' }))
      expect(response.status).toBe(409)
      expect(spy).toHaveBeenCalledWith('Notion: could not mark the connection broken', 'db down')
    })
  })

  it('disconnects', async () => {
    current = store(connected)
    expect((await DELETE()).status).toBe(200)
    expect(current.deleteConnection).toHaveBeenCalledWith('u1')
  })
})
