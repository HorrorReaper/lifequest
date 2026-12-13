import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))

import { NotionConnectionCard } from './NotionConnectionCard'

const EMPTY = { type: null, date: null, tags: null, link: null }

function view(overrides: Record<string, unknown> = {}) {
  return {
    status: 'none',
    workspaceName: null,
    dataSourceId: null,
    dataSourceTitle: null,
    mapping: EMPTY,
    lastSyncedAt: null,
    lastError: null,
    syncedCount: 0,
    ...overrides,
  }
}

type Handler = (url: string, init?: RequestInit) => { status?: number; body?: unknown }

function mockFetch(handler: Handler) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const { status = 200, body = {} } = handler(url, init)
    return new Response(status === 204 ? null : JSON.stringify(body), { status })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

beforeEach(() => vi.unstubAllGlobals())
afterEach(cleanup)

describe('NotionConnectionCard', () => {
  it('offers to connect when nothing is connected', async () => {
    mockFetch(() => ({ body: view() }))
    render(<NotionConnectionCard />)
    expect(await screen.findByRole('button', { name: 'Connect Notion' })).toBeTruthy()
    expect(screen.getByText('Sends the answers you label as a win, idea or learning to a Notion database.')).toBeTruthy()
  })

  it('says when the server is not configured', async () => {
    mockFetch(() => ({ status: 503, body: { error: 'Integrations are not configured on this server.' } }))
    render(<NotionConnectionCard />)
    expect(await screen.findByText('Integrations are not configured on this server.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Connect Notion' })).toBeNull()
  })

  it('shows a connection with its database, page count and error', async () => {
    mockFetch(() => ({
      body: view({
        status: 'connected',
        workspaceName: 'Home',
        dataSourceId: 'ds1',
        dataSourceTitle: 'Journal',
        mapping: { ...EMPTY, type: 'k' },
        lastSyncedAt: '2026-12-10T20:00:00Z',
        lastError: 'These mapped columns no longer exist or changed type: Type. Edit the mapping.',
        syncedCount: 12,
      }),
    }))
    render(<NotionConnectionCard />)
    expect(await screen.findByText('Home · Journal')).toBeTruthy()
    expect(screen.getByText(/12 pages/)).toBeTruthy()
    expect(screen.getByText('These mapped columns no longer exist or changed type: Type. Edit the mapping.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Edit mapping' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeTruthy()
  })

  it('offers to reconnect a broken connection', async () => {
    mockFetch(() => ({ body: view({ status: 'error', lastError: 'Notion no longer accepts the saved secret. Reconnect to continue.' }) }))
    render(<NotionConnectionCard />)
    expect(await screen.findByRole('button', { name: 'Reconnect' })).toBeTruthy()
  })

  it('connects in three steps and sends everything over', async () => {
    let syncCalls = 0
    const fetchMock = mockFetch((url) => {
      if (url === '/api/integrations/notion/connect') return { body: { workspaceName: 'Home', dataSources: [{ id: 'ds1', title: 'Journal' }] } }
      if (url === '/api/integrations/notion/data-sources/ds1') {
        return {
          body: {
            properties: [
              { id: 'title', name: 'Name', type: 'title' },
              { id: 'k', name: 'Type', type: 'select' },
              { id: 'd', name: 'Date', type: 'date' },
            ],
          },
        }
      }
      if (url === '/api/integrations/notion/mapping') return { body: { ok: true } }
      if (url === '/api/integrations/notion/sync') {
        syncCalls++
        return { body: { created: 25, updated: 0, trashed: 0, remaining: syncCalls === 1 ? 4 : 0, error: null } }
      }
      return { body: view() }
    })

    render(<NotionConnectionCard />)
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Notion' }))
    fireEvent.change(screen.getByLabelText('Integration secret'), { target: { value: 'ntn_x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Journal' }))

    // Columns with a matching name are preselected.
    const typeSelect = (await screen.findByLabelText('Type')) as HTMLSelectElement
    expect(typeSelect.value).toBe('k')
    expect((screen.getByLabelText('Date') as HTMLSelectElement).value).toBe('d')
    expect(screen.getByText(/The title goes to “Name”/)).toBeTruthy()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save and sync' }))
    })
    await waitFor(() => expect(syncCalls).toBe(2))
    // The dialog closes and the layout is re-rendered, which switches the after-save sync on.
    await waitFor(() => expect(screen.queryByText('Match the columns')).toBeNull())
    expect(refresh).toHaveBeenCalled()
    const mappingCall = fetchMock.mock.calls.find(([url]) => url === '/api/integrations/notion/mapping')
    expect(JSON.parse((mappingCall?.[1] as RequestInit).body as string)).toEqual({
      dataSourceId: 'ds1',
      mapping: { type: 'k', date: 'd', tags: null, link: null },
    })
  })

  const connectedView = view({
    status: 'connected',
    workspaceName: 'Home',
    dataSourceId: 'ds1',
    dataSourceTitle: 'Journal',
    mapping: { type: 'k', date: 'gone', tags: null, link: null },
    syncedCount: 3,
  })
  const columns = [
    { id: 'title', name: 'Name', type: 'title' },
    { id: 'k', name: 'Type', type: 'select' },
    { id: 'd', name: 'Date', type: 'date' },
    { id: 't', name: 'Tags', type: 'multi_select' },
  ]

  it('keeps "Don\'t send" when editing the mapping, even with a column of that name', async () => {
    mockFetch((url) => {
      if (url === '/api/integrations/notion/data-sources/ds1') return { body: { properties: columns } }
      return { body: connectedView }
    })
    render(<NotionConnectionCard />)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit mapping' }))

    await waitFor(() => expect((screen.getByLabelText('Type') as HTMLSelectElement).value).toBe('k'))
    // tags was saved as "Don't send"; a column named "Tags" does not change that.
    expect((screen.getByLabelText('Tags') as HTMLSelectElement).value).toBe('')
    // The saved date column is gone, so it is dropped, not replaced by the "Date" column.
    expect((screen.getByLabelText('Date') as HTMLSelectElement).value).toBe('')
  })

  it('cannot save while the columns could not be loaded', async () => {
    mockFetch((url) => {
      if (url === '/api/integrations/notion/data-sources/ds1') return { status: 502, body: { error: 'Notion: down' } }
      return { body: connectedView }
    })
    render(<NotionConnectionCard />)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit mapping' }))
    expect(await screen.findByText('Notion: down')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Save and sync' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('stops the sync loop on a 204 instead of asking again', async () => {
    let syncCalls = 0
    mockFetch((url) => {
      if (url === '/api/integrations/notion/data-sources/ds1') return { body: { properties: columns } }
      if (url === '/api/integrations/notion/mapping') return { body: { ok: true } }
      if (url === '/api/integrations/notion/sync') {
        syncCalls++
        return { status: 204 }
      }
      return { body: connectedView }
    })
    render(<NotionConnectionCard />)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit mapping' }))
    await waitFor(() => expect((screen.getByLabelText('Type') as HTMLSelectElement).value).toBe('k'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save and sync' }))
    })
    await waitFor(() => expect(screen.queryByText('Match the columns')).toBeNull())
    expect(syncCalls).toBe(1)
  })

  it('re-renders the layout after disconnecting', async () => {
    const fetchMock = mockFetch(() => ({ body: connectedView }))
    vi.stubGlobal('confirm', () => true)
    render(<NotionConnectionCard />)
    const disconnect = await screen.findByRole('button', { name: 'Disconnect' })
    await act(async () => {
      fireEvent.click(disconnect)
    })
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(fetchMock).toHaveBeenCalledWith('/api/integrations/notion', { method: 'DELETE' })
  })

  it('says so when disconnecting fails', async () => {
    mockFetch((_url, init) => (init?.method === 'DELETE' ? { status: 500 } : { body: connectedView }))
    vi.stubGlobal('confirm', () => true)
    render(<NotionConnectionCard />)
    const disconnect = await screen.findByRole('button', { name: 'Disconnect' })
    await act(async () => {
      fireEvent.click(disconnect)
    })
    expect(await screen.findByText('Could not disconnect Notion. Try again.')).toBeTruthy()
  })
})
