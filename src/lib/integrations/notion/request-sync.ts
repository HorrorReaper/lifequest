// Fire-and-forget Notion sync after a journal save. Switched on by
// <NotionSyncFlag> in the (app) layout, only for an admin with a connected
// Notion, so nobody else's save sends an extra request.

let enabled = false

export function setNotionSyncEnabled(value: boolean): void {
  enabled = value
}

/** Asks the server to bring Notion up to date. Never awaited, never throws. */
export function requestNotionSync(fetcher: typeof fetch = fetch): void {
  if (!enabled) return
  try {
    void fetcher('/api/integrations/notion/sync', { method: 'POST', keepalive: true }).catch(() => {})
  } catch {
    // A save must never fail because of Notion.
  }
}
