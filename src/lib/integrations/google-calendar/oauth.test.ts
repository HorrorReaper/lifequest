// @vitest-environment node
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import {
  CALENDAR_SCOPES,
  GoogleOAuthError,
  buildAuthUrl,
  codeChallenge,
  createOAuthState,
  decodeOAuthCookie,
  encodeOAuthCookie,
  exchangeCode,
  hasCalendarScopes,
  refreshAccessToken,
  revokeToken,
} from './oauth'

const config = {
  clientId: 'client-id',
  clientSecret: 'client-secret',
  appUrl: 'https://uselifequest.com',
  redirectUri: 'https://uselifequest.com/api/integrations/google-calendar/callback',
}

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

describe('Google OAuth', () => {
  it('makes a fresh state and an S256 challenge that matches its verifier', () => {
    const a = createOAuthState()
    const b = createOAuthState()
    expect(a.state).not.toBe(b.state)
    expect(a.verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/)
    expect(a.challenge).toBe(createHash('sha256').update(a.verifier).digest('base64url'))
    expect(codeChallenge(a.verifier)).toBe(a.challenge)
  })

  it('round-trips the cookie and rejects anything else', () => {
    const value = encodeOAuthCookie({ state: 's1', verifier: 'v1' })
    expect(decodeOAuthCookie(value)).toEqual({ state: 's1', verifier: 'v1' })
    expect(decodeOAuthCookie(undefined)).toBeNull()
    expect(decodeOAuthCookie('not-base64-json')).toBeNull()
    expect(decodeOAuthCookie(Buffer.from('{"state":1}').toString('base64url'))).toBeNull()
  })

  it('builds the consent URL with offline access, both scopes and PKCE', () => {
    const url = new URL(buildAuthUrl(config, 'state-1', 'challenge-1'))
    expect(`${url.origin}${url.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'client-id',
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: CALENDAR_SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'false',
      state: 'state-1',
      code_challenge: 'challenge-1',
      code_challenge_method: 'S256',
    })
  })

  it('exchanges the code for a refresh token and the granted scopes', async () => {
    const fetcher = vi.fn(async () => reply(200, { access_token: 'a', refresh_token: 'r', scope: CALENDAR_SCOPES.join(' ') }))
    const result = await exchangeCode(config, 'code-1', 'verifier-1', fetcher as unknown as typeof fetch)
    expect(result).toEqual({ refreshToken: 'r', scopes: [...CALENDAR_SCOPES] })
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://oauth2.googleapis.com/token')
    expect(Object.fromEntries(new URLSearchParams(init.body as string))).toEqual({
      grant_type: 'authorization_code',
      code: 'code-1',
      code_verifier: 'verifier-1',
      redirect_uri: config.redirectUri,
      client_id: 'client-id',
      client_secret: 'client-secret',
    })
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('fails the exchange without a refresh token, or when Google refuses', async () => {
    const noRefresh = vi.fn(async () => reply(200, { access_token: 'a', scope: '' }))
    await expect(exchangeCode(config, 'c', 'v', noRefresh as unknown as typeof fetch)).rejects.toMatchObject({ code: 'no_refresh_token' })
    const refused = vi.fn(async () => reply(400, { error: 'invalid_grant', error_description: 'Bad Request' }))
    const error = await exchangeCode(config, 'c', 'v', refused as unknown as typeof fetch).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(GoogleOAuthError)
    expect((error as GoogleOAuthError).code).toBe('invalid_grant')
  })

  it('needs both scopes', () => {
    expect(hasCalendarScopes([...CALENDAR_SCOPES, 'openid'])).toBe(true)
    expect(hasCalendarScopes([CALENDAR_SCOPES[1]])).toBe(false)
  })

  it('refreshes an access token, and reports invalid_grant by its code', async () => {
    const ok = vi.fn(async () => reply(200, { access_token: 'fresh', expires_in: 3599 }))
    expect(await refreshAccessToken(config, 'r', ok as unknown as typeof fetch)).toBe('fresh')
    const body = Object.fromEntries(new URLSearchParams((ok.mock.calls[0] as unknown as [string, RequestInit])[1].body as string))
    expect(body).toEqual({ grant_type: 'refresh_token', refresh_token: 'r', client_id: 'client-id', client_secret: 'client-secret' })

    const expired = vi.fn(async () => reply(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }))
    await expect(refreshAccessToken(config, 'r', expired as unknown as typeof fetch)).rejects.toMatchObject({ code: 'invalid_grant' })
  })

  it('never puts the token in an error message', async () => {
    // Google's answer echoes the token, so the test fails if its description ever reaches the message.
    const refused = vi.fn(async () =>
      reply(400, { error: 'invalid_grant', error_description: 'Token secret-refresh-token has been expired or revoked.' })
    )
    const error = (await refreshAccessToken(config, 'secret-refresh-token', refused as unknown as typeof fetch).catch((e: unknown) => e)) as Error
    expect(error).toMatchObject({ code: 'invalid_grant' })
    expect(error.message).not.toContain('secret-refresh-token')
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain('secret-refresh-token')
  })

  it('revokes with the token in the form body', async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 200 }))
    await revokeToken('r', fetcher as unknown as typeof fetch)
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://oauth2.googleapis.com/revoke')
    expect(init.body).toBe('token=r')
  })
})
