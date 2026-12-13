import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { DayPlanBlock } from '@/lib/types'
import type { PlanForSync } from './types'

/** Rows per read; PostgREST caps a response at its `max-rows` (1000 by default). */
export const PLANS_PAGE_SIZE = 1000

/** The user's plans dated `today` or later. Throws on any failed read: missing plans would delete their events. */
export async function loadUpcomingPlans(supabase: SupabaseClient, userId: string, today: string): Promise<PlanForSync[]> {
  const plans: PlanForSync[] = []
  for (let from = 0; ; from += PLANS_PAGE_SIZE) {
    const { data, error } = await supabase
      .from('day_plans')
      .select('plan_date, blocks')
      .eq('user_id', userId)
      .gte('plan_date', today)
      .order('plan_date', { ascending: true })
      .range(from, from + PLANS_PAGE_SIZE - 1)
    if (error) throw new Error(`Could not read your plans: ${error.message}`)
    const page = (data ?? []) as { plan_date: string; blocks: unknown }[]
    plans.push(
      ...page.map((row) => ({ planDate: row.plan_date, blocks: (Array.isArray(row.blocks) ? row.blocks : []) as DayPlanBlock[] }))
    )
    if (page.length < PLANS_PAGE_SIZE) break
  }
  return plans
}

/** An IANA time zone the runtime knows, else UTC. */
export function validTimeZone(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return 'UTC'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return value
  } catch {
    return 'UTC'
  }
}

export async function loadProfileTimeZone(supabase: SupabaseClient, userId: string): Promise<string> {
  const { data, error } = await supabase.from('profiles').select('timezone').eq('id', userId).maybeSingle()
  if (error) throw new Error(`Could not read your profile: ${error.message}`)
  return validTimeZone((data as { timezone?: unknown } | null)?.timezone)
}
