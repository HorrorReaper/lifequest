import Link from 'next/link'
import { CalendarRange, Plus } from 'lucide-react'
import type { WeeklyPlanResult } from '@/lib/weekly-plan'
import { Button } from '@/components/ui/button'
import { ClickableSection, SectionHeadingLink } from '@/components/dashboard/ClickableSection'

interface ThisWeekSectionProps {
  week: WeeklyPlanResult
  /** Where a week without a plan is planned; null when none is offered (`weeklyPlanHref`). */
  planHref: string | null
}

const CARD = 'rounded-2xl border bg-card p-5'

function SectionIcon() {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
      <CalendarRange className="size-4" aria-hidden="true" />
    </span>
  )
}

/**
 * The week's theme and outcomes from the Weekly Plan, in sight every day of
 * the week. Shown only, not checkable: changing them happens in the entry
 * the section opens.
 *
 * The Weekly Plan prompt opens on one weekday, so a week without a plan can
 * still be planned from here on the others.
 */
export function ThisWeekSection({ week, planHref }: ThisWeekSectionProps) {
  if (week.state === 'planned') {
    const { entryId, theme, outcomes } = week.plan
    const href = `/journal/${entryId}`
    return (
      <ClickableSection href={href} className={CARD}>
        <div className="flex items-center gap-2">
          <SectionIcon />
          <h2 className="text-lg font-semibold sm:text-base">
            <SectionHeadingLink href={href}>This week</SectionHeadingLink>
          </h2>
        </div>
        {theme && <p className="mt-4 break-words text-base font-medium">{theme}</p>}
        {outcomes.length > 0 && (
          // Without list markers Safari drops the list role unless it is spelled out.
          <ol role="list" className={theme ? 'mt-2 space-y-1.5' : 'mt-4 space-y-1.5'}>
            {outcomes.map((outcome, index) => (
              <li key={outcome} className="flex gap-3 text-base sm:text-sm">
                <span aria-hidden="true" className="w-3 shrink-0 tabular-nums text-muted-foreground">
                  {index + 1}
                </span>
                <span className="min-w-0 break-words">{outcome}</span>
              </li>
            ))}
          </ol>
        )}
      </ClickableSection>
    )
  }

  if (week.state !== 'open' || !planHref) return null

  return (
    <section className={CARD}>
      <div className="flex items-center gap-2">
        <SectionIcon />
        <h2 className="text-lg font-semibold sm:text-base">This week</h2>
      </div>
      <div className="mt-4 space-y-3">
        <p className="text-base leading-relaxed text-muted-foreground sm:text-sm">
          No plan for this week yet.
        </p>
        <Button asChild size="sm" variant="outline">
          <Link href={planHref}>
            <Plus />
            Plan the week
          </Link>
        </Button>
      </div>
    </section>
  )
}
