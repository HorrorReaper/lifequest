// @vitest-environment node
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  service: vi.fn(),
  store: {} as Record<string, ReturnType<typeof vi.fn>>,
  exchangeCode: vi.fn(),
  refreshAccessToken: vi.fn(),
  revokeToken: vi.fn(),
  listCalendars: vi.fn(),
  runCalendarSync: vi.fn(),
  loadProfileTimeZone: vi.fn(),
  loadUpcomingPlans: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/admin-api', () => ({ authenticatedAdminApi: mocks.admin }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: mocks.service }))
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
  return { ...actual, exchangeCode: mocks.exchangeCode, refreshAccessToken: mocks.refreshAccessToken, revokeToken: mocks.revokeToken }
})
vi.mock('@/lib/integrations/google-calendar/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/integrations/google-calendar/client')>(
    '@/lib/integrations/google-calendar/client'
  )
  return { ...actual, createCalendarClient: () => ({ listCalendars: mocks.listCalendars }) }
})
vi.mock('@/lib/integrations/google-calendar/plans', () => ({
  loadProfileTimeZone: mocks.loadProfileTimeZone,
  loadUpcomingPlans: mocks.loadUpcomingPlans,
}))
vi.mock('@/lib/integrations/google-calendar/sync', async () => {
  const actual = await vi.importActual<typeof import('@/lib/integrations/google-calendar/sync')>(
    '@/lib/integrations/google-calendar/sync'
  )
  return { ...actual, runCalendarSync: mocks.runCalendarSync }
})

import { GoogleApiError } from '@/lib/integrations/google-calendar/client'
import { GoogleOAuthError, OAUTH_COOKIE, encodeOAuthCookie } from '@/lib/integrations/google-calendar/oauth'
import { DELETE, GET } from './route'
import { GET as connect } from './connect/route'
import { GET as callback } from './callback/route'
import { GET as calendars } from './calendars/route'
import { PUT as chooseCalendar } from './calendar/route'
import { POST as sync, maxDuration } from './sync/route'

const APP = 'https://uselifequest.com'
const SETTINGS = `${APP}/settings`
const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
]

function makeStore(connection: unknown = null) {
  return {
    getConnection: vi.fn(async () => connection),
    saveSecret: vi.fn(async () => {}),
    saveSettings: vi.fn(async () => {}),
    deleteConnection: vi.fn(async () => {}),
    markBroken: vi.fn(async () => {}),
    countSynced: vi.fn(async () => 7),
  }
}

const connected = {
  id: 'c1',
  userId: 'u1',
  secretCiphertext: 'enc(refresh-1)',
  settings: { calendarId: 'cal', calendarTitle: 'Work' },
  status: 'connected',
  lastSyncedAt: '2026-12-11T08:00:00Z',
  lastError: null,
}

function callbackRequest(query: string, cookie?: string) {
  return new NextRequest(`${APP}/api/integrations/google-calendar/callback?${query}`, {
    headers: cookie ? { cookie: `${OAUTH_COOKIE}=${cookie}` } : {},
  })
}

const connectRequest = () => new NextRequest(`${APP}/api/integrations/google-calendar/connect`)
const put = (body: unknown) =>
  new Request(`${APP}/api/integrations/google-calendar/calendar`, { method: 'PUT', body: JSON.stringify(body) })

beforeEach(() => {
  vi.stubEnv('GOOGLE_CALENDAR_CLIENT_ID', 'client-id')
  vi.stubEnv('GOOGLE_CALENDAR_CLIENT_SECRET', 'client-secret')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', APP)
  mocks.admin.mockResolvedValue({ user: { id: 'u1' }, supabase: {} })
  mocks.service.mockReturnValue({})
  mocks.store = makeStore()
  mocks.refreshAccessToken.mockResolvedValue('access-1')
  mocks.revokeToken.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe('shared checks', () => {
  it('answers 503 when Google Calendar is not configured', async () => {
    vi.stubEnv('GOOGLE_CALENDAR_CLIENT_SECRET', '')
    const response = await GET()
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'Google Calendar is not configured on this server.' })
  })

  it('passes the admin check response through', async () => {
    mocks.admin.mockResolvedValue({ response: Response.json({ error: 'Trusted admin access required.' }, { status: 403 }) })
    expect((await GET()).status).toBe(403)
    expect((await sync()).status).toBe(403)
  })
})

