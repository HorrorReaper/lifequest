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

  it('lets a stale run neither take nor release a lock another run holds', async () => {
    const acquire = fakeDb({ data: [{ id: 'c1' }] })
    const before = Date.now()
    const token = await createConnectionStore(acquire.db, 'google_calendar', settingsOf).acquireLock('c1', 120)
    const acquireCalls = acquire.queries[0].calls
    // Free means null or already expired: an unexpired lock matches no row, so the update touches nothing.
    const filter = acquireCalls.find(([method]) => method === 'or')?.[1] as string
    expect(filter).toMatch(/^sync_locked_until\.is\.null,sync_locked_until\.lt\.\d{4}-\d{2}-\d{2}T[\d:.]+Z$/)
    expect(new Date(filter.split('lt.')[1]).getTime()).toBeGreaterThanOrEqual(before - 1000)
    expect(acquireCalls).toContainEqual(['eq', 'id', 'c1'])
    expect(acquireCalls).toContainEqual(['update', { sync_locked_until: token }])

    // The release matches the token this run set, so a run whose lock expired and was re-taken updates no row.
    const finish = fakeDb()
    await createConnectionStore(finish.db, 'google_calendar', settingsOf).finishRun('c1', 'token-1', { error: 'x' })
    expect(finish.queries[0].calls).toContainEqual(['eq', 'id', 'c1'])
    expect(finish.queries[0].calls).toContainEqual(['eq', 'sync_locked_until', 'token-1'])
    const [, values] = finish.queries[0].calls.find(([method]) => method === 'update') as [string, Record<string, unknown>]
    expect(values).toMatchObject({ sync_locked_until: null, last_error: 'x' })
    expect(values).not.toHaveProperty('last_synced_at')
  })

  it('throws the database error', async () => {
    const { db } = fakeDb({ error: { message: 'boom' } })
    await expect(createConnectionStore(db, 'notion', settingsOf).markBroken('u1', 'x')).rejects.toThrow('boom')
  })
})
