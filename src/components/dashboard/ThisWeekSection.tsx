import { CalendarRange } from 'lucide-react'
import type { WeeklyPlanResult } from '@/lib/weekly-plan'
import { ClickableSection, SectionHeadingLink } from '@/components/dashboard/ClickableSection'

interface ThisWeekSectionProps {
  week: WeeklyPlanResult
}

/**
 * The week's theme and outcomes from the Weekly Plan, in sight every day of
 * the week. Shown only, not checkable: changing them happens in the entry
 * the section opens.
 *
 * Nothing without a plan: the way to one is in WhenReadySection.
 */
export function ThisWeekSection({ week }: ThisWeekSectionProps) {
  if (week.state !== 'planned') return null

  const { entryId, theme, outcomes } = week.plan
  const href = `/journal/${entryId}`
  return (
    <ClickableSection href={href} className="rounded-2xl border bg-card p-5">
      <div className="flex items-center gap-2">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <CalendarRange className="size-4" aria-hidden="true" />
        </span>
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
