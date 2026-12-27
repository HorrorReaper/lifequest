import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchFocusAreas, saveFocusAreas } from '@/lib/personalization'

afterEach(() => vi.restoreAllMocks())

function reading(result: { data: unknown; error: unknown }) {
  return {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve(result) }) }) }),
  } as unknown as SupabaseClient
}

describe('fetchFocusAreas', () => {
  it('returns the saved areas', async () => {
    expect(await fetchFocusAreas(reading({ data: { focus_areas: ['sleep', 'old'] }, error: null }), 'u')).toEqual([
      'sleep',
    ])
  })

  it('is empty without a row, and when the table cannot be read', async () => {
    expect(await fetchFocusAreas(reading({ data: null, error: null }), 'u')).toEqual([])
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await fetchFocusAreas(reading({ data: null, error: { code: 'PGRST205' } }), 'u')).toEqual([])
  })
})

describe('saveFocusAreas', () => {
  it('writes one row per user and throws when that fails', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null })
    const client = { from: vi.fn(() => ({ upsert })) } as unknown as SupabaseClient
    await saveFocusAreas(client, 'u', ['focus'])
    expect(client.from).toHaveBeenCalledWith('user_personalization')
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: 'u', focus_areas: ['focus'] }),
      { onConflict: 'user_id' }
    )

    upsert.mockResolvedValue({ error: new Error('offline') })
    await expect(saveFocusAreas(client, 'u', [])).rejects.toThrow('offline')
  })
})
