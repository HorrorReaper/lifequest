// Fire-and-forget Google Calendar sync after a plan save. Switched on by
// <CalendarSyncFlag> in the (app) layout, only for an admin with a connected
// Google Calendar, so nobody else's save sends an extra request.

let enabled = false

export function setCalendarSyncEnabled(value: boolean): void {
  enabled = value
}

/** Asks the server to bring Google Calendar up to date. Never awaited, never throws. */
export function requestCalendarSync(fetcher: typeof fetch = fetch): void {
  if (!enabled) return
  try {
    void fetcher('/api/integrations/google-calendar/sync', { method: 'POST', keepalive: true }).catch(() => {})
  } catch {
    // A save must never fail because of Google Calendar.
  }
}
