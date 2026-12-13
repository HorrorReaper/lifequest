'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronRight, CircleCheck, NotebookPen } from 'lucide-react'
import { AppTopBar } from '@/components/layout/app-top-bar'
import { DashboardGreeting } from '@/components/dashboard/DashboardGreeting'
import { STARTER_OUTFIT } from '@/components/profile/AvatarFigure'
import { AVATAR_ITEM_CATALOG } from '@/lib/avatar'
import { calculateHabitCheckInXp } from '@/lib/habit-xp'
import { trackLandingPageview } from '@/lib/landing-tracker'
import { dayProgress } from '@/lib/day-progress'
import { TrailFeatures } from './TrailFeatures'
import { eveningFields, EVENING_XP } from '../evening-review'
import { prefersReducedMotion } from '../useCountUp'
import { TrailDay } from './TrailDay'
import { TrailAccess } from './TrailAccess'
import { TrailWalk, type WalkStep } from './TrailWalk'
import { ReflectionDialog, type Reflection } from './ReflectionDialog'
import styles from './trail.module.css'

const pack = AVATAR_ITEM_CATALOG.find((item) => item.id === 'day-pack')!
const streak = 12
const reward = calculateHabitCheckInXp(streak)
const copy = {
  open: 'Good morning, Alex.',
  complete: `You earned ${reward.coins} coins!`,
  equipped: 'Ready to go!',
}

export function TrailDemo({ live }: { live: boolean }) {
  const stack = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState<WalkStep>('open')
  const [taskDone, setTaskDone] = useState(false)
  const [reflection, setReflection] = useState<Reflection | null>(null)
  const [daily, setDaily] = useState<{ question: string; answer: string } | null>(null)
  const [writing, setWriting] = useState(false)

  useEffect(trackLandingPageview, [])

  // Measure after equipping so the destination follows the actual hiker at any width.
  // The purchase is already complete even if the animation is skipped or interrupted.
  useLayoutEffect(() => {
    if (step !== 'equipped' || prefersReducedMotion()) return
    const icon = stack.current?.querySelector('[data-avatar-item-preview]')
    const worn = stack.current?.querySelector(
      `[data-slot="trail-walker"] [data-avatar-item="${pack.id}"]`,
    )
    if (!icon?.animate || !worn?.animate) return

    const from = icon.getBoundingClientRect()
    const to = worn.getBoundingClientRect()
    const x = to.left + to.width / 2 - (from.left + from.width / 2)
    const y = to.top + to.height / 2 - (from.top + from.height / 2)
    const flight = icon.animate(
      [
        { transform: 'none', opacity: 1 },
        {
          transform: `translate(${x * 0.3}px, ${y * 0.65}px) rotate(-12deg) scale(1.3)`,
          offset: 0.4,
          opacity: 1,
        },
        { transform: `translate(${x}px, ${y}px) scale(0.85)`, offset: 0.75, opacity: 1 },
        { transform: `translate(${x}px, ${y}px) scale(0.75)`, offset: 0.8, opacity: 0 },
        { transform: 'scale(0.85)', offset: 0.81, opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 720, easing: 'ease-in-out' },
    )
    const arrival = worn.animate([{ opacity: 0 }, { opacity: 1 }], {
      delay: 440,
      duration: 80,
      fill: 'backwards',
    })
    return () => {
      flight.cancel()
      arrival.cancel()
    }
  }, [step])

  // This sample day starts one habit reward short of the Day Pack.
  const equippedItems = { ...STARTER_OUTFIT, backpack: step === 'equipped' ? pack.id : null }
  const coins = step === 'equipped' ? 0 : step === 'complete' ? pack.cost : pack.cost - reward.coins
  const totalXp =
    1240 +
    (step === 'open' ? 0 : reward.xp) +
    (taskDone ? 5 : 0) +
    (reflection ? EVENING_XP : 0) +
    (daily ? 10 : 0)
  const progress = dayProgress({
    habitsDone: step === 'open' ? 1 : 2,
    habitsTotal: 2,
    plannedTasks: 0,
    plannedTasksDone: 0,
    reflectionsPlanned: 0,
    reflectionsWritten: 0,
    eveningReviewDone: reflection !== null,
  })
  const openJournal = () => setWriting(true)

  return (
    <>
      <section className={styles.hero}>
        <div className={styles.lede}>
          <h1>
            Your life is a game. <br />
            Time to start playing!
          </h1>
          <p>
            Your journal, habits, daily plan and tasks all in one place. <br />
            Get rewarded for showing up and becoming the best version of yourself, one day at a
            time.
          </p>
        </div>
        <div className={styles.preview}>
          <div className={styles.panel}>
            <AppTopBar stats={{ totalXp, coins, streak, equippedItems }} />
            <div ref={stack} className={styles.stack}>
              <DashboardGreeting
                username={null}
                caption={copy[step]}
                dateLabel="Saturday, December 12"
                progress={progress}
                equippedItems={equippedItems}
              />
              <TrailWalk step={step} onStep={setStep} pack={pack} reward={reward} />
              <button
                type="button"
                aria-haspopup="dialog"
                className={`${styles.reward} ${styles.review}`}
                onClick={openJournal}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-primary min-[401px]:size-11">
                  {reflection ? <CircleCheck size={21} /> : <NotebookPen size={21} />}
                </span>
                <span className="grow">
                  <span className="block font-semibold lg:text-xl">Evening Review</span>
                  <span className="block text-xs text-muted-foreground lg:text-sm">
                    {reflection ? 'Read your reflection' : eveningFields[0].label}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold text-primary">
                  {reflection ? 'Saved' : `+${EVENING_XP} XP`}
                </span>
                <ChevronRight className="size-4 shrink-0 text-primary" />
              </button>
              {step === 'equipped' && (
                <div className={styles.unlocked}>
                  <TrailAccess live={live} cta="hero" />
                </div>
              )}
            </div>
          </div>
          <p role="status" className="sr-only">
            {step === 'equipped'
              ? 'Day Pack equipped.'
              : step === 'complete'
                ? 'Day Pack available.'
                : 'Walk available.'}{' '}
            {totalXp} XP, {coins} coins.
          </p>
        </div>
      </section>
      <TrailDay
        totalXp={totalXp}
        equippedItems={equippedItems}
        taskDone={taskDone}
        onTask={() => setTaskDone((done) => !done)}
        reflection={reflection}
        onJournal={openJournal}
      />
      <TrailFeatures
        reflection={reflection}
        onJournal={openJournal}
        daily={daily}
        onDaily={setDaily}
      />
      <ReflectionDialog
        equippedItems={equippedItems}
        open={writing}
        onOpenChange={setWriting}
        saved={reflection}
        onSave={setReflection}
      />
    </>
  )
}
