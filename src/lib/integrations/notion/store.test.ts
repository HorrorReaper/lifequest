// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { SYNCED_PAGE_SIZE, createNotionStore } from './store'

type Page = { data?: unknown[]; error?: { message: string } }

/** Records each query's chained calls; a `.range()` read answers with the next page. */
function fakeDb(pages: Page[] = []) {
  const queries: { table: string; calls: [string, ...unknown[]][] }[] = []
  const db = {
    from: (table: string) => {
      const query = { table, calls: [] as [string, ...unknown[]][] }
      queries.push(query)
      const builder: Record<string, unknown> = {}
      for (const method of ['select', 'eq', 'order', 'update']) {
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
      // An update awaited after its filters.
      builder.then = (resolve: (value: unknown) => unknown) => resolve({ data: null, error: null })
      return builder
    },
  }
  return { db: db as unknown as SupabaseClient, queries }
}

function syncedRow(n: number) {
  return { entry_id: `e${String(n).padStart(5, '0')}`, field_id: 'f', notion_page_id: `p${n}`, content_hash: `h${n}` }
}

describe('createNotionStore', () => {
  it('lists the sync rows page after page, in a stable order, until a short page', async () => {
    const full = Array.from({ length: SYNCED_PAGE_SIZE }, (_, n) => syncedRow(n))
    const { db, queries } = fakeDb([{ data: full }, { data: [syncedRow(SYNCED_PAGE_SIZE)] }])
    const rows = await createNotionStore(db).listSynced('u1')

    expect(rows).toHaveLength(SYNCED_PAGE_SIZE + 1)
    expect(rows[SYNCED_PAGE_SIZE]).toEqual({ entryId: 'e01000', fieldId: 'f', notionPageId: 'p1000', contentHash: 'h1000' })
    expect(queries).toHaveLength(2)
    expect(queries[0].calls.filter(([method]) => method === 'order')).toEqual([
      ['order', 'entry_id', { ascending: true }],
      ['order', 'field_id', { ascending: true }],
    ])
    expect(queries.map((query) => query.calls.find(([method]) => method === 'range'))).toEqual([
      ['range', 0, SYNCED_PAGE_SIZE - 1],
      ['range', SYNCED_PAGE_SIZE, 2 * SYNCED_PAGE_SIZE - 1],
    ])
  })

  it('throws when a later page fails, instead of returning the rows read so far', async () => {
    const full = Array.from({ length: SYNCED_PAGE_SIZE }, (_, n) => syncedRow(n))
    const { db } = fakeDb([{ data: full }, { error: { message: 'canceling statement due to statement timeout' } }])
    await expect(createNotionStore(db).listSynced('u1')).rejects.toThrow('canceling statement due to statement timeout')
  })

  it('marks a connection broken with its message, keeping the sync rows', async () => {
    const { db, queries } = fakeDb()
    await createNotionStore(db).markBroken('u1', 'Broken.')
    expect(queries).toHaveLength(1)
    expect(queries[0].table).toBe('integration_connections')
    const [, values] = queries[0].calls.find(([method]) => method === 'update') as [string, Record<string, unknown>]
    expect(values).toMatchObject({ status: 'error', last_error: 'Broken.' })
    expect(queries[0].calls).toContainEqual(['eq', 'user_id', 'u1'])
    expect(queries[0].calls).toContainEqual(['eq', 'provider', 'notion'])
  })
})
