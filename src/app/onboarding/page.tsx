// src/app/onboarding/page.tsx

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { OnboardingFlow } from '@/components/onboarding/onboarding-flow'
import { fetchAvatarState, getDefaultAvatarState } from '@/lib/avatar'
import type { OnboardingTemplate } from '@/lib/onboarding'
import type { Database } from '@/lib/supabase/database.types'

export default async function OnboardingPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const [{ data }, { data: templateRows }, avatarState] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).single(),
    supabase
      .from('journal_templates')
      .select('id, name, description, entry_type, xp_reward')
      .eq('is_system', true)
      .eq('is_active', true)
      .order('sort_order', { ascending: true }),
    // The avatar's look is one optional question; it must not stop the rest.
    fetchAvatarState(supabase, user.id).catch((error) => {
      console.error('Failed to load the avatar for onboarding:', error)
      return getDefaultAvatarState()
    }),
  ])
  const profile = data as Database['public']['Tables']['profiles']['Row'] | null

  // Existing accounts never see this flow again, so nothing they have is
  // touched by it.
  if (profile?.onboarding_complete) redirect('/dashboard')

  return (
    // Plain background on purpose; the trail scene is the colour.
    <div className="flex min-h-svh justify-center bg-background sm:items-center sm:py-8">
      <OnboardingFlow
        userId={user.id}
        currentName={profile?.username ?? user.user_metadata?.full_name ?? ''}
        equippedItems={avatarState.equippedItems}
        templates={(templateRows ?? []) as OnboardingTemplate[]}
      />
    </div>
  )
}
