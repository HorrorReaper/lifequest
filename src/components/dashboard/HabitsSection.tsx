'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, ChevronDown, Flame, Loader2, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { createHabit, setHabitLogCompletion } from '@/lib/habits'
import { applyHabitCheckInReward } from '@/lib/habit-check-in'
import { useUserStore } from '@/lib/stores/user-store'
import { openHabitsFirst, type DashboardHabit } from '@/lib/dashboard-habits'
import { playTickSound } from '@/lib/check-sound'
import { completesHabitDay } from '@/lib/habit-day-complete'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { ClickableSection } from '@/components/dashboard/ClickableSection'
import { SectionAddButton } from '@/components/dashboard/SectionAddButton'
import { SectionStatHeader } from '@/components/dashboard/SectionStatHeader'
import {
  HabitEditorDialog,
  type HabitEditorValue,
} from '@/components/habits/HabitEditorDialog'
import {
  DAY_COMPLETE_BAR_CLASS,
  DAY_COMPLETE_CHECK_CLASS,
  DAY_COMPLETE_ROW_CLASS,
  DayCompleteAnnouncer,
  DayCompleteBadge,
  dayCompleteWave,
  useDayCompleteCelebration,
} from '@/components/habits/day-complete'

interface HabitsSectionProps {
  userId: string
  today: string
  habits: DashboardHabit[]
}

const HABITS_PREVIEW_COUNT = 5

/**
 * Every habit, checkable in place.
 *
 * Fed entirely by server props and holding only optimistic state, so the home
 * screen never shows a loading spinner where the day's habits should be.
 */
