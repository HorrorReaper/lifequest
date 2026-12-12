import 'server-only'

export const CALENDAR_API = 'https://www.googleapis.com/calendar/v3'
/** One request (sending and reading the answer) is given up after this long. */
export const REQUEST_TIMEOUT_MS = 15_000
const MAX_RETRY_WAIT_SECONDS = 10
const RATE_LIMIT_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded'])
const QUOTA_REASONS = new Set(['dailyLimitExceeded', 'quotaExceeded'])

/** A 403 Google sends for too many requests, as opposed to one that refuses access. */
export function isRateLimit403(status: number, reason: string): boolean {
  return status === 403 && RATE_LIMIT_REASONS.has(reason)
}

/**
 * A 403 Google sends when a quota is used up. Unlike a rate limit it will not clear within a
 * second, so it is not retried; it is also not an access refusal, so a read must not treat
 * it as "this calendar cannot be read".
 */
export function isQuota403(status: number, reason: string): boolean {
  return status === 403 && QUOTA_REASONS.has(reason)
}

export class GoogleApiError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
    message: string
  ) {
    super(message)
    this.name = 'GoogleApiError'
  }
}

export class GoogleTimeoutError extends Error {
  constructor(ms: number) {
    super(`Google Calendar did not answer within ${ms / 1000} seconds. Try again later.`)
    this.name = 'GoogleTimeoutError'
  }
}

export interface CalendarListEntry {
  id: string
  summary?: string
  summaryOverride?: string
  primary?: boolean
  accessRole?: string
  /** Ticked as visible in Google Calendar. */
  selected?: boolean
}

/** One event as the Calendar API returns it; only the fields the planner reads. */
export interface CalendarEventEntry {
  id: string
  status?: string
  summary?: string
  /** "outOfOffice" for an Out-of-office event; "default" and others for the rest. */
  eventType?: string
  /** "transparent" when the event is marked as free. */
  transparency?: string
  /** `date` for an all-day event, `dateTime` (with offset) otherwise. */
  start?: { date?: string; dateTime?: string }
  end?: { date?: string; dateTime?: string }
  attendees?: { self?: boolean; responseStatus?: string }[]
  extendedProperties?: { private?: Record<string, string> }
}

interface ClientOptions {
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  /** Per-request timeout in ms; defaults to REQUEST_TIMEOUT_MS. */
  timeoutMs?: number
}

type ErrorBody = { error?: { message?: string; errors?: { reason?: string }[] } } | null

export function createCalendarClient(accessToken: string, options: ClientOptions = {}) {
  const doFetch = options.fetch ?? fetch
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS
  const enc = encodeURIComponent

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      let response: Response
      let data: unknown
      try {
        response = await doFetch(`${CALENDAR_API}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${accessToken}`,
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
        })
        data = response.status === 204 ? null : await response.json().catch(() => null)
      } catch (error) {
        // AbortSignal.timeout rejects with a DOMException named TimeoutError.
        if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
          throw new GoogleTimeoutError(timeoutMs)
        }
        throw error
      }
      if (response.ok) return data as T

      const failure = (data as ErrorBody)?.error
      const reason = failure?.errors?.[0]?.reason ?? ''
      // A POST insert is never retried on a 5xx: Google may have applied it, and a second
      // insert would leave a duplicate event. 429 and the rate-limit 403s are refusals.
      const refused = response.status === 429 || isRateLimit403(response.status, reason)
      const retryable = refused || (response.status >= 500 && method !== 'POST')
      if (retryable && attempt === 0) {
        const seconds = Number(response.headers.get('retry-after'))
        const waitSeconds = Number.isFinite(seconds) && seconds > 0 ? seconds : 1
        await sleep(Math.min(waitSeconds, MAX_RETRY_WAIT_SECONDS) * 1000)
        continue
      }
      throw new GoogleApiError(response.status, reason, failure?.message ?? `Google answered ${response.status}.`)
    }
  }

  return {
    async listCalendars(minAccessRole?: 'writer'): Promise<CalendarListEntry[]> {
      const entries: CalendarListEntry[] = []
      let pageToken: string | undefined
      do {
        const params = new URLSearchParams()
        if (minAccessRole) params.set('minAccessRole', minAccessRole)
        if (pageToken) params.set('pageToken', pageToken)
        const query = params.toString()
        const page = await request<{ items?: CalendarListEntry[]; nextPageToken?: string }>(
          'GET',
          `/users/me/calendarList${query ? `?${query}` : ''}`
        )
        entries.push(...(page?.items ?? []))
        pageToken = page?.nextPageToken
      } while (pageToken)
      return entries
    },

    insertEvent(calendarId: string, body: object): Promise<{ id: string }> {
      return request<{ id: string }>('POST', `/calendars/${enc(calendarId)}/events`, body)
    },

    async patchEvent(calendarId: string, eventId: string, body: object): Promise<void> {
      await request('PATCH', `/calendars/${enc(calendarId)}/events/${enc(eventId)}`, body)
    },

    async deleteEvent(calendarId: string, eventId: string): Promise<void> {
      await request('DELETE', `/calendars/${enc(calendarId)}/events/${enc(eventId)}`)
    },

    async listEvents(calendarId: string, window: { timeMin: string; timeMax: string }): Promise<CalendarEventEntry[]> {
      const events: CalendarEventEntry[] = []
      let pageToken: string | undefined
      do {
        const params = new URLSearchParams({
          timeMin: window.timeMin,
          timeMax: window.timeMax,
          singleEvents: 'true',
          orderBy: 'startTime',
          maxResults: '250',
        })
        if (pageToken) params.set('pageToken', pageToken)
        const page = await request<{ items?: CalendarEventEntry[]; nextPageToken?: string }>(
          'GET',
          `/calendars/${enc(calendarId)}/events?${params.toString()}`
        )
        events.push(...(page?.items ?? []))
        pageToken = page?.nextPageToken
      } while (pageToken)
      return events
    },
  }
}

export type CalendarClient = ReturnType<typeof createCalendarClient>
