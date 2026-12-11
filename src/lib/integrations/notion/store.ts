import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { EMPTY_MAPPING, type ConnectionStatus, type NotionSettings, type SyncedRow } from './types'

const PROVIDER = 'notion'
/** Rows per read; PostgREST caps a response at its `max-rows` (1000 by default). */
export const SYNCED_PAGE_SIZE = 1000

export interface NotionConnectionRow {
  id: string
  userId: string
  secretCiphertext: string
  settings: NotionSettings
  status: ConnectionStatus
  lastSyncedAt: string | null
  lastError: string | null
}

export interface NotionStore {
  getConnection(userId: string): Promise<NotionConnectionRow | null>
  /** A new or replaced secret: status 'setup', earlier settings kept. */
  saveSecret(userId: string, secretCiphertext: string, workspaceName: string | null): Promise<void>
  saveSettings(userId: string, settings: NotionSettings, status: ConnectionStatus): Promise<void>
  deleteConnection(userId: string): Promise<void>
  /** Status 'error' with `message` as the last error; the sync rows stay, so Reconnect picks up where it was. */
  markBroken(userId: string, message: string): Promise<void>
  /** The lock token (the `sync_locked_until` value this run set), or null when another run holds the lock. */
  acquireLock(connectionId: string, seconds: number): Promise<string | null>
  /** Records the run's outcome and releases the lock, only while `lockToken` is still the stored lock. */
  finishRun(
    connectionId: string,
    lockToken: string,
    outcome: { error: string | null; status?: ConnectionStatus }
  ): Promise<void>
  /** Every sync row, read in pages until a short page; throws when any page fails. */
  listSynced(userId: string): Promise<SyncedRow[]>
  countSynced(userId: string): Promise<number>
  upsertSynced(userId: string, row: SyncedRow): Promise<void>
  deleteSynced(userId: string, entryId: string, fieldId: string): Promise<void>
  deleteAllSynced(userId: string): Promise<void>
}

interface ConnectionRecord {
  id: string
  user_id: string
  secret_ciphertext: string
  settings: Partial<NotionSettings> | null
  status: ConnectionStatus
  last_synced_at: string | null
  last_error: string | null
}

function settingsOf(raw: Partial<NotionSettings> | null): NotionSettings {
  return {
    dataSourceId: raw?.dataSourceId ?? null,
    dataSourceTitle: raw?.dataSourceTitle ?? null,
    workspaceName: raw?.workspaceName ?? null,
    mapping: { ...EMPTY_MAPPING, ...(raw?.mapping ?? {}) },
  }
}

function check(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

export function createNotionStore(db: SupabaseClient): NotionStore {
  const connections = () => db.from('integration_connections')
  const synced = () => db.from('notion_synced_insights')

  async function getConnection(userId: string): Promise<NotionConnectionRow | null> {
    const { data, error } = await connections()
      .select('id, user_id, secret_ciphertext, settings, status, last_synced_at, last_error')
      .eq('user_id', userId)
      .eq('provider', PROVIDER)
      .maybeSingle()
    check(error)
    if (!data) return null
    const row = data as ConnectionRecord
    return {
      id: row.id,
      userId: row.user_id,
      secretCiphertext: row.secret_ciphertext,
      settings: settingsOf(row.settings),
      status: row.status,
      lastSyncedAt: row.last_synced_at,
      lastError: row.last_error,
    }
  }

  return {
    getConnection,

    async saveSecret(userId, secretCiphertext, workspaceName) {
      const existing = await getConnection(userId)
      const settings = { ...(existing?.settings ?? settingsOf(null)), workspaceName }
      const { error } = await connections().upsert(
        {
          user_id: userId,
          provider: PROVIDER,
          secret_ciphertext: secretCiphertext,
          settings,
          status: 'setup',
          last_error: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,provider' }
      )
      check(error)
    },

    async saveSettings(userId, settings, status) {
      const { error } = await connections()
        .update({ settings, status, last_error: null, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('provider', PROVIDER)
      check(error)
    },

    async deleteConnection(userId) {
      const { error: rowsError } = await synced().delete().eq('user_id', userId)
      check(rowsError)
      const { error } = await connections().delete().eq('user_id', userId).eq('provider', PROVIDER)
      check(error)
    },

    async markBroken(userId, message) {
      const { error } = await connections()
        .update({ status: 'error', last_error: message, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('provider', PROVIDER)
      check(error)
    },

    async acquireLock(connectionId, seconds) {
      const now = new Date()
      const until = new Date(now.getTime() + seconds * 1000).toISOString()
      const { data, error } = await connections()
        .update({ sync_locked_until: until })
        .eq('id', connectionId)
        .or(`sync_locked_until.is.null,sync_locked_until.lt.${now.toISOString()}`)
        .select('id')
      check(error)
      return (data ?? []).length > 0 ? until : null
    },

    async finishRun(connectionId, lockToken, { error: runError, status }) {
      const now = new Date().toISOString()
      const { error } = await connections()
        .update({
          sync_locked_until: null,
          last_error: runError,
          ...(runError ? {} : { last_synced_at: now }),
          ...(status ? { status } : {}),
          updated_at: now,
        })
        .eq('id', connectionId)
        .eq('sync_locked_until', lockToken)
      check(error)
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
        check(error)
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
      check(error)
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
      check(error)
    },

    async deleteSynced(userId, entryId, fieldId) {
      const { error } = await synced().delete().eq('user_id', userId).eq('entry_id', entryId).eq('field_id', fieldId)
      check(error)
    },

    async deleteAllSynced(userId) {
      const { error } = await synced().delete().eq('user_id', userId)
      check(error)
    },
  }
}
