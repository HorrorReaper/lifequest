'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion, useReducedMotion, type MotionProps } from 'framer-motion'
import { Building2, Flame, ListChecks } from 'lucide-react'
import { useUserStore } from '@/lib/stores/user-store'
import { Button } from '@/components/ui/button'
import { CountUp } from '@/components/ui/count-up'
import {
  CelebrationGlow,
  CelebrationParticles,
  CelebrationRing,
} from '@/components/ui/celebration-overlay'
import { cn } from '@/lib/utils'

export type JournalCompleteMode = 'new' | 'first' | 'edit'

interface JournalCompleteProps {
  /** The template's emoji, shown in the ring. */
  icon: string
  templateName: string
  xpEarned: number
  mode: JournalCompleteMode
  returnTo?: { href: string; label: string } | null
  /**
   * The step that naturally follows this journal, shown first after a new
   * entry (the Evening Review leads to planning tomorrow). It does not
   * change where closing the form goes; that stays `returnTo`.
   */
  nextAction?: { href: string; label: string } | null
}

const FIRST_ENTRY_STEPS = [
  {
    icon: ListChecks,
    title: 'Tasks & habits',
    description: 'Add what you want to keep showing up for.',
  },
  {
    icon: Flame,
    title: 'Come back tomorrow',
    description: 'Journaling daily is what builds your streak.',
  },
  {
    icon: Building2,
    title: 'Your city',
    description: 'XP and coins from today are already waiting there.',
  },
]

function copyFor(mode: JournalCompleteMode, templateName: string) {
  switch (mode) {
    case 'first':
      return {
        eyebrow: 'Reflection saved',
        title: 'Your first reflection is saved',
        text: "That's the loop: reflect, act, grow. Here's where the rest of it lives.",
      }
    case 'edit':
      return {
        eyebrow: 'Changes saved',
        title: `${templateName} updated`,
        text: 'Your journal entry is updated. The XP it earned stays as it was.',
      }
    default:
      return {
        eyebrow: 'Reflection saved',
        title: `${templateName} complete`,
        text: "Your journal entry is stored. Take the next useful action when you're ready.",
      }
  }
}

/**
 * A part that fades up at `delay` seconds after the page starts playing.
 * Under reduced motion every part fades in plainly and together.
 */
function enter(delay: number, reduceMotion: boolean | null, rise = 8): MotionProps {
  if (reduceMotion) {
    return { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2 } }
  }
  return {
    initial: { opacity: 0, y: rise },
    animate: { opacity: 1, y: 0 },
    transition: { delay, duration: 0.45, ease: 'easeOut' },
  }
}

/**
 * The page a journal ends on: the template's icon springs into a ring with
 * the same glow, burst and pulse as the level-up and streak celebrations,
 * then the text, the XP counting up, and the ways on. An edit is quieter: no
 * glow, burst, pulse or XP.
 *
 * A streak, challenge-day or level-up celebration raised by the same save
 * opens on top. Until all of them are closed the page stays invisible and
 * still: its text and buttons are in the page but hidden, and the ring,
 * burst and XP count are not mounted yet. Then it plays once (the moment is
 * latched, so a later celebration never hides it again), announces itself and
 * moves focus to the title.
 */
