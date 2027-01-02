import type { SupabaseClient } from '@supabase/supabase-js'
import { recordStreakDay, type RecordStreakDayResult } from '@/lib/streak-day'
import { supabaseInsert } from '@/lib/supabase/helpers'
import { DAILY_PLAN_XP } from '@/lib/today-plan'

/**
 * Settles a confirmed daily plan: its XP, once per plan, and the day for the
 * streak.
 *
 * A day has one `day_plans` row, so an `xp_events` row pointing at it means
 * the day was already paid, however often the ritual is run again. Without a
 * plan id, or when that cannot be checked, only the streak is counted.
 */
export async function recordPlannedDay(
  supabase: SupabaseClient,
  { userId, date, planId }: { userId: string; date: string; planId: string | null }
): Promise<RecordStreakDayResult> {
  const xp = planId ? await payForPlan(supabase, userId, planId) : 0
  return recordStreakDay(supabase, { userId, today: date, xp, sourceId: planId })
}

/** Writes the plan's XP event unless it has one. Any failure pays nothing and never stops the streak. */
async function payForPlan(supabase: SupabaseClient, userId: string, planId: string): Promise<number> {
  try {
    const { data, error } = await supabase
      .from('xp_events')
      .select('id')
      .eq('user_id', userId)
      .eq('source_type', 'daily_plan')
      .eq('source_id', planId)
      .limit(1)
    if (error) throw error
    if ((data ?? []).length > 0) return 0

    const { error: insertError } = await supabaseInsert(supabase, 'xp_events', {
      user_id: userId,
      source_type: 'daily_plan',
      source_id: planId,
      xp_amount: DAILY_PLAN_XP,
      description: 'Planned the day',
    })
    if (insertError) throw insertError
    return DAILY_PLAN_XP
  } catch (error) {
    console.error('Failed to record the plan XP', error)
    return 0
  }
}
