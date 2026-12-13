// Fire-and-forget Google Calendar sync after a plan save. Switched on by
// <CalendarSyncFlag> in the (app) layout, only for an admin with a connected
// Google Calendar, so nobody else's save sends an extra request.

/** Wait before asking again when a run left work undone. */
export const FOLLOW_UP_DELAY_MS = 3000
/** Follow-up requests after one save, so a stuck run cannot loop. */
export const MAX_FOLLOW_UPS = 3

const SYNC_URL = '/api/integrations/google-calendar/sync'

let enabled = false
/** Counts requests; a follow-up chain stops when a newer request has taken over. */
let latestRequest = 0

export function setCalendarSyncEnabled(value: boolean): void {
  enabled = value
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** `remaining` of the run's answer, or null when there is no readable answer (204, an error body). */
async function remainingAfter(response: Response): Promise<number | null> {
  if (response.status === 204) return null
  try {
    const body = (await response.json()) as { remaining?: unknown } | null
    return typeof body?.remaining === 'number' ? body.remaining : null
  } catch {
    return null
  }
}

/**
 * Asks the server to bring Google Calendar up to date. Never awaited, never throws.
 * When the run reports work left (-1: another run held the lock; above 0: write cap
 * reached) it asks again after a few seconds, at most MAX_FOLLOW_UPS times. A newer
 * call replaces a chain still waiting.
 */
export function requestCalendarSync(fetcher: typeof fetch = fetch, sleep: (ms: number) => Promise<void> = wait): void {
  if (!enabled) return
  const mine = ++latestRequest
  void (async () => {
    for (let followUps = 0; ; followUps++) {
      const response = await fetcher(SYNC_URL, { method: 'POST', keepalive: true })
      const remaining = await remainingAfter(response)
      if (remaining === null || remaining === 0 || followUps === MAX_FOLLOW_UPS) return
      await sleep(FOLLOW_UP_DELAY_MS)
      if (!enabled || mine !== latestRequest) return
    }
  })().catch(() => {
    // A save must never fail because of Google Calendar.
  })
}
