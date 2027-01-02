'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { CalendarRange, Plus, Target, TrendingUp, type LucideIcon } from 'lucide-react'
import { GoalCreateDialog } from '@/components/dashboard/GoalCreateDialog'
import { MetricCreateDialog } from '@/components/metrics/MetricCreateDialog'

interface WhenReadySectionProps {
  userId: string
  /** Where this week is planned; null when it has a plan or none is offered. */
  weekPlanHref: string | null
  /** No active goal yet. */
  offerGoal: boolean
  /** No metric yet. */
  offerMetric: boolean
  /** Opens the goal form, for links to GOAL_FORM_HREF. */
  goalFormRequested?: boolean
}

const ROW_CLASS =
  'flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg text-left text-base transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm'

function RowContent({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <>
      <Icon className="size-5 shrink-0 text-primary sm:size-4" aria-hidden="true" />
      <span className="min-w-0 flex-1">{label}</span>
      <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </>
  )
}

/**
 * The dashboard sections that hold nothing yet, one line each at the end of
 * the page, instead of an empty card each in the middle of it. A line goes
 * when its section has something to show and takes its own place.
 */
export function WhenReadySection({
  userId,
  weekPlanHref,
  offerGoal,
  offerMetric,
  goalFormRequested = false,
}: WhenReadySectionProps) {
  const [goalOpen, setGoalOpen] = useState(offerGoal && goalFormRequested)
  const [metricOpen, setMetricOpen] = useState(false)

  // A link to the form from the dashboard itself arrives as a changed prop,
  // not as a new mount.
  const [requestSeen, setRequestSeen] = useState(goalFormRequested)
  if (requestSeen !== goalFormRequested) {
    setRequestSeen(goalFormRequested)
    if (goalFormRequested && offerGoal) setGoalOpen(true)
  }

  // The first goal appears further up, out of sight from down here. Go there
  // once the refreshed page has it.
  const goalCreated = useRef(false)
  useEffect(() => {
    if (offerGoal || !goalCreated.current) return
    goalCreated.current = false
    document.getElementById('goals')?.scrollIntoView({ block: 'center' })
  }, [offerGoal])

  if (!weekPlanHref && !offerGoal && !offerMetric) return null

  return (
    <section aria-labelledby="when-ready-heading" className="rounded-2xl border px-5 pb-2 pt-4">
      <h2 id="when-ready-heading" className="text-sm font-semibold text-muted-foreground">
        When you&apos;re ready
      </h2>
      {/* Without list markers Safari drops the list role unless it is spelled out. */}
      <ul role="list" className="mt-1 divide-y">
        {weekPlanHref && (
          <li>
            <Link href={weekPlanHref} className={ROW_CLASS}>
              <RowContent icon={CalendarRange} label="Plan the week" />
            </Link>
          </li>
        )}
        {offerGoal && (
          // The goals section's anchor (GOAL_FORM_HREF) until there is one.
          <li id="goals" className="scroll-mt-20">
            <button type="button" onClick={() => setGoalOpen(true)} className={ROW_CLASS}>
              <RowContent icon={Target} label="Set a goal" />
            </button>
          </li>
        )}
        {offerMetric && (
          <li>
            <button type="button" onClick={() => setMetricOpen(true)} className={ROW_CLASS}>
              <RowContent icon={TrendingUp} label="Track a number" />
            </button>
          </li>
        )}
      </ul>

      <GoalCreateDialog
        open={goalOpen}
        onOpenChange={setGoalOpen}
        userId={userId}
        onCreated={() => {
          goalCreated.current = true
        }}
      />
      <MetricCreateDialog open={metricOpen} onOpenChange={setMetricOpen} userId={userId} />
    </section>
  )
}
