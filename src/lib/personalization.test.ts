import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchFocusAnswers, saveFocusAnswers } from '@/lib/personalization'

afterEach(() => vi.restoreAllMocks())

function reading(result: { data: unknown; error: unknown }) {
  return {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve(result) }) }) }),
  } as unknown as SupabaseClient
}

describe('fetchFocusAnswers', () => {
  it('returns the saved areas', async () => {
    const data = { focus_areas: ['stress', 'old', 'focus'], focus_details: { stress: ['night'] } }
    expect(await fetchFocusAnswers(reading({ data, error: null }), 'u')).toEqual([
      { area: 'stress', options: ['night'] },
      { area: 'focus', options: [] },
    ])
  })

  it('is empty without a row, and when the table cannot be read', async () => {
    expect(await fetchFocusAnswers(reading({ data: null, error: null }), 'u')).toEqual([])
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await fetchFocusAnswers(reading({ data: null, error: { code: 'PGRST205' } }), 'u')).toEqual([])
  })
})

describe('saveFocusAnswers', () => {
  it('writes one row per user and throws when that fails', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null })
    const client = { from: vi.fn(() => ({ upsert })) } as unknown as SupabaseClient
    await saveFocusAnswers(client, 'u', [
      { area: 'focus', options: ['phone', 'energy'] },
      { area: 'people', options: [] },
    ])
    expect(client.from).toHaveBeenCalledWith('user_personalization')
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'u',
        focus_areas: ['focus', 'people'],
        focus_details: { focus: ['phone', 'energy'] },
      }),
      { onConflict: 'user_id' }
    )

    upsert.mockResolvedValue({ error: new Error('offline') })
    await expect(saveFocusAnswers(client, 'u', [])).rejects.toThrow('offline')
  })
})
