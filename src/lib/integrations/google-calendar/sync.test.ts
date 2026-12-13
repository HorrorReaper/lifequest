// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import type { DayPlanBlock } from '@/lib/types'
import { GoogleApiError, GoogleTimeoutError } from './client'
import { buildEvent, hashEvent } from './events'
import { GoogleOAuthError } from './oauth'
import type { CalendarConnectionRow, CalendarStore } from './store'
import { ACCESS_EXPIRED, MAX_RUN_MS, MAX_WRITES_PER_RUN, runCalendarSync } from './sync'
import type { CalendarSyncedRow, PlanForSync } from './types'

const TODAY = '2026-12-11'
const APP = 'https://uselifequest.com'

const connection: CalendarConnectionRow = {
  id: 'c1',
  userId: 'u1',
  secretCiphertext: 'v1:x',
  settings: { calendarId: 'cal', calendarTitle: 'Work' },
  status: 'connected',
  lastSyncedAt: null,
  lastError: null,
}

function block(id: string, start = '09:00', end = '10:00'): DayPlanBlock {
  return { id, start_time: start, end_time: end, title: id, category: 'other' }
}

function fakeStore(initial: CalendarSyncedRow[] = [], lock: string | null = 'token-1') {
  const rows = [...initial]
  const finished: { error: string | null; status?: string }[] = []
  const store = {
    acquireLock: vi.fn(async () => lock),
    finishRun: vi.fn(async (_id: string, _token: string, outcome: { error: string | null; status?: string }) => {
      finished.push(outcome)
    }),
    listSynced: vi.fn(async () => [...rows]),
    upsertSynced: vi.fn(async (_u: string, row: CalendarSyncedRow) => {
      const at = rows.findIndex((r) => r.planDate === row.planDate && r.blockId === row.blockId)
      if (at >= 0) rows[at] = row
      else rows.push(row)
    }),
    deleteSynced: vi.fn(async (_u: string, planDate: string, blockId: string) => {
      const at = rows.findIndex((r) => r.planDate === planDate && r.blockId === blockId)
      if (at >= 0) rows.splice(at, 1)
    }),
    pruneSynced: vi.fn(async (_u: string, today: string) => {
      for (let i = rows.length - 1; i >= 0; i--) if (rows[i].planDate < today) rows.splice(i, 1)
    }),
  }
  return { store: store as unknown as CalendarStore, raw: store, rows, finished }
}

function fakeClient() {
  let n = 0
  return {
    insertEvent: vi.fn(async () => ({ id: `new-${++n}` })),
    patchEvent: vi.fn(async () => {}),
    deleteEvent: vi.fn(async () => {}),
  }
}

function run(
  store: CalendarStore,
  client: ReturnType<typeof fakeClient>,
  plans: PlanForSync[],
  overrides: Partial<Parameters<typeof runCalendarSync>[0]> = {}
) {
  return runCalendarSync({
    userId: 'u1',
    connection,
    store,
    getAccessToken: async () => 'access',
    createClient: () => client,
    loadPlans: async () => ({ timeZone: 'UTC', today: TODAY, plans }),
    appUrl: APP,
    ...overrides,
  })
}

const synced = (planDate: string, b: DayPlanBlock, overrides: Partial<CalendarSyncedRow> = {}): CalendarSyncedRow => ({
  planDate,
  blockId: b.id,
  calendarId: 'cal',
  eventId: `ev-${b.id}`,
  contentHash: hashEvent(buildEvent(b, planDate, 'UTC', APP)!),
  ...overrides,
})

