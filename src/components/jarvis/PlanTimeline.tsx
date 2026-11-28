'use client'

import Link from 'next/link'
import { useEffect, useRef } from 'react'
import { Check, Timer } from 'lucide-react'
import { focusHref, formatMinutesLeft, planNow, type JarvisPlanBlock } from '@/lib/jarvis/plan'
import { cn } from '@/lib/utils'
import { PlanEmptyState } from './PlanNowPanel'
import { useLocalMinutes } from './useLocalMinutes'

export function PlanTimeline({
  blocks,
  timezone,
  serverNow,
}: {
  blocks: JarvisPlanBlock[]
  timezone: string
  serverNow: number
}) {
  const minutes = useLocalMinutes(timezone, serverNow)
  const now = planNow(blocks, minutes)
  const currentRef = useRef<HTMLLIElement | null>(null)
  const currentId = now.current?.id ?? null

  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ block: 'center' })
  }, [currentId])

  if (blocks.length === 0) {
    return (
      <div className="grid h-full place-items-center">
        <PlanEmptyState />
      </div>
    )
  }

  const pastIds = new Set(now.past.map((b) => b.id))
  return (
    <ul className="h-full overflow-y-auto">
      {now.ordered.map((block) => {
        const isCurrent = block.id === currentId
        const isPast = pastIds.has(block.id)
        const canFocus = isCurrent || block.id === now.next?.id
        return (
          <li
            key={block.id}
            ref={isCurrent ? currentRef : undefined}
            aria-current={isCurrent ? 'time' : undefined}
            className={cn(
              'flex min-h-16 items-center gap-4 border-b border-[var(--jv-edge)] px-3 py-2',
              isPast && 'opacity-50',
              isCurrent && 'rounded-xl border border-[var(--jv-accent)] bg-[var(--jv-accent)]/10',
            )}
          >
            <span className="jv-display w-32 shrink-0 text-lg">
              {block.startTime}–{block.endTime}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg">{block.title}</p>
              {isCurrent && now.progress !== null && (
                <div className="mt-1 flex items-center gap-3">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--jv-edge)]">
                    <div className="h-full rounded-full bg-[var(--jv-accent)]" style={{ width: `${Math.round(now.progress * 100)}%` }} />
                  </div>
                  <span className="text-sm text-[var(--jv-muted)]">{formatMinutesLeft(now.minutesLeft ?? 0)}</span>
                </div>
              )}
            </div>
            {isPast && block.taskId && block.taskCompleted === true && (
              <span className="flex items-center gap-1 text-sm text-[var(--jv-accent)]">
                <Check className="size-4" aria-hidden="true" />
                erledigt
              </span>
            )}
            {isPast && block.taskId && block.taskCompleted === false && <span className="text-sm text-[var(--jv-warn)]">offen</span>}
            {canFocus && (
              <Link
                href={focusHref(block, minutes)}
                className="flex h-14 shrink-0 items-center gap-2 rounded-xl border border-[var(--jv-accent)]/60 px-4 text-base text-[var(--jv-accent)] active:scale-[0.98]"
              >
                <Timer className="size-5" aria-hidden="true" />
                Fokus starten
              </Link>
            )}
          </li>
        )
      })}
    </ul>
  )
}
