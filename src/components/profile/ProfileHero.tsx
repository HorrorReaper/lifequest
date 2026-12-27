'use client'

import { Fraunces } from 'next/font/google'
import { DashboardHeroScene } from '@/components/dashboard/DashboardHeroScene'
import { AvatarFigure } from '@/components/profile/AvatarFigure'
import { useTheme } from '@/components/providers/theme-provider'
import { LevelBar } from '@/components/ui/level-bar'
import { getLevel, getXpProgress } from '@/lib/gamification'
import type { ShellStats } from '@/lib/shell-stats'
import { useUserStore } from '@/lib/stores/user-store'
import { cn } from '@/lib/utils'

const fraunces = Fraunces({ subsets: ['latin'], weight: ['600'] })

interface ProfileHeroProps {
  username: string | null
  stats: Pick<ShellStats, 'totalXp' | 'streak' | 'equippedItems'>
  bestStreak: number
  memberSince: string
}

const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`

/**
 * The top of the profile: the player's avatar in the dashboard's landscape,
 * the way to the next level, and three facts about the account.
 *
 * The scene stands still and is fully grown; only the dashboard ties it to the
 * day's progress. Coins are left to the top bar and the picker below.
 */
export function ProfileHero({ username, stats, bestStreak, memberSince }: ProfileHeroProps) {
  const { theme } = useTheme()
  // Gear put on in the picker below shows here at once. Until the shell has
  // filled the store, the server's values are what is known.
  const synced = useUserStore((state) => state.shellSynced)
  const liveItems = useUserStore((state) => state.equippedItems)
  const equippedItems = synced ? liveItems : stats.equippedItems

  const level = getLevel(stats.totalXp)
  const progress = getXpProgress(stats.totalXp)

  const facts = [
    { label: 'Streak', value: days(stats.streak) },
    { label: 'Best streak', value: days(Math.max(bestStreak, stats.streak)) },
    { label: 'Member since', value: memberSince },
  ]

  return (
    <section
      aria-labelledby="profile-name"
      className="overflow-hidden rounded-2xl border bg-card shadow-sm"
    >
      <div className="relative h-36 sm:h-40">
        <DashboardHeroScene stage={2} pace={0} className="absolute inset-0" />
        <h2
          id="profile-name"
          className={cn(
            'relative z-10 line-clamp-2 max-w-[62%] pt-4 pl-4 text-2xl leading-tight wrap-break-word sm:pt-5 sm:pl-5 sm:text-3xl',
            theme === 'trail' ? fraunces.className : 'font-heading font-semibold'
          )}
        >
          {username ?? 'Adventurer'}
        </h2>
        <div data-slot="profile-avatar" className="absolute bottom-1 left-[66%] z-10">
          <AvatarFigure
            equippedItems={equippedItems}
            pose="greet"
            decorative
            className="h-24 w-auto text-primary sm:h-28"
          />
        </div>
      </div>

      <div className="space-y-2 p-4 sm:px-5">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span className="font-semibold">Level {level}</span>
          <span className="text-muted-foreground tabular-nums">
            {Math.max(0, progress.next - stats.totalXp)} XP to level {level + 1}
          </span>
        </div>
        <LevelBar level={level} pct={progress.pct} className="h-2" />
      </div>

      <dl className="grid grid-cols-3 divide-x border-t">
        {facts.map((fact) => (
          <div key={fact.label} className="px-2 py-3 text-center">
            <dt className="text-xs text-muted-foreground">{fact.label}</dt>
            <dd className="text-sm font-semibold">{fact.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
