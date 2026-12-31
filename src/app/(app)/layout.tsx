// src/app/(app)/layout.tsx

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { LevelUpOverlay } from '@/components/ui/level-up-overlay'
import { StreakOverlay } from '@/components/ui/streak-overlay'
import { StreakTrailOverlay } from '@/components/streak/StreakTrailOverlay'
import { ChallengeDayOverlay } from '@/components/challenges/ChallengeDayOverlay'
import { AppShell } from '@/components/layout/app-shell'
import { isPreviewingAsUser, showAdminUi } from '@/lib/admin'
import { PreviewAsUserBanner } from '@/components/layout/PreviewAsUserBanner'
import { PREVIEW_BANNER_HEIGHT } from '@/components/layout/preview-banner-height'
import { fetchShellStats } from '@/lib/shell-stats'
import { NotionSyncFlag } from '@/components/integrations/NotionSyncFlag'
import { notionSyncEnabled } from '@/lib/integrations/notion/enabled'
import { CalendarSyncFlag } from '@/components/integrations/CalendarSyncFlag'
import { calendarSyncEnabled } from '@/lib/integrations/google-calendar/enabled'

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const [showAdmin, previewing, stats, notionSync, calendarSync] = await Promise.all([
    showAdminUi(user),
    isPreviewingAsUser(),
    fetchShellStats(supabase, user.id),
    notionSyncEnabled(user),
    calendarSyncEnabled(user),
  ])

  return (
    <div
      // Tells the sticky top bar how tall the preview banner above it is, so
      // it sticks beneath it rather than behind it.
      style={
        previewing
          ? ({ '--preview-banner-height': PREVIEW_BANNER_HEIGHT } as React.CSSProperties)
          : undefined
      }
    >
      {previewing && <PreviewAsUserBanner />}
      <AppShell isAdmin={showAdmin} initialStats={stats}>
        {children}
        <NotionSyncFlag enabled={notionSync} />
        <CalendarSyncFlag enabled={calendarSync} />
        <ChallengeDayOverlay />
        <StreakOverlay />
        <StreakTrailOverlay userId={user.id} />
        <LevelUpOverlay />
      </AppShell>
    </div>
  )
}
