import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { checkDbError, createConnectionStore, type ConnectionRow, type ConnectionStore } from '../connection-store'
import { EMPTY_CALENDAR_SETTINGS, type CalendarSettings, type CalendarSyncedRow } from './types'

/** Rows per read; PostgREST caps a response at its `max-rows` (1000 by default). */
export const SYNCED_PAGE_SIZE = 1000

export type CalendarConnectionRow = ConnectionRow<CalendarSettings>

export interface CalendarStore extends ConnectionStore<CalendarSettings> {
  /** Every sync row, read in pages until a short page; throws when any page fails. */
  listSynced(userId: string): Promise<CalendarSyncedRow[]>
  countSynced(userId: string): Promise<number>
  upsertSynced(userId: string, row: CalendarSyncedRow): Promise<void>
  deleteSynced(userId: string, planDate: string, blockId: string): Promise<void>
  /** Rows of past days; their events stay in Google. */
  pruneSynced(userId: string, today: string): Promise<void>
}

function settingsOf(raw: unknown): CalendarSettings {
  const value = (raw ?? null) as Partial<CalendarSettings> | null
  return {
    calendarId: value?.calendarId ?? EMPTY_CALENDAR_SETTINGS.calendarId,
    calendarTitle: value?.calendarTitle ?? EMPTY_CALENDAR_SETTINGS.calendarTitle,
  }
}

export function createCalendarStore(db: SupabaseClient): CalendarStore {
  const base = createConnectionStore(db, 'google_calendar', settingsOf)
  const synced = () => db.from('calendar_synced_blocks')

  return {
    ...base,

    async deleteConnection(userId) {
      const { error } = await synced().delete().eq('user_id', userId)
      checkDbError(error)
      await base.deleteConnection(userId)
    },

    async listSynced(userId) {
      type Row = { plan_date: string; block_id: string; calendar_id: string; event_id: string; content_hash: string }
      const rows: CalendarSyncedRow[] = []
      // A missing page would look like blocks never sent and create duplicate events.
      for (let from = 0; ; from += SYNCED_PAGE_SIZE) {
        const { data, error } = await synced()
          .select('plan_date, block_id, calendar_id, event_id, content_hash')
          .eq('user_id', userId)
          .order('plan_date', { ascending: true })
          .order('block_id', { ascending: true })
          .range(from, from + SYNCED_PAGE_SIZE - 1)
        checkDbError(error)
        const page = (data ?? []) as Row[]
        rows.push(
          ...page.map((row) => ({
            planDate: row.plan_date,
            blockId: row.block_id,
            calendarId: row.calendar_id,
            eventId: row.event_id,
            contentHash: row.content_hash,
          }))
        )
        if (page.length < SYNCED_PAGE_SIZE) break
      }
      return rows
    },

    async countSynced(userId) {
      const { count, error } = await synced().select('block_id', { count: 'exact', head: true }).eq('user_id', userId)
      checkDbError(error)
      return count ?? 0
    },

    async upsertSynced(userId, row) {
      const { error } = await synced().upsert(
        {
          user_id: userId,
          plan_date: row.planDate,
          block_id: row.blockId,
          calendar_id: row.calendarId,
          event_id: row.eventId,
          content_hash: row.contentHash,
          synced_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,plan_date,block_id' }
      )
      checkDbError(error)
    },

    async deleteSynced(userId, planDate, blockId) {
      const { error } = await synced().delete().eq('user_id', userId).eq('plan_date', planDate).eq('block_id', blockId)
      checkDbError(error)
    },

    async pruneSynced(userId, today) {
      const { error } = await synced().delete().eq('user_id', userId).lt('plan_date', today)
      checkDbError(error)
    },
  }
}
