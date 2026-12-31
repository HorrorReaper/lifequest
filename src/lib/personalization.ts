import type { SupabaseClient } from '@supabase/supabase-js'
import { parseFocusAnswers, type FocusAnswer } from '@/lib/focus-areas'
import { parseStreakGoal } from '@/lib/streak-goal'
import { supabaseFrom } from '@/lib/supabase/helpers'

/**
 * What the user told us about themselves, in `user_personalization`
 * (docs/features/personalization.md). Adapting is an extra on top of a page
 * that works without it, so a failed read is "no answer" and never an error
 * the page has to handle.
 */
export async function fetchFocusAnswers(supabase: SupabaseClient, userId: string): Promise<FocusAnswer[]> {
  const { data, error } = await supabaseFrom(supabase, 'user_personalization')
    .select('focus_areas, focus_details')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) {
    console.error('Could not read focus areas:', error)
    return []
  }
  const row = data as { focus_areas?: unknown; focus_details?: unknown } | null
  return parseFocusAnswers(row?.focus_areas, row?.focus_details)
}

/** Replaces the answer; an empty list clears it. */
export async function saveFocusAnswers(
  supabase: SupabaseClient,
  userId: string,
  answers: readonly FocusAnswer[]
): Promise<void> {
  const { error } = await supabaseFrom(supabase, 'user_personalization').upsert(
    {
      user_id: userId,
      focus_areas: answers.map((answer) => answer.area),
      focus_details: Object.fromEntries(
        answers.flatMap((answer) => (answer.options.length > 0 ? [[answer.area, answer.options]] : []))
      ),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  )
  if (error) throw error
}

/** The streak length the user is heading for, or null when none is set. */
export async function fetchStreakGoal(supabase: SupabaseClient, userId: string): Promise<number | null> {
  const { data, error } = await supabaseFrom(supabase, 'user_personalization')
    .select('streak_goal')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) {
    console.error('Could not read the streak goal:', error)
    return null
  }
  return parseStreakGoal((data as { streak_goal?: unknown } | null)?.streak_goal)
}

/** Sets the goal; null clears it. Leaves the other answers in the row alone. */
export async function saveStreakGoal(
  supabase: SupabaseClient,
  userId: string,
  goal: number | null
): Promise<void> {
  const { error } = await supabaseFrom(supabase, 'user_personalization').upsert(
    { user_id: userId, streak_goal: goal, updated_at: new Date().toISOString() },
    { onConflict: 'user_id' }
  )
  if (error) throw error
}