describe('runCalendarSync', () => {
  it('creates events and records them', async () => {
    const { store, rows, finished } = fakeStore()
    const client = fakeClient()
    const result = await run(store, client, [{ planDate: TODAY, blocks: [block('a'), block('b', '11:00', '12:00')] }])
    expect(result).toEqual({ created: 2, updated: 0, deleted: 0, remaining: 0, error: null })
    expect(client.insertEvent).toHaveBeenCalledWith('cal', expect.objectContaining({ summary: 'a' }))
    expect(rows.map((r) => [r.blockId, r.eventId, r.calendarId])).toEqual([
      ['a', 'new-1', 'cal'],
      ['b', 'new-2', 'cal'],
    ])
    expect(finished).toEqual([{ error: null, status: undefined }])
  })

  it('answers -1 and touches nothing when another run holds the lock', async () => {
    const { store, raw } = fakeStore([], null)
    const client = fakeClient()
    expect(await run(store, client, [{ planDate: TODAY, blocks: [block('a')] }])).toMatchObject({ remaining: -1 })
    expect(client.insertEvent).not.toHaveBeenCalled()
    expect(raw.finishRun).not.toHaveBeenCalled()
  })

  it('applies at most 50 writes and counts the rest', async () => {
    const blocks = Array.from({ length: MAX_WRITES_PER_RUN + 3 }, (_, n) => block(`b${String(n).padStart(3, '0')}`))
    const { store } = fakeStore()
    const result = await run(store, fakeClient(), [{ planDate: TODAY, blocks }])
    expect(result).toMatchObject({ created: MAX_WRITES_PER_RUN, remaining: 3 })
  })

  it('stops starting writes after the time budget', async () => {
    let clock = 0
    const { store } = fakeStore()
    const client = fakeClient()
    client.insertEvent.mockImplementation(async () => {
      clock += MAX_RUN_MS
      return { id: 'x' }
    })
    const result = await run(store, client, [{ planDate: TODAY, blocks: [block('a'), block('b'), block('c')] }], { now: () => clock })
    expect(result).toMatchObject({ created: 1, remaining: 2 })
  })

  it('updates a changed block and recreates an event deleted in Google', async () => {
    const a = block('a')
    const b = block('b', '11:00', '12:00')
    const { store, rows } = fakeStore([synced(TODAY, a, { contentHash: 'old' }), synced(TODAY, b, { contentHash: 'old' })])
    const client = fakeClient()
    client.patchEvent.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new GoogleApiError(404, 'notFound', 'Not Found'))
    const result = await run(store, client, [{ planDate: TODAY, blocks: [a, b] }])
    expect(result).toMatchObject({ created: 0, updated: 2, error: null })
    expect(client.patchEvent).toHaveBeenCalledWith('cal', 'ev-a', expect.objectContaining({ status: 'confirmed' }))
    expect(rows.find((r) => r.blockId === 'b')?.eventId).toBe('new-1')
  })

  it('deletes events of removed blocks, also when Google already deleted them', async () => {
    const gone = block('gone')
    const other = block('other')
    const { store, rows } = fakeStore([synced(TODAY, gone), synced(TODAY, other)])
    const client = fakeClient()
    client.deleteEvent.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new GoogleApiError(410, 'deleted', 'Resource has been deleted'))
    const result = await run(store, client, [{ planDate: TODAY, blocks: [] }])
    expect(result).toMatchObject({ deleted: 2, error: null })
    expect(rows).toEqual([])
  })

  it('counts a 403 on a delete in an old calendar as done, but stops on a 403 in the current one', async () => {
    const old = block('old')
    const first = fakeStore([synced(TODAY, old, { calendarId: 'old-cal' })])
    const firstClient = fakeClient()
    firstClient.deleteEvent.mockRejectedValueOnce(new GoogleApiError(403, 'forbidden', 'Forbidden'))
    const dropped = await run(first.store, firstClient, [{ planDate: TODAY, blocks: [] }])
    expect(dropped).toMatchObject({ deleted: 1, error: null })
    expect(firstClient.deleteEvent).toHaveBeenCalledWith('old-cal', 'ev-old')
    expect(first.rows).toEqual([])

    const current = fakeStore([synced(TODAY, old)])
    const currentClient = fakeClient()
    currentClient.deleteEvent.mockRejectedValueOnce(new GoogleApiError(403, 'forbidden', 'Forbidden'))
    const stopped = await run(current.store, currentClient, [{ planDate: TODAY, blocks: [] }])
    expect(stopped).toMatchObject({ deleted: 0, error: 'Google Calendar: Forbidden' })
    expect(current.rows).toHaveLength(1)
  })

  it('moves events to the chosen calendar, even when the old one refuses the delete', async () => {
    const a = block('a')
    const { store, rows } = fakeStore([synced(TODAY, a, { calendarId: 'old' })])
    const client = fakeClient()
    client.deleteEvent.mockRejectedValueOnce(new GoogleApiError(403, 'forbidden', 'Forbidden'))
    const result = await run(store, client, [{ planDate: TODAY, blocks: [a] }])
    expect(result).toMatchObject({ updated: 1, error: null })
    expect(client.deleteEvent).toHaveBeenCalledWith('old', 'ev-a')
    expect(rows).toEqual([expect.objectContaining({ blockId: 'a', calendarId: 'cal', eventId: 'new-1' })])
  })

  it('prunes rows of past days without touching their events', async () => {
    const old = block('old')
    const { store, rows } = fakeStore([synced('2026-12-01', old)])
    const client = fakeClient()
    await run(store, client, [])
    expect(rows).toEqual([])
    expect(client.deleteEvent).not.toHaveBeenCalled()
  })

  it('marks the connection broken when the access expired', async () => {
    const { store, finished } = fakeStore()
    const result = await run(store, fakeClient(), [], {
      getAccessToken: async () => {
        throw new GoogleOAuthError('invalid_grant', 'Google refused the request (invalid_grant).')
      },
    })
    expect(result.error).toBe(ACCESS_EXPIRED)
    expect(finished).toEqual([{ error: ACCESS_EXPIRED, status: 'error' }])
  })

  it('treats a 401 from the Calendar API the same way', async () => {
    const { store, finished } = fakeStore()
    const client = fakeClient()
    client.insertEvent.mockRejectedValueOnce(new GoogleApiError(401, 'authError', 'Invalid Credentials'))
    await run(store, client, [{ planDate: TODAY, blocks: [block('a')] }])
    expect(finished).toEqual([{ error: ACCESS_EXPIRED, status: 'error' }])
  })

  it('stops at the first failing write and keeps what was applied', async () => {
    const { store, rows, finished } = fakeStore()
    const client = fakeClient()
    client.insertEvent.mockResolvedValueOnce({ id: 'first' }).mockRejectedValueOnce(new GoogleTimeoutError(15_000))
    const result = await run(store, client, [{ planDate: TODAY, blocks: [block('a'), block('b', '11:00', '12:00')] }])
    expect(result).toMatchObject({ created: 1, error: 'Google Calendar did not answer within 15 seconds. Try again later.' })
    expect(rows).toHaveLength(1)
    expect(finished[0].status).toBeUndefined()
  })

  it('changes nothing when the plans cannot be read', async () => {
    const { store, raw } = fakeStore()
    const client = fakeClient()
    const result = await run(store, client, [], {
      loadPlans: async () => {
        throw new Error('Could not read your plans: denied')
      },
    })
    expect(result.error).toBe('Could not read your plans: denied')
    expect(client.insertEvent).not.toHaveBeenCalled()
    expect(raw.pruneSynced).not.toHaveBeenCalled()
  })

  it('asks for a calendar first', async () => {
    const { store } = fakeStore()
    const result = await run(store, fakeClient(), [], { connection: { ...connection, settings: { calendarId: null, calendarTitle: null } } })
    expect(result.error).toBe('Choose a calendar first.')
  })

  it('returns the result even when recording it fails', async () => {
    const { store, raw } = fakeStore()
    raw.finishRun.mockRejectedValueOnce(new Error('db down'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await run(store, fakeClient(), [])
    expect(result.error).toBeNull()
    expect(spy).toHaveBeenCalledWith('Google Calendar sync: could not record the run', 'db down')
    spy.mockRestore()
  })
})
