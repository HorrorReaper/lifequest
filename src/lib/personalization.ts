import type { SupabaseClient } from '@supabase/supabase-js'
import { parseFocusAreas, type FocusAreaId } from '@/lib/focus-areas'
import { supabaseFrom } from '@/lib/supabase/helpers'

/**
 * What the user told us about themselves, in `user_personalization`
 * (docs/features/personalization.md). Adapting is an extra on top of a page
 * that works without it, so a failed read is "no answer" and never an error
 * the page has to handle.
 */
export async function fetchFocusAreas(supabase: SupabaseClient, userId: string): Promise<FocusAreaId[]> {
  const { data, error } = await supabaseFrom(supabase, 'user_personalization')
    .select('focus_areas')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) {
    console.error('Could not read focus areas:', error)
    return []
  }
  return parseFocusAreas((data as { focus_areas?: unknown } | null)?.focus_areas)
}

/** Replaces the answer; an empty list clears it. */
export async function saveFocusAreas(
  supabase: SupabaseClient,
  userId: string,
  areas: readonly FocusAreaId[]
): Promise<void> {
  const { error } = await supabaseFrom(supabase, 'user_personalization').upsert(
    { user_id: userId, focus_areas: [...areas], updated_at: new Date().toISOString() },
    { onConflict: 'user_id' }
  )
  if (error) throw error
}
