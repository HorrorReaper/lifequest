'use client'

import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { promptDisplay } from '@/components/prompts/display-font'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { saveStreakGoal } from '@/lib/personalization'
import { useUserStore } from '@/lib/stores/user-store'
import type { StreakCelebration } from '@/lib/streak'
import { activeStreakGoal, stopBonus, streakMoment, streakStops } from '@/lib/streak-goal'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { DayScene, TrailScene } from './StreakScenes'
import styles from './streak-trail.module.css'

/**
 * The streak as a trail: celebrates day one and every reached goal, and lets
 * the user pick how far to go next (docs/features/gamification.md, "Streak
 * goal"). Days in between get the small `StreakOverlay` instead.
 *
 * Mounted once in the (app) layout. Opens for a pending streak celebration,
 * after a challenge-day one, or by hand from the top bar's flame and the
 * dashboard (`streakTrailOpen`).
 */
export function StreakTrailOverlay({ userId }: { userId: string }) {
  const pendingStreak = useUserStore((s) => s.pendingStreak)
  const pendingGoal = useUserStore((s) => s.pendingStreakGoal)
  const waiting = useUserStore((s) => s.pendingChallengeDay !== null)
  const openedByHand = useUserStore((s) => s.streakTrailOpen)
  const closeRef = useRef<() => void>(() => {})

  const celebrating =
    pendingStreak !== null && streakMoment(pendingStreak, pendingGoal) !== 'another_day' && !waiting

  return (
    <Dialog
      open={celebrating || (openedByHand && pendingStreak === null)}
      // A stray click next to the card must not skip day one.
      disablePointerDismissal
      onOpenChange={(open) => {
        if (!open) closeRef.current()
      }}
    >
      <DialogContent
        showCloseButton={false}
        overlayClassName="bg-black/50"
        // After a save the button that had focus is gone; the page underneath
        // (the journal's completion page) takes the focus itself.
        finalFocus={openedByHand}
        className="block h-dvh max-w-none overflow-hidden rounded-none p-0 text-base ring-0 sm:h-[min(47rem,calc(100svh-3rem))] sm:max-w-[25rem] sm:rounded-[1.75rem]"
      >
        <StreakTrail userId={userId} celebration={celebrating ? pendingStreak : null} closeRef={closeRef} />
      </DialogContent>
    </Dialog>
  )
}

interface StreakTrailProps {
  userId: string
  /** What is being celebrated, or null when opened by hand. */
  celebration: StreakCelebration | null
  /** Filled with what closing means right now, for Escape. */
  closeRef: { current: () => void }
}

type Step = 'day' | 'pick' | 'planted'

/** "Today" and the short names of the six days after it. */
function comingWeek(now: Date): string[] {
  return Array.from({ length: 7 }, (_, index) =>
    index === 0
      ? 'Today'
      : new Date(now.getFullYear(), now.getMonth(), now.getDate() + index).toLocaleDateString('en-US', {
          weekday: 'short',
        })
  )
}