describe('GET and DELETE /api/integrations/google-calendar', () => {
  it('returns the view and never the token', async () => {
    mocks.store = makeStore(connected)
    const response = await GET()
    const body = await response.json()
    expect(body).toEqual({
      status: 'connected',
      calendarId: 'cal',
      calendarTitle: 'Work',
      lastSyncedAt: '2026-12-11T08:00:00Z',
      lastError: null,
      syncedCount: 7,
    })
    expect(JSON.stringify(body)).not.toContain('refresh-1')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  })

  it('returns status none without a connection', async () => {
    expect(await (await GET()).json()).toMatchObject({ status: 'none', syncedCount: 0 })
  })

  it('revokes the token, best effort, and deletes the connection', async () => {
    mocks.store = makeStore(connected)
    mocks.revokeToken.mockRejectedValueOnce(new GoogleOAuthError('revoke_failed', 'no'))
    const response = await DELETE()
    expect(await response.json()).toEqual({ ok: true })
    expect(mocks.revokeToken).toHaveBeenCalledWith('refresh-1')
    expect(mocks.store.deleteConnection).toHaveBeenCalledWith('u1')
  })
})

describe('GET /connect', () => {
  it('sets the state cookie and redirects to Google', async () => {
    const response = await connect(connectRequest())
    expect(response.status).toBe(303)
    const location = new URL(response.headers.get('location') ?? '')
    expect(`${location.origin}${location.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    const cookie = response.cookies.get(OAUTH_COOKIE)
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/api/integrations/google-calendar', maxAge: 600 })
    const stored = JSON.parse(Buffer.from(cookie?.value ?? '', 'base64url').toString('utf8'))
    expect(location.searchParams.get('state')).toBe(stored.state)
  })

  it('redirects to Settings instead of answering JSON', async () => {
    mocks.admin.mockResolvedValue({ response: Response.json({ error: 'Authentication required.' }, { status: 401 }) })
    expect((await connect(connectRequest())).headers.get('location')).toBe(`${SETTINGS}?google-calendar=error&reason=forbidden`)

    mocks.admin.mockResolvedValue({ user: { id: 'u1' }, supabase: {} })
    vi.stubEnv('GOOGLE_CALENDAR_CLIENT_ID', '')
    const response = await connect(connectRequest())
    expect(response.headers.get('location')).toBe(`${SETTINGS}?google-calendar=error&reason=config`)
    expect(response.cookies.get(OAUTH_COOKIE)).toBeUndefined()
  })
})

describe('GET /callback', () => {
  const cookie = encodeOAuthCookie({ state: 'state-1', verifier: 'verifier-1' })

  it('rejects a missing or different state and clears the cookie', async () => {
    for (const request of [callbackRequest('state=state-1&code=c'), callbackRequest('state=other&code=c', cookie)]) {
      const response = await callback(request)
      expect(response.headers.get('location')).toBe(`${SETTINGS}?google-calendar=error&reason=state`)
      expect(response.cookies.get(OAUTH_COOKIE)).toMatchObject({ value: '', maxAge: 0 })
    }
    expect(mocks.exchangeCode).not.toHaveBeenCalled()
  })

  it('reports access cancelled at Google', async () => {
    const response = await callback(callbackRequest('state=state-1&error=access_denied', cookie))
    expect(response.headers.get('location')).toBe(`${SETTINGS}?google-calendar=error&reason=denied`)
  })

  it('reports a refused code exchange', async () => {
    mocks.exchangeCode.mockRejectedValueOnce(new GoogleOAuthError('invalid_grant', 'Google refused the request (invalid_grant).'))
    const response = await callback(callbackRequest('state=state-1&code=c', cookie))
    expect(response.headers.get('location')).toBe(`${SETTINGS}?google-calendar=error&reason=exchange`)
  })

  it('revokes and stores nothing when a scope was not granted', async () => {
    mocks.exchangeCode.mockResolvedValueOnce({ refreshToken: 'refresh-new', scopes: [CALENDAR_SCOPES[1]] })
    const response = await callback(callbackRequest('state=state-1&code=c', cookie))
    expect(response.headers.get('location')).toBe(`${SETTINGS}?google-calendar=error&reason=scopes`)
    expect(mocks.revokeToken).toHaveBeenCalledWith('refresh-new')
    expect(mocks.store.saveSecret).not.toHaveBeenCalled()
  })

  it('stores the refresh token encrypted, keeps the chosen calendar, and redirects', async () => {
    mocks.store = makeStore(connected)
    mocks.exchangeCode.mockResolvedValueOnce({ refreshToken: 'refresh-new', scopes: CALENDAR_SCOPES })
    const response = await callback(callbackRequest('state=state-1&code=code-1', cookie))
    expect(mocks.exchangeCode).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'client-id' }), 'code-1', 'verifier-1')
    expect(mocks.store.saveSecret).toHaveBeenCalledWith('u1', 'enc(refresh-new)', { calendarId: 'cal', calendarTitle: 'Work' })
    const location = response.headers.get('location') ?? ''
    expect(location).toBe(`${SETTINGS}?google-calendar=connected`)
    expect(location).not.toContain('refresh')
    expect(response.cookies.get(OAUTH_COOKIE)).toMatchObject({ value: '', maxAge: 0 })
  })

  it('reports a failed save as failed', async () => {
    mocks.store.saveSecret.mockRejectedValueOnce(new Error('db down'))
    mocks.exchangeCode.mockResolvedValueOnce({ refreshToken: 'refresh-new', scopes: CALENDAR_SCOPES })
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const response = await callback(callbackRequest('state=state-1&code=c', cookie))
    expect(response.headers.get('location')).toBe(`${SETTINGS}?google-calendar=error&reason=failed`)
    expect(spy).toHaveBeenCalledWith('Google Calendar: could not store the connection', 'db down')
    spy.mockRestore()
  })
})

describe('GET /calendars and PUT /calendar', () => {
  it('answers 409 without a connection', async () => {
    expect((await calendars()).status).toBe(409)
    expect((await chooseCalendar(put({ calendarId: 'cal' }))).status).toBe(409)
  })

  it('lists the writable calendars, primary first', async () => {
    mocks.store = makeStore(connected)
    mocks.listCalendars.mockResolvedValueOnce([
      { id: 'b', summary: 'Team', accessRole: 'writer' },
      { id: 'me@example.com', summary: 'me@example.com', summaryOverride: 'Personal', primary: true, accessRole: 'owner' },
    ])
    expect(await (await calendars()).json()).toEqual({
      calendars: [
        { id: 'me@example.com', title: 'Personal', primary: true },
        { id: 'b', title: 'Team', primary: false },
      ],
    })
    expect(mocks.refreshAccessToken).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'client-id' }), 'refresh-1')
    expect(mocks.listCalendars).toHaveBeenCalledWith('writer')
  })

  it('marks the connection broken when the token cannot be read', async () => {
    mocks.store = makeStore({ ...connected, secretCiphertext: 'garbage' })
    const response = await calendars()
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: "The saved Google access can't be read. Reconnect to continue." })
    expect(mocks.store.markBroken).toHaveBeenCalledWith('u1', "The saved Google access can't be read. Reconnect to continue.")
  })

  it('marks the connection broken when Google no longer accepts it', async () => {
    mocks.store = makeStore(connected)
    mocks.refreshAccessToken.mockRejectedValueOnce(new GoogleOAuthError('invalid_grant', 'Google refused the request (invalid_grant).'))
    const response = await calendars()
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'Google Calendar access expired. Reconnect to continue.' })
    expect(mocks.store.markBroken).toHaveBeenCalledWith('u1', 'Google Calendar access expired. Reconnect to continue.')
  })

  it('answers 502 for another Google failure', async () => {
    mocks.store = makeStore(connected)
    mocks.listCalendars.mockRejectedValueOnce(new GoogleApiError(500, '', 'Backend Error'))
    const response = await calendars()
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: 'Google Calendar: Backend Error' })
  })

  it('saves only a writable calendar', async () => {
    mocks.store = makeStore({ ...connected, status: 'setup', settings: { calendarId: null, calendarTitle: null } })
    mocks.listCalendars.mockResolvedValue([{ id: 'b', summary: 'Team', accessRole: 'writer' }])
    const refused = await chooseCalendar(put({ calendarId: 'someone-else' }))
    expect(refused.status).toBe(400)
    expect(await refused.json()).toEqual({ error: 'Choose one of your calendars.' })
    expect((await chooseCalendar(put({}))).status).toBe(400)

    const saved = await chooseCalendar(put({ calendarId: 'b' }))
    expect(await saved.json()).toEqual({ ok: true, calendarId: 'b', calendarTitle: 'Team' })
    expect(mocks.store.saveSettings).toHaveBeenCalledWith('u1', { calendarId: 'b', calendarTitle: 'Team' }, 'connected')
  })
})

describe('POST /sync', () => {
  it('allows 60 seconds', () => {
    expect(maxDuration).toBe(60)
  })

  it('answers 204 when not connected', async () => {
    mocks.store = makeStore({ ...connected, status: 'setup' })
    expect((await sync()).status).toBe(204)
    expect(mocks.runCalendarSync).not.toHaveBeenCalled()
  })

  it('runs one reconcile with a fresh access token', async () => {
    mocks.store = makeStore(connected)
    const result = { created: 1, updated: 0, deleted: 0, remaining: 0, error: null }
    mocks.runCalendarSync.mockResolvedValueOnce(result)
    const response = await sync()
    expect(await response.json()).toEqual(result)
    const deps = mocks.runCalendarSync.mock.calls[0][0]
    expect(deps).toMatchObject({ userId: 'u1', connection: connected, appUrl: APP })
    expect(await deps.getAccessToken()).toBe('access-1')
    expect(mocks.refreshAccessToken).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'client-id' }), 'refresh-1')
  })

  it('loads the plans from today in the profile timezone, not in UTC', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      // 20:00 UTC on the 11th is already the 12th in Auckland (UTC+13 in December).
      vi.setSystemTime(new Date('2026-12-11T20:00:00Z'))
      mocks.store = makeStore(connected)
      mocks.loadProfileTimeZone.mockResolvedValueOnce('Pacific/Auckland')
      const plans = [{ planDate: '2026-12-12', blocks: [] }]
      mocks.loadUpcomingPlans.mockResolvedValueOnce(plans)
      mocks.runCalendarSync.mockResolvedValueOnce({ created: 0, updated: 0, deleted: 0, remaining: 0, error: null })
      const supabase = { marker: 'user-session' }
      mocks.admin.mockResolvedValue({ user: { id: 'u1' }, supabase })

      await sync()
      const deps = mocks.runCalendarSync.mock.calls[0][0]
      expect(await deps.loadPlans()).toEqual({ timeZone: 'Pacific/Auckland', today: '2026-12-12', plans })
      expect(mocks.loadProfileTimeZone).toHaveBeenCalledWith(supabase, 'u1')
      expect(mocks.loadUpcomingPlans).toHaveBeenCalledWith(supabase, 'u1', '2026-12-12')
    } finally {
      vi.useRealTimers()
    }
  })

  it('answers 409 when the token cannot be read', async () => {
    mocks.store = makeStore({ ...connected, secretCiphertext: 'garbage' })
    expect((await sync()).status).toBe(409)
    expect(mocks.runCalendarSync).not.toHaveBeenCalled()
  })
})
