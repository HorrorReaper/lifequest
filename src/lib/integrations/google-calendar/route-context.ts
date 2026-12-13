import 'server-only'

import { NextResponse } from 'next/server'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { authenticatedAdminApi } from '@/lib/admin-api'
import { integrationJson } from '@/lib/integrations/http'
import { readStoredSecret } from '@/lib/integrations/secret'
import { createServiceClient } from '@/lib/supabase/service'
import { createCalendarClient, type CalendarClient, type CalendarListEntry } from './client'
import { GOOGLE_CALENDAR_NOT_CONFIGURED, googleCalendarConfigured, oauthConfig, type OAuthConfig } from './config'
import { OAUTH_COOKIE_PATH, refreshAccessToken } from './oauth'
import { createCalendarStore, type CalendarConnectionRow, type CalendarStore } from './store'
import { ACCESS_EXPIRED, accessLost, describeCalendarError } from './sync'
import type { CalendarSummary, ConnectReason } from './types'

export const calendarJson = integrationJson

export const TOKEN_UNREADABLE = "The saved Google access can't be read. Reconnect to continue."
export const NOT_CONNECTED = 'Connect Google Calendar first.'
export const CHOOSE_CALENDAR = 'Choose one of your calendars.'

export type CalendarRouteContext = { user: User; supabase: SupabaseClient; store: CalendarStore; config: OAuthConfig }

/** The trusted admin, their session client, the store and the OAuth client, or the response to send. */
export async function calendarRouteContext(): Promise<
  ({ response: Response } & { [K in keyof CalendarRouteContext]?: never }) | ({ response?: never } & CalendarRouteContext)
> {
  const auth = await authenticatedAdminApi()
  if (auth.response) return { response: auth.response }
  const config = oauthConfig()
  const db = config && googleCalendarConfigured() ? createServiceClient() : null
  if (!config || !db) return { response: calendarJson({ error: GOOGLE_CALENDAR_NOT_CONFIGURED }, 503) }
  return { user: auth.user, supabase: auth.supabase, store: createCalendarStore(db), config }
}

/** See readStoredSecret: decrypt the refresh token, or mark the connection broken and answer 409. */
export function readCalendarToken(store: CalendarStore, connection: CalendarConnectionRow) {
  return readStoredSecret(connection, (userId, message) => store.markBroken(userId, message), TOKEN_UNREADABLE, 'Google Calendar')
}

/** 409 (and the connection marked broken) when Google no longer accepts the access; 502 otherwise. */
export async function calendarFailure(store: CalendarStore, userId: string, error: unknown): Promise<Response> {
  if (accessLost(error)) {
    try {
      await store.markBroken(userId, ACCESS_EXPIRED)
    } catch (markError) {
      console.error('Google Calendar: could not mark the connection broken', markError instanceof Error ? markError.message : 'unknown error')
    }
    return calendarJson({ error: ACCESS_EXPIRED }, 409)
  }
  return calendarJson({ error: describeCalendarError(error) }, 502)
}

/** A Calendar client with a fresh access token, or the response to send. */
export async function calendarClientFor(
  context: CalendarRouteContext,
  connection: CalendarConnectionRow
): Promise<{ client: CalendarClient; response?: never } | { client?: never; response: Response }> {
  const token = await readCalendarToken(context.store, connection)
  if (token.response) return { response: token.response }
  try {
    return { client: createCalendarClient(await refreshAccessToken(context.config, token.secret)) }
  } catch (error) {
    return { response: await calendarFailure(context.store, connection.userId, error) }
  }
}

/** The picker's list: the calendar's own name for the user first, primary first, then by title. */
export function calendarSummaries(entries: CalendarListEntry[]): CalendarSummary[] {
  return entries
    .map((entry) => ({ id: entry.id, title: entry.summaryOverride || entry.summary || entry.id, primary: entry.primary === true }))
    .sort((a, b) => Number(b.primary) - Number(a.primary) || a.title.localeCompare(b.title))
}

/** The state cookie's options; `maxAge: 0` clears it. */
export function oauthCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV !== 'development',
    path: OAUTH_COOKIE_PATH,
    maxAge,
  }
}

/** Back to Settings after connect or callback; the card reads the query. Never carries a token. */
export function settingsRedirect(base: string, outcome: 'connected' | ConnectReason): NextResponse {
  const query = outcome === 'connected' ? 'google-calendar=connected' : `google-calendar=error&reason=${outcome}`
  return NextResponse.redirect(`${base}/settings?${query}`, 303)
}
