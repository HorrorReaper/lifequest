// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { SYNCED_PAGE_SIZE, createCalendarStore } from './store'

type Page = { data?: unknown[]; error?: { message: string } }

function fakeDb(pages: Page[] = []) {
  const queries: { table: string; calls: [string, ...unknown[]][] }[] = []
  const db = {
    from: (table: string) => {
      const query = { table, calls: [] as [string, ...unknown[]][] }
      queries.push(query)
      const builder: Record<string, unknown> = {}
      for (const method of ['select', 'eq', 'lt', 'order', 'update', 'upsert', 'delete']) {
        builder[method] = (...args: unknown[]) => {
          query.calls.push([method, ...args])
          return builder
        }
      }
      builder.range = (...args: unknown[]) => {
        query.calls.push(['range', ...args])
        const page = pages.shift() ?? { data: [] }
        return Promise.resolve({ data: page.data ?? null, error: page.error ?? null })
      }
      builder.then = (resolve: (value: unknown) => unknown) => resolve({ data: null, error: null, count: 4 })
      return builder
    },
  }
  return { db: db as unknown as SupabaseClient, queries }
}

const row = (n: number) => ({
  plan_date: '2026-12-11',
  block_id: `b${String(n).padStart(5, '0')}`,
  calendar_id: 'cal',
  event_id: `ev${n}`,
  content_hash: `h${n}`,
})

describe('createCalendarStore', () => {
  it('lists the sync rows page after page, ordered, until a short page', async () => {
    const full = Array.from({ length: SYNCED_PAGE_SIZE }, (_, n) => row(n))
    const { db, queries } = fakeDb([{ data: full }, { data: [row(SYNCED_PAGE_SIZE)] }])
    const rows = await createCalendarStore(db).listSynced('u1')
    expect(rows).toHaveLength(SYNCED_PAGE_SIZE + 1)
    expect(rows[0]).toEqual({ planDate: '2026-12-11', blockId: 'b00000', calendarId: 'cal', eventId: 'ev0', contentHash: 'h0' })
    expect(queries[0].table).toBe('calendar_synced_blocks')
    expect(queries[0].calls.filter(([method]) => method === 'order')).toEqual([
      ['order', 'plan_date', { ascending: true }],
      ['order', 'block_id', { ascending: true }],
    ])
  })

  it('throws when a later page fails', async () => {
    const full = Array.from({ length: SYNCED_PAGE_SIZE }, (_, n) => row(n))
    const { db } = fakeDb([{ data: full }, { error: { message: 'timeout' } }])
    await expect(createCalendarStore(db).listSynced('u1')).rejects.toThrow('timeout')
  })

  it('upserts a row on its key and prunes rows before today', async () => {
    const { db, queries } = fakeDb()
    const store = createCalendarStore(db)
    await store.upsertSynced('u1', { planDate: '2026-12-11', blockId: 'b1', calendarId: 'cal', eventId: 'ev1', contentHash: 'h' })
    await store.pruneSynced('u1', '2026-12-11')
    const [, values, options] = queries[0].calls.find(([method]) => method === 'upsert') as [string, Record<string, unknown>, unknown]
    expect(values).toMatchObject({ user_id: 'u1', plan_date: '2026-12-11', block_id: 'b1', calendar_id: 'cal', event_id: 'ev1', content_hash: 'h' })
    expect(options).toEqual({ onConflict: 'user_id,plan_date,block_id' })
    expect(queries[1].calls).toContainEqual(['lt', 'plan_date', '2026-12-11'])
  })

  it('deletes the sync rows before the connection', async () => {
    const { db, queries } = fakeDb()
    await createCalendarStore(db).deleteConnection('u1')
    expect(queries.map((query) => query.table)).toEqual(['calendar_synced_blocks', 'integration_connections'])
  })
})
