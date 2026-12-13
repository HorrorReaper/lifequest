import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { router } = vi.hoisted(() => ({ router: { refresh: vi.fn(), replace: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

import { GoogleCalendarCard } from './GoogleCalendarCard'

function view(overrides: Record<string, unknown> = {}) {
  return {
    status: 'none',
    calendarId: null,
    calendarTitle: null,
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

const CALENDARS = {
  calendars: [
    { id: 'me@example.com', title: 'Personal', primary: true },
    { id: 'team', title: 'Team', primary: false },
  ],
}

beforeEach(() => {
  vi.unstubAllGlobals()
  router.refresh.mockReset()
  router.replace.mockReset()
  window.history.replaceState({}, '', '/settings')
})
afterEach(cleanup)

describe('GoogleCalendarCard', () => {
  it('links to the Google sign-in when nothing is connected', async () => {
    mockFetch(() => ({ body: view() }))
    render(<GoogleCalendarCard />)
    const link = await screen.findByRole('link', { name: 'Connect Google Calendar' })
    expect(link.getAttribute('href')).toBe('/api/integrations/google-calendar/connect')
  })

  it('says when the server is not configured', async () => {
    mockFetch(() => ({ status: 503, body: { error: 'Google Calendar is not configured on this server.' } }))
    render(<GoogleCalendarCard />)
    expect(await screen.findByText('Google Calendar is not configured on this server.')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Connect Google Calendar' })).toBeNull()
  })

  it('shows a connection with its calendar and block count', async () => {
    mockFetch(() => ({ body: view({ status: 'connected', calendarId: 'team', calendarTitle: 'Team', syncedCount: 12, lastSyncedAt: '2026-12-11T08:00:00Z' }) }))
    render(<GoogleCalendarCard />)
    expect(await screen.findByText('Team')).toBeTruthy()
    expect(screen.getByText(/12 blocks/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Change calendar' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeTruthy()
  })

  it('offers Reconnect after the access expired', async () => {
    mockFetch(() => ({ body: view({ status: 'error', calendarTitle: 'Team', lastError: 'Google Calendar access expired. Reconnect to continue.' }) }))
    render(<GoogleCalendarCard />)
    expect(await screen.findByText('Google Calendar access expired. Reconnect to continue.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Reconnect' }).getAttribute('href')).toBe('/api/integrations/google-calendar/connect')
  })

  it('shows why connecting failed and cleans the address', async () => {
    window.history.replaceState({}, '', '/settings?google-calendar=error&reason=denied')
    mockFetch(() => ({ body: view() }))
    render(<GoogleCalendarCard />)
    expect(await screen.findByText('Google Calendar was not connected: access was cancelled at Google.')).toBeTruthy()
    expect(router.replace).toHaveBeenCalledWith('/settings', { scroll: false })
  })

  it('opens the picker after connecting, saves and syncs until nothing is left', async () => {
    window.history.replaceState({}, '', '/settings?google-calendar=connected')
    let syncs = 0
    const fetchMock = mockFetch((url, init) => {
      if (url === '/api/integrations/google-calendar') return { body: view({ status: 'setup' }) }
      if (url.endsWith('/calendars')) return { body: CALENDARS }
      if (url.endsWith('/calendar')) return { body: { ok: true, calendarId: 'team', calendarTitle: 'Team' } }
      if (url.endsWith('/sync') && init?.method === 'POST') {
        syncs++
        return { body: { created: 50, updated: 0, deleted: 0, remaining: syncs === 1 ? 7 : 0, error: null } }
      }
      return { status: 404 }
    })
    render(<GoogleCalendarCard />)

    expect(await screen.findByRole('dialog')).toBeTruthy()
    const personal = (await screen.findByRole('radio', { name: /Personal/ })) as HTMLInputElement
    expect(personal.checked).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: /Team/ }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save and sync' }))
    })

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const put = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/calendar'))
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({ calendarId: 'team' })
    expect(syncs).toBe(2)
    expect(router.refresh).toHaveBeenCalled()
  })

  it('shows a sync error in the picker and keeps it open', async () => {
    mockFetch((url, init) => {
      if (url === '/api/integrations/google-calendar') return { body: view({ status: 'setup' }) }
      if (url.endsWith('/calendars')) return { body: CALENDARS }
      if (url.endsWith('/calendar')) return { body: { ok: true } }
      if (url.endsWith('/sync') && init?.method === 'POST') return { body: { remaining: 0, error: 'Google Calendar: Forbidden' } }
      return { status: 404 }
    })
    render(<GoogleCalendarCard />)
    fireEvent.click(await screen.findByRole('button', { name: 'Choose a calendar' }))
    await screen.findByRole('radio', { name: /Personal/ })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save and sync' }))
    })
    expect(await screen.findByText('Google Calendar: Forbidden')).toBeTruthy()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('disconnects after a confirmation and refreshes the layout', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const fetchMock = mockFetch((_url, init) =>
      init?.method === 'DELETE' ? { body: { ok: true } } : { body: view({ status: 'connected', calendarTitle: 'Team' }) }
    )
    render(<GoogleCalendarCard />)
    const disconnect = await screen.findByRole('button', { name: 'Disconnect' })
    await act(async () => {
      fireEvent.click(disconnect)
    })
    expect(fetchMock).toHaveBeenCalledWith('/api/integrations/google-calendar', { method: 'DELETE' })
    expect(router.refresh).toHaveBeenCalled()
  })

  it('offers Disconnect next to "Choose a calendar" before a calendar is chosen', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const fetchMock = mockFetch((_url, init) =>
      init?.method === 'DELETE' ? { body: { ok: true } } : { body: view({ status: 'setup' }) }
    )
    render(<GoogleCalendarCard />)
    expect(await screen.findByRole('button', { name: 'Choose a calendar' })).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }))
    })
    expect(fetchMock).toHaveBeenCalledWith('/api/integrations/google-calendar', { method: 'DELETE' })
    expect(router.refresh).toHaveBeenCalled()
  })

  it('says so when disconnecting fails and still refreshes the view', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const fetchMock = mockFetch((_url, init) =>
      init?.method === 'DELETE' ? { status: 500, body: {} } : { body: view({ status: 'connected', calendarTitle: 'Team' }) }
    )
    render(<GoogleCalendarCard />)
    const disconnect = await screen.findByRole('button', { name: 'Disconnect' })
    await act(async () => {
      fireEvent.click(disconnect)
    })
    expect(await screen.findByText('Could not disconnect Google Calendar. Try again.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeTruthy()
    expect(router.refresh).toHaveBeenCalled()
    const statusLoads = fetchMock.mock.calls.filter(([url, init]) => url === '/api/integrations/google-calendar' && !init?.method)
    expect(statusLoads.length).toBeGreaterThanOrEqual(2)
  })

  it('says so when the disconnect request cannot be sent', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') throw new TypeError('Failed to fetch')
      return new Response(JSON.stringify(view({ status: 'connected', calendarTitle: 'Team' })), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<GoogleCalendarCard />)
    const disconnect = await screen.findByRole('button', { name: 'Disconnect' })
    await act(async () => {
      fireEvent.click(disconnect)
    })
    expect(await screen.findByText('Could not disconnect Google Calendar. Try again.')).toBeTruthy()
  })
})