export function HabitsSection({ userId, today, habits }: HabitsSectionProps) {
  const [supabase] = useState(() => createClient())
  const router = useRouter()
  const addXp = useUserStore((state) => state.addXp)
  const setCoins = useUserStore((state) => state.setCoins)

  const [completedIds, setCompletedIds] = useState<Set<string>>(
    () => new Set(habits.filter((habit) => habit.completed).map((habit) => habit.id))
  )
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorSaving, setEditorSaving] = useState(false)
  const [editorError, setEditorError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const reduceMotion = useReducedMotion()
  const dayComplete = useDayCompleteCelebration(userId, today)

  async function handleCreate(value: HabitEditorValue) {
    setEditorSaving(true)
    setEditorError(null)
    try {
      await createHabit(supabase, userId, { ...value, sortOrder: habits.length })
      setEditorOpen(false)
      window.dispatchEvent(new CustomEvent('lifequest-data-updated'))
      router.refresh()
    } catch (createError) {
      // createHabit rejects an active duplicate name itself, and
      // DuplicateHabitError already carries a readable message -- so this
      // needs no name check of its own.
      setEditorError(
        createError instanceof Error && createError.message
          ? createError.message
          : 'Could not create the habit.'
      )
    } finally {
      setEditorSaving(false)
    }
  }

  const doneCount = habits.filter((habit) => completedIds.has(habit.id)).length
  const allDone = habits.length > 0 && doneCount === habits.length
  // From the optimistic set, so a ticked habit drops to the bottom on the tap
  // itself rather than after the save; the preview's first rows are then
  // always the habits still left to do.
  const orderedHabits = openHabitsFirst(habits, completedIds)

  async function toggleHabit(habit: DashboardHabit) {
    if (busyId) return

    const wasCompleted = completedIds.has(habit.id)
    const completed = !wasCompleted
    const completesDay = completesHabitDay({
      doneBefore: doneCount,
      doneAfter: completed ? doneCount + 1 : doneCount - 1,
      total: habits.length,
    })

    setBusyId(habit.id)
    setError(null)
    // With the optimistic tick, so the wave starts on the tap itself.
    if (completed) playTickSound()
    if (completesDay) dayComplete.celebrate()
    setCompletedIds((current) => {
      const next = new Set(current)
      if (completed) next.add(habit.id)
      else next.delete(habit.id)
      return next
    })

    try {
      await setHabitLogCompletion(supabase, {
        userId,
        habitId: habit.id,
        date: today,
        completed,
      })

      try {
        const outcome = await applyHabitCheckInReward(supabase, {
          habitId: habit.id,
          date: today,
          completed,
          wasCompleted,
          streak: habit.streakThroughYesterday + 1,
          skillCategory: habit.skillCategory,
        })
        if (outcome) {
          addXp(outcome.xpDelta, outcome.totalXp - outcome.xpDelta)
          setCoins(outcome.coins)
        }
      } catch (rewardError) {
        // The check-in itself is saved; only the reward failed. Matches how
        // /habits treats this -- do not roll the row back over it.
        console.error('Failed to apply habit check-in reward', rewardError)
      }

      window.dispatchEvent(new CustomEvent('lifequest-data-updated'))
      router.refresh()
    } catch (saveError) {
      if (completesDay) dayComplete.cancel()
      setCompletedIds((current) => {
        const next = new Set(current)
        if (wasCompleted) next.add(habit.id)
        else next.delete(habit.id)
        return next
      })
      setError(
        saveError instanceof Error && saveError.message
          ? saveError.message
          : `Could not update ${habit.name}.`
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <ClickableSection href="/habits" className="rounded-2xl border bg-card p-5">
      {/* Empty, the section's own "Add habit" button is the way in; a count
          and a second one up here would only repeat it. */}
      <SectionStatHeader
        icon={Flame}
        title="Habits"
        href="/habits"
        value={
          habits.length === 0 ? undefined : allDone ? (
            <DayCompleteBadge celebrating={dayComplete.celebrating} />
          ) : (
            doneCount
          )
        }
        unit={allDone ? undefined : `of ${habits.length} today`}
        action={
          habits.length > 0 && (
            <SectionAddButton label="Add habit" onClick={() => setEditorOpen(true)} />
          )
        }
      />

      {habits.length === 0 ? (
        <div className="mt-4 space-y-3">
          <p className="text-base leading-relaxed text-muted-foreground sm:text-sm">
            No habits yet. Add one to start a daily chain.
          </p>
          <Button size="sm" variant="outline" onClick={() => setEditorOpen(true)}>
            <Plus />
            Add habit
          </Button>
        </div>
      ) : (
        <>
          {/* One continuous bar rather than a dot per habit: the header
              already says how many there are, and a row of dots grew wider
              than the card with every habit added. */}
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div
              className={cn(
                'h-full rounded-full transition-[width,background-color] duration-300',
                allDone ? DAY_COMPLETE_BAR_CLASS : 'bg-orange-500'
              )}
              style={{ width: `${(doneCount / habits.length) * 100}%` }}
            />
          </div>

          <ul className="mt-4 space-y-2">
            {(expanded ? orderedHabits : orderedHabits.slice(0, HABITS_PREVIEW_COUNT)).map((habit, index) => {
              const checked = completedIds.has(habit.id)
              const busy = busyId === habit.id
              const wave = dayCompleteWave(index, dayComplete.celebrating, reduceMotion)

              return (
                // layout slides a habit to its new place instead of jumping;
                // skipped for anyone who asked the system for less motion.
                <motion.li
                  key={habit.id}
                  layout={reduceMotion ? false : 'position'}
                  transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                >
                  {/* Mobile-first: the larger sizes are the base and desktop
                      steps back down, since thumbs need the room more than a
                      cursor does. */}
                  <button
                    type="button"
                    onClick={() => void toggleHabit(habit)}
                    disabled={busy}
                    aria-pressed={checked}
                    style={wave.style}
                    className={cn(
                      'flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors disabled:cursor-default disabled:opacity-60 sm:min-h-12',
                      checked
                        ? allDone
                          ? DAY_COMPLETE_ROW_CLASS
                          : 'border-orange-500/40 bg-orange-500/5'
                        : 'border-border bg-background hover:border-foreground/25 hover:bg-muted/50'
                    )}
                  >
                    <motion.span
                      {...wave}
                      className={cn(
                        'flex size-7 shrink-0 items-center justify-center rounded-md border transition-colors sm:size-6',
                        checked
                          ? allDone
                            ? DAY_COMPLETE_CHECK_CLASS
                            : 'border-orange-500 bg-orange-500 text-white'
                          : 'border-border'
                      )}
                    >
                      {busy ? (
                        <Loader2 className="size-4 animate-spin sm:size-3.5" />
                      ) : (
                        checked && <Check className="size-4 sm:size-3.5" />
                      )}
                    </motion.span>
                    <span aria-hidden="true" className="text-xl sm:text-base">
                      {habit.emoji}
                    </span>
                    <span
                      className={cn(
                        'line-clamp-2 min-w-0 flex-1 break-words text-lg leading-snug sm:text-base',
                        checked && 'text-muted-foreground line-through'
                      )}
                    >
                      {habit.name}
                    </span>
                  </button>
                </motion.li>
              )
            })}
          </ul>

          {habits.length > HABITS_PREVIEW_COUNT && (
            <button
              type="button"
              onClick={() => setExpanded((current) => !current)}
              aria-expanded={expanded}
              className="mt-2 flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:text-xs"
            >
              {expanded ? 'Show less' : `Show ${habits.length - HABITS_PREVIEW_COUNT} more`}
              <ChevronDown
                className={cn('size-4 transition-transform sm:size-3.5', expanded && 'rotate-180')}
              />
            </button>
          )}
        </>
      )}

      <DayCompleteAnnouncer celebrating={dayComplete.celebrating} />
      {error && <p className="mt-3 text-sm text-destructive sm:text-xs">{error}</p>}

      <HabitEditorDialog
        key={editorOpen ? 'open' : 'closed'}
        open={editorOpen}
        busy={editorSaving}
        error={editorError}
        onOpenChange={(open) => {
          setEditorOpen(open)
          if (!open) setEditorError(null)
        }}
        onSubmit={handleCreate}
      />
    </ClickableSection>
  )
}