export function JournalComplete({
  icon,
  templateName,
  xpEarned,
  mode,
  returnTo = null,
  nextAction = null,
}: JournalCompleteProps) {
  const router = useRouter()
  const reduceMotion = useReducedMotion()
  const celebrationOpen = useUserStore(
    (s) => s.pendingStreak !== null || s.pendingChallengeDay !== null || s.pendingLevelUp !== null
  )
  const [played, setPlayed] = useState(!celebrationOpen)
  // Adjusting state while rendering, the way React documents for state that
  // follows a changing input; it only ever flips once.
  if (!played && !celebrationOpen) setPlayed(true)

  // The live region starts empty and is filled once the page plays: screen
  // readers generally skip text that is already there when a region is inserted.
  const [announced, setAnnounced] = useState(false)
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!played) return
    // The Save button that was focused is gone; land on the title instead.
    titleRef.current?.focus({ preventScroll: true })
    const timer = setTimeout(() => setAnnounced(true), 100)
    return () => clearTimeout(timer)
  }, [played])

  const copy = copyFor(mode, templateName)
  const celebrate = mode !== 'edit'
  const showXp = celebrate && xpEarned > 0
  const announcement = showXp ? `${copy.eyebrow}. +${xpEarned} XP` : `${copy.eyebrow}.`

  return (
    <div className="relative -mx-4 overflow-x-clip px-4 sm:-mx-8 sm:px-8">
      {/* Kept mounted: a live region only announces text that changes inside it. */}
      <span role="status" className="sr-only">
        {announced ? announcement : ''}
      </span>

      {/* Remounted when it starts playing, so the motion runs from the top in view. */}
      <div
        key={played ? 'played' : 'waiting'}
        data-testid="journal-complete"
        aria-hidden={played ? undefined : true}
        className={cn(
          'mx-auto flex max-w-xl flex-col items-center py-6 text-center sm:py-10',
          !played && 'invisible'
        )}
      >
        <div aria-hidden="true" className="relative flex size-28 items-center justify-center">
          {played && celebrate && <CelebrationGlow opacity={0.08} scale={1.6} />}
          {played && celebrate && <CelebrationParticles />}
          {played && <CelebrationRing badge={icon} pulse={celebrate} pulseRepeat={1} />}
        </div>

        <motion.p
          {...enter(0.35, reduceMotion, 8)}
          className="mt-7 text-xs font-semibold uppercase tracking-[0.2em] text-primary"
        >
          {copy.eyebrow}
        </motion.p>
        <motion.h2
          ref={titleRef}
          tabIndex={-1}
          {...enter(0.45, reduceMotion)}
          className="mt-2 font-heading text-2xl font-semibold tracking-tight outline-none"
        >
          {copy.title}
        </motion.h2>
        <motion.p
          {...enter(0.55, reduceMotion)}
          className="mt-2 max-w-md text-sm leading-6 text-muted-foreground"
        >
          {copy.text}
        </motion.p>

        {showXp && (
          <motion.div
            {...enter(0.7, reduceMotion)}
            className="mt-5 rounded-full border bg-background px-4 py-1.5 text-sm font-semibold text-primary"
          >
            {played && <CountUp to={xpEarned} delay={0.85} format={(n) => `+${n} XP`} />}
          </motion.div>
        )}

        {mode === 'first' && (
          <motion.div
            {...enter(1.0, reduceMotion)}
            className="mt-6 grid w-full gap-2 text-left sm:grid-cols-3"
          >
            {FIRST_ENTRY_STEPS.map(({ icon: StepIcon, title, description }) => (
              <div key={title} className="rounded-xl border bg-muted/30 p-3">
                <StepIcon className="size-4 text-primary" />
                <p className="mt-2 text-xs font-semibold">{title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p>
              </div>
            ))}
          </motion.div>
        )}

        <motion.div
          {...enter(1.4, reduceMotion, 0)}
          className="mt-8 flex w-full flex-col gap-3 sm:w-auto"
        >
          {mode === 'new' && nextAction && (
            <Button className="w-full" onClick={() => router.push(nextAction.href)}>
              {nextAction.label}
            </Button>
          )}
          <div className="flex w-full flex-col gap-3 sm:flex-row">
            {mode === 'first' ? (
              <Button className="w-full" onClick={() => router.push('/dashboard?welcome=1')}>
                See your dashboard
              </Button>
            ) : (
              <>
                <Button variant="outline" onClick={() => router.push('/journal')}>
                  Back to Journal
                </Button>
                {returnTo ? (
                  <Button
                    variant={mode === 'new' && nextAction ? 'outline' : 'default'}
                    onClick={() => router.push(returnTo.href)}
                  >
                    {returnTo.label}
                  </Button>
                ) : (
                  <Button
                    variant={mode === 'new' && nextAction ? 'outline' : 'default'}
                    onClick={() => router.push('/dashboard')}
                  >
                    Dashboard
                  </Button>
                )}
              </>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  )
}