function StreakTrail({ userId, celebration: initialCelebration, closeRef }: StreakTrailProps) {
  // Taken once, when the trail opens: the store moves on while it closes.
  const [celebration] = useState(initialCelebration)
  const [streak] = useState(() => celebration?.to ?? useUserStore.getState().currentStreak)
  const [week] = useState(() => comingWeek(new Date()))
  const equippedItems = useUserStore((s) => s.equippedItems)
  const storedGoal = useUserStore((s) => s.streakGoal)
  const { setStreakGoal, clearStreakExtended, setStreakTrailOpen } = useUserStore.getState()
  const reduceMotion = useReducedMotion()

  const stops = streakStops(streak)
  const dayOne = celebration?.to === 1
  // On day one the goal of the last streak is only a suggestion; it counts
  // again once the flag is planted anew.
  const [planted, setPlanted] = useState(() => (celebration ? null : activeStreakGoal(storedGoal, streak)))
  const [picked, setPicked] = useState(() => (stops.some((stop) => stop.days === storedGoal) ? storedGoal : null))
  const [step, setStep] = useState<Step>(celebration ? 'day' : planted ? 'planted' : 'pick')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const titleRef = useRef<HTMLHeadingElement>(null)
  const shownStep = useRef(step)
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    titleRef.current?.focus({ preventScroll: true })
  }, [step])

  function close() {
    if (dayOne && planted === null && storedGoal !== null) {
      // "Not now" on day one: the old goal must not come back on its own.
      setStreakGoal(null)
      saveStreakGoal(createClient(), userId, null).catch((cause) =>
        console.error('Could not clear the streak goal:', cause)
      )
    }
    clearStreakExtended()
    setStreakTrailOpen(false)
  }

  useEffect(() => {
    closeRef.current = close
  })

  async function save(goal: number | null) {
    setSaving(true)
    setError(null)
    try {
      await saveStreakGoal(createClient(), userId, goal)
    } catch (cause) {
      console.error('Could not save the streak goal:', cause)
      setError('Your flag could not be saved. Please try again.')
      return
    } finally {
      setSaving(false)
    }
    setStreakGoal(goal)
    setPlanted(goal)
    if (goal === null) {
      clearStreakExtended()
      setStreakTrailOpen(false)
    } else {
      setStep('planted')
    }
  }

  const goalLine = picked === null ? '' : `Reach your flag for +${stopBonus(picked)} XP.`
  const copy = {
    day: dayOne
      ? { title: 'Day 1', text: 'Your streak has started. Come back tomorrow to keep it going.' }
      : {
          title: `${streak} days`,
          text: `You reached your flag${celebration?.usedFreeze ? ' with a streak freeze' : ''}. +${celebration?.bonusXp ?? 0} XP`,
        },
    pick: {
      title: dayOne ? 'How far do you want to go first?' : 'How far do you want to go next?',
      text: 'Pick a stop on the trail.',
    },
    planted: celebration
      ? { title: 'See you tomorrow!', text: `Day ${streak} of ${picked}. ${goalLine}` }
      : { title: `Day ${streak} of ${picked}`, text: goalLine },
  }[step]

  const main = {
    day: {
      label: stops.length === 0 ? 'Continue' : dayOne ? 'Pick my first goal' : 'Pick the next stop',
      act: () => (stops.length === 0 ? close() : setStep('pick')),
    },
    pick: {
      label: picked === null ? 'Choose a stop first' : saving ? 'Planting…' : 'Plant my flag',
      act: () => void save(picked),
    },
    planted: { label: celebration ? 'Continue' : 'Done', act: close },
  }[step]

  const quiet =
    step === 'planted'
      ? { label: 'Move the flag', act: () => setStep('pick') }
      : step === 'pick' && planted !== null
        ? { label: 'Remove my flag', act: () => void save(null) }
        : stops.length > 0
          ? { label: 'Not now', act: close }
          : null

  return (
    <div className={cn(styles.sky, 'flex h-full flex-col overflow-x-hidden overflow-y-auto')}>
      <header className="relative z-10 min-h-[8.75rem] shrink-0 px-5 pt-[max(1.75rem,env(safe-area-inset-top,0px))] text-center">
        <DialogTitle
          ref={titleRef}
          tabIndex={-1}
          className={cn(
            promptDisplay,
            'text-balance text-[var(--title)] outline-none',
            step === 'day' ? 'text-6xl leading-none' : 'text-[1.75rem] leading-[1.1]'
          )}
        >
          {copy.title}
        </DialogTitle>
        <DialogDescription className="mx-auto mt-2 max-w-[17rem] text-base text-balance text-[var(--ink-soft)]">
          {copy.text}
        </DialogDescription>
      </header>

      <div className="relative min-h-[19rem] flex-1">
        <AnimatePresence initial={false}>
          <motion.div
            key={step === 'day' ? 'day' : 'trail'}
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.5 }}
          >
            {step === 'day' ? (
              <DayScene equippedItems={equippedItems} week={dayOne ? week : undefined} flag={!dayOne} />
            ) : (
              <TrailScene
                equippedItems={equippedItems}
                stops={stops}
                picked={picked}
                onPick={step === 'pick' ? setPicked : undefined}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <footer className="relative z-10 shrink-0 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
        {error && (
          <p role="alert" className="mb-2 rounded-xl bg-[var(--pill)] px-3 py-2 text-center text-sm text-[var(--pill-ink)]">
            {error}
          </p>
        )}
        <Button
          type="button"
          className="h-13 w-full rounded-2xl text-base font-semibold disabled:bg-[#4d7058] disabled:text-[#fbf6e6] disabled:opacity-100 sm:h-13 dark:disabled:bg-[#3d5a48]"
          disabled={saving || (step === 'pick' && picked === null)}
          onClick={main.act}
        >
          {main.label}
        </Button>
        {quiet && (
          <button
            type="button"
            disabled={saving}
            onClick={quiet.act}
            className="mt-1 h-11 w-full cursor-pointer rounded-xl font-medium text-[var(--ink)] outline-offset-[-4px] focus-visible:outline-3 focus-visible:outline-[var(--title)]"
          >
            {quiet.label}
          </button>
        )}
      </footer>
    </div>
  )
}
