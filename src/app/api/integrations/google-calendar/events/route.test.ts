// @vitest-environment node
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  store: {} as Record<string, ReturnType<typeof vi.fn>>,
  refreshAccessToken: vi.fn(),
  loadBusyEvents: vi.fn(),
  loadProfileTimeZone: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/admin-api', () => ({ authenticatedAdminApi: mocks.admin }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: () => ({}) }))
vi.mock('@/lib/integrations/crypto', () => ({
  encryptSecret: (plain: string) => `enc(${plain})`,
  decryptSecret: (stored: string) => {
    if (!/^enc\(.*\)$/.test(stored)) throw new Error('Unreadable stored secret.')
    return stored.slice(4, -1)
  },
  integrationsConfigured: () => true,
  INTEGRATIONS_NOT_CONFIGURED: 'Integrations are not configured on this server.',
}))
vi.mock('@/lib/integrations/google-calendar/store', () => ({ createCalendarStore: () => mocks.store }))
vi.mock('@/lib/integrations/google-calendar/oauth', async () => {
  const actual = await vi.importActual<typeof import('@/lib/integrations/google-calendar/oauth')>(
    '@/lib/integrations/google-calendar/oauth'
  )
  return { ...actual, refreshAccessToken: mocks.refreshAccessToken }
})
vi.mock('@/lib/integrations/google-calendar/busy', () => ({ loadBusyEvents: mocks.loadBusyEvents }))
vi.mock('@/lib/integrations/google-calendar/plans', () => ({ loadProfileTimeZone: mocks.loadProfileTimeZone }))

import { GoogleApiError } from '@/lib/integrations/google-calendar/client'
import { GoogleOAuthError } from '@/lib/integrations/google-calendar/oauth'
import { GET } from './route'

const APP = 'https://uselifequest.com'
const EXPIRED = 'Google Calendar access expired. Reconnect to continue.'
const connected = {
  id: 'c1',
  userId: 'u1',
  secretCiphertext: 'enc(refresh-1)',
  settings: { calendarId: 'cal', calendarTitle: 'Work' },
  status: 'connected',
  lastSyncedAt: null,
  lastError: null,
}
const day = {
  events: [{ id: 'e1', title: 'Standup', calendarTitle: 'Work', startMinutes: 600, endMinutes: 630 }],
  allDay: [{ id: 'e2', title: 'Holiday' }],
}

const makeStore = (connection: unknown) => ({
  getConnection: vi.fn(async () => connection),
  markBroken: vi.fn(async () => {}),
})
const get = (query: string) => GET(new NextRequest(`${APP}/api/integrations/google-calendar/events${query}`))

beforeEach(() => {
  vi.stubEnv('GOOGLE_CALENDAR_CLIENT_ID', 'client-id')
  vi.stubEnv('GOOGLE_CALENDAR_CLIENT_SECRET', 'client-secret')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', APP)
  mocks.admin.mockResolvedValue({ user: { id: 'u1' }, supabase: {} })
  mocks.store = makeStore(connected)
  mocks.refreshAccessToken.mockResolvedValue('access-1')
  mocks.loadProfileTimeZone.mockResolvedValue('Europe/Berlin')
  mocks.loadBusyEvents.mockResolvedValue(day)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe('GET /api/integrations/google-calendar/events', () => {
  it("returns the day's events in minutes and is not cached", async () => {
    const response = await get('?date=2026-12-12')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(day)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(mocks.loadProfileTimeZone).toHaveBeenCalledWith({}, 'u1')
    expect(mocks.loadBusyEvents).toHaveBeenCalledWith(
      expect.objectContaining({ listEvents: expect.any(Function) }),
      '2026-12-12',
      'Europe/Berlin'
    )
  })

  it('answers 204 while nothing is connected', async () => {
    mocks.store = makeStore(null)
    expect((await get('?date=2026-12-12')).status).toBe(204)
    mocks.store = makeStore({ ...connected, status: 'setup' })
    expect((await get('?date=2026-12-12')).status).toBe(204)
    expect(mocks.loadBusyEvents).not.toHaveBeenCalled()
  })

  it.each(['', '?date=12.12.2026', '?date=2026-02-30'])('answers 400 for the date in "%s"', async (query) => {
    const response = await get(query)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'Give the date as YYYY-MM-DD.' })
  })

  it('answers 409 and marks the connection broken when access expired', async () => {
    mocks.refreshAccessToken.mockRejectedValue(new GoogleOAuthError('invalid_grant', 'Token has been expired or revoked.'))
    const response = await get('?date=2026-12-12')
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: EXPIRED })
    expect(mocks.store.markBroken).toHaveBeenCalledWith('u1', EXPIRED)
  })

  it('answers 409 for a stored token that cannot be read', async () => {
    mocks.store = makeStore({ ...connected, secretCiphertext: 'garbage' })
    const response = await get('?date=2026-12-12')
    expect(response.status).toBe(409)
    expect(mocks.store.markBroken).toHaveBeenCalledWith('u1', "The saved Google access can't be read. Reconnect to continue.")
  })

  it('answers 502 when Google fails otherwise', async () => {
    mocks.loadBusyEvents.mockRejectedValue(new GoogleApiError(500, '', 'Backend error'))
    const response = await get('?date=2026-12-12')
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: 'Google Calendar: Backend error' })
  })

  it('answers 503 when Google Calendar is not configured', async () => {
    vi.stubEnv('GOOGLE_CALENDAR_CLIENT_SECRET', '')
    expect((await get('?date=2026-12-12')).status).toBe(503)
  })
})
