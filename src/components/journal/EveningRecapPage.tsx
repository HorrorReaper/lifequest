'use client'

import { useRouter } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Check } from 'lucide-react'
import { promptDisplay } from '@/components/prompts/display-font'
import { CampfireScene } from '@/components/scene/CampfireScene'
import { Button } from '@/components/ui/button'
import { CountUp } from '@/components/ui/count-up'
import type { EveningRecap, RecapFact } from '@/lib/evening-recap'
import { useUserStore } from '@/lib/stores/user-store'
import { cn } from '@/lib/utils'
import { enter, useCompletionEntrance } from './completion-entrance'

interface EveningRecapPageProps {
  recap: EveningRecap
  templateName: string
  xpEarned: number
  /** Planning tomorrow; without it the way back leads. */
  nextAction?: { href: string; label: string } | null
  returnTo?: { href: string; label: string } | null
}

/**
 * The page a new Evening Review ends on instead of `JournalComplete`: the
 * hiker by the campfire tells the day back (docs/features/journal.md,
 * "Evening recap"). A whole screen on phones, a card from `sm`. Waits for
 * celebrations the same way `JournalComplete` does.
 */
export function EveningRecapPage({
  recap,
  templateName,
  xpEarned,
  nextAction = null,
  returnTo = null,
}: EveningRecapPageProps) {
  const router = useRouter()
  const reduceMotion = useReducedMotion()
  const equippedItems = useUserStore((s) => s.equippedItems)
  const { played, announced, titleRef } = useCompletionEntrance()
  const wayBack = returnTo ?? { href: '/dashboard', label: 'Dashboard' }
  const main = nextAction ?? wayBack

  let part = 0
  const next = () => enter(0.2 + part++ * 0.12, reduceMotion)

  return (
    <main className="flex min-h-svh flex-col bg-card sm:items-center sm:justify-center sm:bg-transparent sm:px-4 sm:py-8">
      {/* Kept mounted: a live region only announces text that changes inside it. */}
      <span role="status" className="sr-only">
        {announced ? `${templateName} saved.${xpEarned > 0 ? ` +${xpEarned} XP` : ''}` : ''}
      </span>

      {/* Remounted when it starts playing, so the motion runs from the top in view. */}
      <div
        key={played ? 'played' : 'waiting'}
        data-testid="evening-recap"
        aria-hidden={played ? undefined : true}
        className={cn(
          'flex w-full flex-1 flex-col overflow-hidden bg-card sm:min-h-[min(46rem,calc(100svh-4rem))] sm:max-w-[25rem] sm:flex-none sm:rounded-[1.75rem] sm:shadow-xl sm:ring-1 sm:ring-border',
          !played && 'invisible'
        )}
      >
        <div className="relative min-h-[min(15rem,34svh)] flex-1">
          <CampfireScene equippedItems={equippedItems} />
          <p className="relative flex justify-between gap-3 px-5 pt-[max(1.25rem,env(safe-area-inset-top,0px))] text-sm font-medium text-[#f6efdc]">
            <span className="truncate">{templateName} saved</span>
            {xpEarned > 0 && (
              <span className="shrink-0 font-bold">
                {played && <CountUp to={xpEarned} delay={0.4} format={(n) => `+${n} XP`} />}
              </span>
            )}
          </p>
        </div>

        <div className="relative shrink-0 px-5 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
          <motion.h1
            ref={titleRef}
            tabIndex={-1}
            {...next()}
            className={cn(
              promptDisplay,
              'text-[1.6875rem] leading-[1.12] text-balance wrap-anywhere outline-none trail-mode:text-primary'
            )}
          >
            {recap.title}
          </motion.h1>
          {recap.text && (
            <motion.p {...next()} className="mt-2 text-pretty wrap-anywhere text-muted-foreground">
              {recap.text}
            </motion.p>
          )}

          {recap.facts.length > 0 && (
            <ul className="mt-3 divide-y">
              {recap.facts.map((fact) => (
                <motion.li key={`${fact.detail}:${fact.title}`} {...next()} className="flex items-center gap-3 py-2.5">
                  <FactMark kind={fact.kind} />
                  <div className="min-w-0">
                    <p className="line-clamp-2 leading-tight font-semibold wrap-anywhere">{fact.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-sm leading-snug wrap-anywhere text-muted-foreground">
                      {fact.detail}
                    </p>
                  </div>
                </motion.li>
              ))}
            </ul>
          )}

          {recap.tomorrow && (
            <motion.div {...next()} className="mt-3 rounded-2xl bg-secondary px-4 py-3 text-secondary-foreground">
              <p className="text-sm opacity-80">Your words for tomorrow</p>
              <p className="mt-0.5 line-clamp-3 leading-snug font-semibold wrap-anywhere">{recap.tomorrow}</p>
            </motion.div>
          )}

          <motion.div {...enter(0.2 + part * 0.12, reduceMotion, 0)} className="mt-5">
            <Button
              type="button"
              className="h-13 w-full rounded-2xl text-base font-semibold sm:h-13"
              onClick={() => router.push(main.href)}
            >
              {main.label}
            </Button>
            {nextAction && (
              <Button
                type="button"
                variant="ghost"
                className="mt-1 h-11 w-full rounded-xl text-base sm:h-11"
                onClick={() => router.push(wayBack.href)}
              >
                {wayBack.label}
              </Button>
            )}
          </motion.div>
        </div>
      </div>
    </main>
  )
}

function FactMark({ kind }: { kind: RecapFact['kind'] }) {
  return kind === 'done' ? (
    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
      <Check aria-hidden="true" className="size-4" strokeWidth={3} />
      <span className="sr-only">Done:</span>
    </span>
  ) : (
    <span className="flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-muted-foreground text-muted-foreground">
      <ArrowRight aria-hidden="true" className="size-3.5" strokeWidth={2.5} />
      <span className="sr-only">Open:</span>
    </span>
  )
}
