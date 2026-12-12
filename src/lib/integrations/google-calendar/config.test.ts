// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { googleCalendarConfigured, oauthConfig } from './config'

function setAll() {
  vi.stubEnv('GOOGLE_CALENDAR_CLIENT_ID', 'client-id')
  vi.stubEnv('GOOGLE_CALENDAR_CLIENT_SECRET', 'client-secret')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://uselifequest.com/')
  vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', randomBytes(32).toString('base64'))
}

describe('Google Calendar configuration', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('builds the redirect URI from the app URL, without a double slash', () => {
    setAll()
    expect(oauthConfig()).toEqual({
      clientId: 'client-id',
      clientSecret: 'client-secret',
      appUrl: 'https://uselifequest.com',
      redirectUri: 'https://uselifequest.com/api/integrations/google-calendar/callback',
    })
    expect(googleCalendarConfigured()).toBe(true)
  })

  it.each(['GOOGLE_CALENDAR_CLIENT_ID', 'GOOGLE_CALENDAR_CLIENT_SECRET', 'NEXT_PUBLIC_APP_URL', 'INTEGRATIONS_ENCRYPTION_KEY'])(
    'is not configured without %s',
    (name) => {
      setAll()
      vi.stubEnv(name, '')
      expect(googleCalendarConfigured()).toBe(false)
    }
  )
})
