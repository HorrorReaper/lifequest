'use client'

import Link from 'next/link'
import { formatMinutesLeft, planNow, type JarvisPlanBlock } from '@/lib/jarvis/plan'
import { Panel } from './Panel'
import { useLocalMinutes } from './useLocalMinutes'

const CAPTION = 'text-sm uppercase tracking-[0.2em] text-[var(--jv-muted)]'

export function PlanEmptyState() {
  return (
    <div>
      <p className="text-xl">Kein Tagesplan für heute</p>
      <p className="mt-1 text-sm text-[var(--jv-muted)]">Lege ihn in LifeQuest unter „Plan“ an.</p>
    </div>
  )
}

export function PlanNowPanel({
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

  let body: React.ReactNode
  if (blocks.length === 0) {
    body = <PlanEmptyState />
  } else if (now.current) {
    body = (
      <div>
        <p className={CAPTION}>Jetzt im Plan</p>
        <p className="jv-display mt-1 text-lg text-[var(--jv-accent)]">
          {now.current.startTime}–{now.current.endTime}
        </p>
        <p className="truncate text-xl font-medium">{now.current.title}</p>
        <div className="mt-2 flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--jv-edge)]">
            <div className="h-full rounded-full bg-[var(--jv-accent)]" style={{ width: `${Math.round((now.progress ?? 0) * 100)}%` }} />
          </div>
          <span className="text-sm text-[var(--jv-muted)]">{formatMinutesLeft(now.minutesLeft ?? 0)}</span>
        </div>
        {now.next && (
          <p className="mt-1 truncate text-sm text-[var(--jv-muted)]">
            Danach: {now.next.startTime} {now.next.title}
          </p>
        )}
      </div>
    )
  } else if (now.next) {
    body = (
      <div>
        <p className={CAPTION}>Jetzt im Plan</p>
        <p className="mt-1 text-lg">Als Nächstes um {now.next.startTime}</p>
        <p className="truncate text-xl font-medium">{now.next.title}</p>
      </div>
    )
  } else {
    body = (
      <div>
        <p className={CAPTION}>Jetzt im Plan</p>
        <p className="mt-1 text-xl">Tagesplan erledigt</p>
      </div>
    )
  }

  return (
    <Link href="/jarvis/tag" className="block active:scale-[0.99]">
      <Panel className="p-4">{body}</Panel>
    </Link>
  )
}
