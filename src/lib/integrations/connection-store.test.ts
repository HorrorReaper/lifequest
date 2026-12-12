// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { createConnectionStore } from './connection-store'

/** Records each query's chained calls; awaiting a query answers with `result`. */
function fakeDb(result: { data?: unknown; error?: { message: string } | null } = {}) {
  const queries: { table: string; calls: [string, ...unknown[]][] }[] = []
  const db = {
    from: (table: string) => {
      const query = { table, calls: [] as [string, ...unknown[]][] }
      queries.push(query)
      const builder: Record<string, unknown> = {}
      for (const method of ['select', 'eq', 'or', 'update', 'upsert', 'delete']) {
        builder[method] = (...args: unknown[]) => {
          query.calls.push([method, ...args])
          return builder
        }
      }
      builder.maybeSingle = async () => ({ data: result.data ?? null, error: result.error ?? null })
      builder.then = (resolve: (value: unknown) => unknown) =>
        resolve({ data: result.data ?? null, error: result.error ?? null })
      return builder
    },
  }
  return { db: db as unknown as SupabaseClient, queries }
}

const settingsOf = (raw: unknown) => ({ calendarId: (raw as { calendarId?: string } | null)?.calendarId ?? null })

describe('createConnectionStore', () => {
  it('reads the connection of its own provider', async () => {
    const { db, queries } = fakeDb({
      data: {
        id: 'c1',
        user_id: 'u1',
        secret_ciphertext: 'v1:x',
        settings: { calendarId: 'cal' },
        status: 'connected',
        last_synced_at: null,
        last_error: null,
      },
    })
    const row = await createConnectionStore(db, 'google_calendar', settingsOf).getConnection('u1')
    expect(row).toEqual({
      id: 'c1',
      userId: 'u1',
      secretCiphertext: 'v1:x',
      settings: { calendarId: 'cal' },
      status: 'connected',
      lastSyncedAt: null,
      lastError: null,
    })
    expect(queries[0].calls).toContainEqual(['eq', 'provider', 'google_calendar'])
  })

  it('stores a secret as setup with the given settings', async () => {
    const { db, queries } = fakeDb()
    await createConnectionStore(db, 'google_calendar', settingsOf).saveSecret('u1', 'v1:y', { calendarId: null })
    const [, values, options] = queries[0].calls.find(([method]) => method === 'upsert') as [string, Record<string, unknown>, unknown]
    expect(values).toMatchObject({
      user_id: 'u1',
      provider: 'google_calendar',
      secret_ciphertext: 'v1:y',
      settings: { calendarId: null },
      status: 'setup',
      last_error: null,
    })
    expect(options).toEqual({ onConflict: 'user_id,provider' })
  })

  it('takes the lock only when it is free and returns its token', async () => {
    const { db, queries } = fakeDb({ data: [{ id: 'c1' }] })
    const token = await createConnectionStore(db, 'notion', settingsOf).acquireLock('c1', 120)
    expect(typeof token).toBe('string')
    expect(queries[0].calls.find(([method]) => method === 'or')?.[1]).toMatch(/^sync_locked_until\.is\.null,sync_locked_until\.lt\./)
  })

  it('answers null when another run holds the lock', async () => {
    const { db } = fakeDb({ data: [] })
    expect(await createConnectionStore(db, 'notion', settingsOf).acquireLock('c1', 120)).toBeNull()
  })

  it('finishes only the run that owns the lock', async () => {
    const { db, queries } = fakeDb()
    await createConnectionStore(db, 'notion', settingsOf).finishRun('c1', 'token-1', { error: null })
    expect(queries[0].calls).toContainEqual(['eq', 'sync_locked_until', 'token-1'])
  })

  it('throws the database error', async () => {
    const { db } = fakeDb({ error: { message: 'boom' } })
    await expect(createConnectionStore(db, 'notion', settingsOf).markBroken('u1', 'x')).rejects.toThrow('boom')
  })
})
