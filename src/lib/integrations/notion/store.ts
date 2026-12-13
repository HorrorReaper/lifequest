import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { checkDbError, createConnectionStore, type ConnectionRow, type ConnectionStore } from '../connection-store'
import { EMPTY_MAPPING, type NotionSettings, type SyncedRow } from './types'

/** Rows per read; PostgREST caps a response at its `max-rows` (1000 by default). */
export const SYNCED_PAGE_SIZE = 1000

export type NotionConnectionRow = ConnectionRow<NotionSettings>

export interface NotionStore extends Omit<ConnectionStore<NotionSettings>, 'saveSecret'> {
  /** A new or replaced secret: status 'setup', earlier settings kept. */
  saveSecret(userId: string, secretCiphertext: string, workspaceName: string | null): Promise<void>
  /** Every sync row, read in pages until a short page; throws when any page fails. */
  listSynced(userId: string): Promise<SyncedRow[]>
  countSynced(userId: string): Promise<number>
  upsertSynced(userId: string, row: SyncedRow): Promise<void>
  deleteSynced(userId: string, entryId: string, fieldId: string): Promise<void>
  deleteAllSynced(userId: string): Promise<void>
}

function settingsOf(raw: unknown): NotionSettings {
  const value = (raw ?? null) as Partial<NotionSettings> | null
  return {
    dataSourceId: value?.dataSourceId ?? null,
    dataSourceTitle: value?.dataSourceTitle ?? null,
    workspaceName: value?.workspaceName ?? null,
    mapping: { ...EMPTY_MAPPING, ...(value?.mapping ?? {}) },
  }
}

export function createNotionStore(db: SupabaseClient): NotionStore {
  const base = createConnectionStore(db, 'notion', settingsOf)
  const synced = () => db.from('notion_synced_insights')

  return {
    ...base,

    async saveSecret(userId, secretCiphertext, workspaceName) {
      const existing = await base.getConnection(userId)
      await base.saveSecret(userId, secretCiphertext, { ...(existing?.settings ?? settingsOf(null)), workspaceName })
    },

    async deleteConnection(userId) {
      const { error } = await synced().delete().eq('user_id', userId)
      checkDbError(error)
      await base.deleteConnection(userId)
    },

    async listSynced(userId) {
      type Row = { entry_id: string; field_id: string; notion_page_id: string; content_hash: string }
      const rows: SyncedRow[] = []
      // A missing page would look like answers never sent and create duplicates.
      for (let from = 0; ; from += SYNCED_PAGE_SIZE) {
        const { data, error } = await synced()
          .select('entry_id, field_id, notion_page_id, content_hash')
          .eq('user_id', userId)
          .order('entry_id', { ascending: true })
          .order('field_id', { ascending: true })
          .range(from, from + SYNCED_PAGE_SIZE - 1)
        checkDbError(error)
        const page = (data ?? []) as Row[]
        rows.push(
          ...page.map((row) => ({
            entryId: row.entry_id,
            fieldId: row.field_id,
            notionPageId: row.notion_page_id,
            contentHash: row.content_hash,
          }))
        )
        if (page.length < SYNCED_PAGE_SIZE) break
      }
      return rows
    },

    async countSynced(userId) {
      const { count, error } = await synced().select('entry_id', { count: 'exact', head: true }).eq('user_id', userId)
      checkDbError(error)
      return count ?? 0
    },

    async upsertSynced(userId, row) {
      const { error } = await synced().upsert(
        {
          user_id: userId,
          entry_id: row.entryId,
          field_id: row.fieldId,
          notion_page_id: row.notionPageId,
          content_hash: row.contentHash,
          synced_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,entry_id,field_id' }
      )
      checkDbError(error)
    },

    async deleteSynced(userId, entryId, fieldId) {
      const { error } = await synced().delete().eq('user_id', userId).eq('entry_id', entryId).eq('field_id', fieldId)
      checkDbError(error)
    },

    async deleteAllSynced(userId) {
      const { error } = await synced().delete().eq('user_id', userId)
      checkDbError(error)
    },
  }
}
