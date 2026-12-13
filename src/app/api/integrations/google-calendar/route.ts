import { decryptSecret } from '@/lib/integrations/crypto'
import { revokeToken } from '@/lib/integrations/google-calendar/oauth'
import { calendarJson, calendarRouteContext } from '@/lib/integrations/google-calendar/route-context'
import type { CalendarConnectionView } from '@/lib/integrations/google-calendar/types'

/** The admin's Google Calendar connection, never its token. */
export async function GET() {
  const context = await calendarRouteContext()
  if (context.response) return context.response
  const { store, user } = context

  const connection = await store.getConnection(user.id)
  if (!connection) {
    const none: CalendarConnectionView = {
      status: 'none',
      calendarId: null,
      calendarTitle: null,
      lastSyncedAt: null,
      lastError: null,
      syncedCount: 0,
    }
    return calendarJson(none)
  }

  const view: CalendarConnectionView = {
    status: connection.status,
    calendarId: connection.settings.calendarId,
    calendarTitle: connection.settings.calendarTitle,
    lastSyncedAt: connection.lastSyncedAt,
    lastError: connection.lastError,
    syncedCount: await store.countSynced(user.id),
  }
  return calendarJson(view)
}

/** Disconnect: revoke at Google (best effort), then the token and the sync rows go. Events stay in Google. */
export async function DELETE() {
  const context = await calendarRouteContext()
  if (context.response) return context.response
  const { store, user } = context

  const connection = await store.getConnection(user.id)
  if (connection) {
    try {
      await revokeToken(decryptSecret(connection.secretCiphertext))
    } catch {
      // Unreadable or already revoked: deleting the connection is what matters.
    }
  }
  await store.deleteConnection(user.id)
  return calendarJson({ ok: true })
}
