import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { ConnectionStatus, IntegrationProvider } from './types'

export interface ConnectionRow<S> {
  id: string
  userId: string
  secretCiphertext: string
  settings: S
  status: ConnectionStatus
  lastSyncedAt: string | null
  lastError: string | null
}

export interface ConnectionStore<S> {
  getConnection(userId: string): Promise<ConnectionRow<S> | null>
  /** A new or replaced secret: status 'setup', the last error cleared. */
  saveSecret(userId: string, secretCiphertext: string, settings: S): Promise<void>
  saveSettings(userId: string, settings: S, status: ConnectionStatus): Promise<void>
  /** Deletes the connection row only; each integration deletes its own sync rows first. */
  deleteConnection(userId: string): Promise<void>
  /** Status 'error' with `message` as the last error. */
  markBroken(userId: string, message: string): Promise<void>
  /** The lock token (the `sync_locked_until` value this run set), or null when another run holds the lock. */
  acquireLock(connectionId: string, seconds: number): Promise<string | null>
  /** Records the run's outcome and releases the lock, only while `lockToken` is still the stored lock. */
  finishRun(
    connectionId: string,
    lockToken: string,
    outcome: { error: string | null; status?: ConnectionStatus }
  ): Promise<void>
}

interface ConnectionRecord {
  id: string
  user_id: string
  secret_ciphertext: string
  settings: unknown
  status: ConnectionStatus
  last_synced_at: string | null
  last_error: string | null
}

export function checkDbError(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

/** One provider's row of integration_connections, through the service-role client. */
export function createConnectionStore<S>(
  db: SupabaseClient,
  provider: IntegrationProvider,
  settingsOf: (raw: unknown) => S
): ConnectionStore<S> {
  const connections = () => db.from('integration_connections')

  return {
    async getConnection(userId) {
      const { data, error } = await connections()
        .select('id, user_id, secret_ciphertext, settings, status, last_synced_at, last_error')
        .eq('user_id', userId)
        .eq('provider', provider)
        .maybeSingle()
      checkDbError(error)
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
    },

    async saveSecret(userId, secretCiphertext, settings) {
      const { error } = await connections().upsert(
        {
          user_id: userId,
          provider,
          secret_ciphertext: secretCiphertext,
          settings,
          status: 'setup',
          last_error: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,provider' }
      )
      checkDbError(error)
    },

    async saveSettings(userId, settings, status) {
      const { error } = await connections()
        .update({ settings, status, last_error: null, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('provider', provider)
      checkDbError(error)
    },

    async deleteConnection(userId) {
      const { error } = await connections().delete().eq('user_id', userId).eq('provider', provider)
      checkDbError(error)
    },

    async markBroken(userId, message) {
      const { error } = await connections()
        .update({ status: 'error', last_error: message, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('provider', provider)
      checkDbError(error)
    },

    async acquireLock(connectionId, seconds) {
      const now = new Date()
      const until = new Date(now.getTime() + seconds * 1000).toISOString()
      const { data, error } = await connections()
        .update({ sync_locked_until: until })
        .eq('id', connectionId)
        .or(`sync_locked_until.is.null,sync_locked_until.lt.${now.toISOString()}`)
        .select('id')
      checkDbError(error)
      return ((data as unknown[] | null) ?? []).length > 0 ? until : null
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
      checkDbError(error)
    },
  }
}
