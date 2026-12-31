import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAvatarState, getDefaultAvatarState, type EquippedItems } from '@/lib/avatar'
import { fetchStreakGoal } from '@/lib/personalization'
import { streakFromProfile, type ProfileStreakRow } from '@/lib/streak'

/**
 * What the app shell shows on every page: the top bar's level, XP, coins and
 * streak, the avatar head in the bottom nav, and the streak goal the streak's
 * trail and the dashboard read.
 */
export interface ShellStats {
  totalXp: number
  streak: number
  coins: number
  equippedItems: EquippedItems
  /** The stored goal, reached or not; see `activeStreakGoal`. */
  streakGoal: number | null
}

export function getDefaultShellStats(): ShellStats {
  return {
    totalXp: 0,
    streak: 0,
    coins: 0,
    equippedItems: getDefaultAvatarState().equippedItems,
    streakGoal: null,
  }
}

/**
 * Loaded by the (app) layout on every request, so each part degrades to its
 * default on failure rather than taking every page down with it. The bar is
 * chrome; a missing number is better than a broken app.
 */
export async function fetchShellStats(
  supabase: SupabaseClient,
  userId: string,
  now: Date = new Date()
): Promise<ShellStats> {
  const defaults = getDefaultShellStats()

  const [profileRes, cityRes, equippedItems, streakGoal] = await Promise.all([
    supabase
      .from('profiles')
      .select('total_xp, current_streak, last_journal_date, streak_freezes, timezone')
      .eq('id', userId)
      .maybeSingle(),
    supabase.from('city_states').select('coins').eq('user_id', userId).maybeSingle(),
    fetchAvatarState(supabase, userId)
      .then((state) => state.equippedItems)
      .catch((error) => {
        console.error('Failed to load avatar for the shell:', error)
        return defaults.equippedItems
      }),
    fetchStreakGoal(supabase, userId),
  ])

  const profile = profileRes.data as ({ total_xp: number | null } & ProfileStreakRow) | null
  const city = cityRes.data as { coins: number | null } | null

  return {
    totalXp: profile?.total_xp ?? defaults.totalXp,
    // The stored streak only moves when an entry is saved; after a missed day
    // it is shown as 0 rather than as the length the next entry will reset.
    streak: profile ? streakFromProfile(profile, now) : defaults.streak,
    coins: city?.coins ?? defaults.coins,
    equippedItems,
    streakGoal,
  }
}
