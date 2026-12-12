import 'server-only'

import { createHash, randomBytes } from 'node:crypto'
import type { OAuthConfig } from './config'

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
export const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke'

/** List the calendars, and create, change and delete events. */
export const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
] as const

export const OAUTH_COOKIE = 'lq_gcal_oauth'
export const OAUTH_COOKIE_PATH = '/api/integrations/google-calendar'
export const OAUTH_COOKIE_SECONDS = 600
export const OAUTH_TIMEOUT_MS = 15_000

/** Google's token endpoint said no. `code` is Google's `error` value; the message never contains a token. */
export class GoogleOAuthError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'GoogleOAuthError'
  }
}

export function codeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url')
}

/** A random state for CSRF and a PKCE verifier (43 base64url characters) with its S256 challenge. */
export function createOAuthState(): { state: string; verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url')
  return { state: randomBytes(24).toString('base64url'), verifier, challenge: codeChallenge(verifier) }
}

export function encodeOAuthCookie(value: { state: string; verifier: string }): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url')
}

export function decodeOAuthCookie(raw: string | undefined): { state: string; verifier: string } | null {
  if (!raw) return null
  try {
    const value = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as { state?: unknown; verifier?: unknown }
    if (typeof value.state !== 'string' || typeof value.verifier !== 'string') return null
    return { state: value.state, verifier: value.verifier }
  } catch {
    return null
  }
}

export function buildAuthUrl(config: OAuthConfig, state: string, challenge: string): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: CALENDAR_SCOPES.join(' '),
    access_type: 'offline',
    // Always show consent, so Google returns a refresh token on every connect.
    prompt: 'consent',
    include_granted_scopes: 'false',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  })
  return `${GOOGLE_AUTH_URL}?${params}`
}

type TokenReply = { access_token?: string; refresh_token?: string; scope?: string; error?: string; error_description?: string }

async function tokenRequest(form: Record<string, string>, fetcher: typeof fetch): Promise<TokenReply> {
  const response = await fetcher(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
    cache: 'no-store',
    signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
  })
  const data = (await response.json().catch(() => ({}))) as TokenReply
  if (!response.ok) {
    throw new GoogleOAuthError(data.error ?? 'unknown', `Google refused the request (${data.error ?? response.status}).`)
  }
  return data
}

export async function exchangeCode(
  config: OAuthConfig,
  code: string,
  verifier: string,
  fetcher: typeof fetch = fetch
): Promise<{ refreshToken: string; scopes: string[] }> {
  const data = await tokenRequest(
    {
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: config.redirectUri,
      client_id: config.clientId,
      client_secret: config.clientSecret,
    },
    fetcher
  )
  if (!data.refresh_token) throw new GoogleOAuthError('no_refresh_token', 'Google returned no refresh token.')
  return { refreshToken: data.refresh_token, scopes: (data.scope ?? '').split(' ').filter(Boolean) }
}

export function hasCalendarScopes(scopes: string[]): boolean {
  return CALENDAR_SCOPES.every((scope) => scopes.includes(scope))
}

/** A fresh access token (about an hour). `invalid_grant` means expired or revoked. */
export async function refreshAccessToken(config: OAuthConfig, refreshToken: string, fetcher: typeof fetch = fetch): Promise<string> {
  const data = await tokenRequest(
    { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: config.clientId, client_secret: config.clientSecret },
    fetcher
  )
  if (!data.access_token) throw new GoogleOAuthError('no_access_token', 'Google returned no access token.')
  return data.access_token
}

/** Best effort: the caller decides what a failure means. */
export async function revokeToken(token: string, fetcher: typeof fetch = fetch): Promise<void> {
  const response = await fetcher(GOOGLE_REVOKE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }).toString(),
    cache: 'no-store',
    signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
  })
  if (!response.ok) throw new GoogleOAuthError('revoke_failed', `Google answered ${response.status} to the revoke.`)
}
