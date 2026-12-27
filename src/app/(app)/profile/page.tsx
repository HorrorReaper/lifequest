import { PageHeader } from '@/components/ui/page-header'
import { FeedbackDialog } from '@/components/feedback/FeedbackDialog'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { streakFromProfile } from '@/lib/streak'
import { fetchSkillXpTotals } from '@/lib/skill-categories'
import { fetchAvatarState } from '@/lib/avatar'
import type { Database } from '@/lib/supabase/database.types'
import { SkillLevels } from '@/components/analytics/SkillLevels'
import { ProfileHero } from '@/components/profile/ProfileHero'
import { AvatarPicker } from '@/components/profile/AvatarPicker'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Settings as SettingsIcon } from 'lucide-react'

export default async function ProfilePage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  const profile = data as Database['public']['Tables']['profiles']['Row'] | null

  if (!profile?.onboarding_complete) redirect('/onboarding')

  const [{ data: cityRowData }, skillTotals, avatarState] = await Promise.all([
    supabase.from('city_states').select('coins').eq('user_id', user.id).single(),
    fetchSkillXpTotals(supabase, user.id),
    fetchAvatarState(supabase, user.id),
  ])
  const coins = (cityRowData as { coins: number } | null)?.coins ?? 0

  const memberSince = new Date(profile.created_at).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
  })

  return (
    <div className="min-h-svh bg-background p-4 pb-20 sm:p-8">
      <div className="max-w-2xl mx-auto space-y-5">
        {/* The tab that leads here is called Profile too; it used to say
            Avatar while the page said Profile. */}
        <PageHeader
          title="Profile"
          description="Your avatar, your progress and your account."
          actions={
            <>
              <FeedbackDialog />
              <Button asChild variant="outline" className="h-11">
                <Link href="/settings">
                  <SettingsIcon className="size-4" />
                  Settings
                </Link>
              </Button>
            </>
          }
        />

        <ProfileHero
          username={profile.username}
          stats={{
            totalXp: profile.total_xp,
            streak: streakFromProfile(profile, new Date()),
            equippedItems: avatarState.equippedItems,
          }}
          bestStreak={profile.best_streak}
          memberSince={memberSince}
        />

        <Card>
          <CardHeader>
            <CardTitle>Avatar</CardTitle>
          </CardHeader>
          <CardContent>
            <AvatarPicker
              userId={user.id}
              initialAvatarState={avatarState}
              initialCoins={coins}
              currentXp={profile.total_xp}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Skills</CardTitle>
          </CardHeader>
          <CardContent>
            <SkillLevels totals={skillTotals} />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
