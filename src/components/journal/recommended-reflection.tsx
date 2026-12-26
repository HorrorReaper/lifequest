import Link from 'next/link'

import { Button } from '@/components/ui/button'
import { IconTile } from '@/components/ui/icon-tile'
import type { JournalTemplate } from '@/lib/types'

interface RecommendedReflectionProps {
  template: JournalTemplate
  /** The recommended kind of reflection was already written today. */
  isRepeat: boolean
  completedToday: number
}

/**
 * The large card at the top of the journal: the one reflection to start now.
 *
 * The dark theme uses the secondary surface instead, because its primary is
 * almost white and a card this size would glare.
 */
export function RecommendedReflection({
  template,
  isRepeat,
  completedToday,
}: RecommendedReflectionProps) {
  return (
    <section
      aria-labelledby="recommended-reflection"
      className="relative overflow-hidden rounded-3xl bg-primary p-5 text-primary-foreground shadow-md sm:p-7 dark:bg-secondary dark:text-secondary-foreground"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-transparent to-black/20"
      />
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
        <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
          <IconTile size="lg" className="bg-current/10">
            {template.icon}
          </IconTile>
          <div className="min-w-0">
            <p className="text-sm font-medium opacity-85">
              {isRepeat ? 'Reflect again' : 'Recommended now'}
            </p>
            <h2
              id="recommended-reflection"
              className="font-heading text-2xl font-semibold tracking-tight break-words"
            >
              {template.name}
            </h2>
            <p className="mt-1 line-clamp-3 text-sm leading-6 opacity-85">
              {template.description ?? 'Begin a focused reflection for today.'}
            </p>
            {completedToday > 0 && (
              <p className="mt-2 text-xs font-medium opacity-85">
                {`${completedToday} reflection${completedToday === 1 ? '' : 's'} already saved today`}
              </p>
            )}
          </div>
        </div>
        <Button
          asChild
          size="lg"
          className="w-full bg-primary-foreground text-primary sm:w-auto sm:px-5 [a]:hover:bg-primary-foreground/90 dark:bg-primary dark:text-primary-foreground dark:[a]:hover:bg-primary/90"
        >
          <Link href={`/journal/new/${template.id}`}>{`Start · +${template.xp_reward} XP`}</Link>
        </Button>
      </div>
    </section>
  )
}
