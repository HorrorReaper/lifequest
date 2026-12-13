import 'server-only'

import { GoogleApiError, type CalendarClient } from './client'
import { GoogleOAuthError } from './oauth'
import { planCalendarSync } from './plan'
import type { CalendarConnectionRow, CalendarStore } from './store'
import type { ConnectionStatus, PlanForSync } from './types'

export const MAX_WRITES_PER_RUN = 50
export const LOCK_SECONDS = 120
/** Stop starting new writes after this long, so the run ends well inside the lock. */
export const MAX_RUN_MS = 40_000

export const ACCESS_EXPIRED = 'Google Calendar access expired. Reconnect to continue.'
export const NO_CALENDAR = 'Choose a calendar first.'

export interface CalendarSyncResult {
  created: number
  updated: number
  deleted: number
  /** Planned writes not started (cap or time budget); -1 when another run held the lock. */
  remaining: number
  error: string | null
}

/** Google no longer accepts the stored access: expired (7 days in Testing) or revoked. */
export function accessLost(error: unknown): boolean {
  return (
    (error instanceof GoogleOAuthError && error.code === 'invalid_grant') ||
    (error instanceof GoogleApiError && error.status === 401)
  )
}

/** Plain words for the card; never includes a token. */
export function describeCalendarError(error: unknown): string {
  if (accessLost(error)) return ACCESS_EXPIRED
  if (error instanceof GoogleApiError || error instanceof GoogleOAuthError) return `Google Calendar: ${error.message}`
  return error instanceof Error ? error.message : 'Sending to Google Calendar failed.'
}

function isGone(error: unknown): boolean {
  return error instanceof GoogleApiError && (error.status === 404 || error.status === 410)
}

interface SyncDeps {
  userId: string
  connection: CalendarConnectionRow
  store: CalendarStore
  getAccessToken: () => Promise<string>
  createClient: (accessToken: string) => Pick<CalendarClient, 'insertEvent' | 'patchEvent' | 'deleteEvent'>
  loadPlans: () => Promise<{ timeZone: string; today: string; plans: PlanForSync[] }>
  appUrl: string
  /** Clock in ms; injectable for tests. */
  now?: () => number
}

/** One reconcile run: see docs/features/google-calendar-sync.md#sync. */
export async function runCalendarSync({
  userId,
  connection,
  store,
  getAccessToken,
  createClient,
  loadPlans,
  appUrl,
  now = Date.now,
}: SyncDeps): Promise<CalendarSyncResult> {
  const result: CalendarSyncResult = { created: 0, updated: 0, deleted: 0, remaining: 0, error: null }
  const lockToken = await store.acquireLock(connection.id, LOCK_SECONDS)
  if (!lockToken) return { ...result, remaining: -1 }
  const startedAt = now()

  let status: ConnectionStatus | undefined
  try {
    const { calendarId } = connection.settings
    if (!calendarId) throw new Error(NO_CALENDAR)
    const client = createClient(await getAccessToken())
    const [{ timeZone, today, plans }, rows] = await Promise.all([loadPlans(), store.listSynced(userId)])

    const operations = planCalendarSync({ plans, rows, calendarId, today, timeZone, appUrl })
    const batch = operations.slice(0, MAX_WRITES_PER_RUN)
    result.remaining = operations.length - batch.length

    let started = 0
    for (const operation of batch) {
      if (now() - startedAt >= MAX_RUN_MS) break
      started++
      const { planDate, blockId } = operation

      if (operation.kind === 'delete') {
        try {
          await client.deleteEvent(operation.calendarId, operation.eventId)
        } catch (error) {
          // As with a move: an old calendar may no longer be writable; its event then stays there.
          const oldCalendarRefused =
            operation.calendarId !== calendarId && error instanceof GoogleApiError && error.status === 403
          if (!isGone(error) && !oldCalendarRefused) throw error
        }
        await store.deleteSynced(userId, planDate, blockId)
        result.deleted++
        continue
      }

      if (operation.kind === 'move') {
        try {
          await client.deleteEvent(operation.fromCalendarId, operation.eventId)
        } catch (error) {
          // The old calendar may be gone or no longer writable; the event then stays there.
          if (!isGone(error) && !(error instanceof GoogleApiError && error.status === 403)) throw error
        }
      }

      if (operation.kind === 'update') {
        let gone = false
        try {
          await client.patchEvent(calendarId, operation.eventId, operation.event)
        } catch (error) {
          if (!isGone(error)) throw error
          gone = true // deleted in Google: created again below
        }
        if (!gone) {
          await store.upsertSynced(userId, { planDate, blockId, calendarId, eventId: operation.eventId, contentHash: operation.hash })
          result.updated++
          continue
        }
      }

      const created = await client.insertEvent(calendarId, operation.event)
      await store.upsertSynced(userId, { planDate, blockId, calendarId, eventId: created.id, contentHash: operation.hash })
      if (operation.kind === 'create') result.created++
      else result.updated++
    }
    result.remaining += batch.length - started
    await store.pruneSynced(userId, today)
  } catch (error) {
    result.error = describeCalendarError(error)
    if (accessLost(error)) status = 'error'
  } finally {
    try {
      await store.finishRun(connection.id, lockToken, { error: result.error, status })
    } catch (error) {
      console.error('Google Calendar sync: could not record the run', error instanceof Error ? error.message : 'unknown error')
    }
  }
  return result
}
