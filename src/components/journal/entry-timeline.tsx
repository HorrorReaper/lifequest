import Link from 'next/link'
import { Card } from '@/components/ui/card'
import { IconTile } from '@/components/ui/icon-tile'
import { formatDateOnly } from '@/lib/dates'
import { entryExcerpt } from '@/lib/entry-excerpt'
import { JournalEntry } from '@/lib/types'
import { BookOpenText, ChevronRight } from 'lucide-react'
import { insightTypeLabel, isInsightType } from '@/lib/insights'

interface EntryTimelineProps {
  entries: JournalEntry[]
}

export function EntryTimeline({ entries }: EntryTimelineProps) {
  if (entries.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border/60 bg-card/50 p-8 text-center">
        <BookOpenText className="mx-auto mb-3 size-8 text-muted-foreground" />
        <p className="text-sm font-medium">No reflections saved yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Start with today&apos;s reflection and this space will become your memory trail.
        </p>
      </div>
    )
  }

  return (
    <Card className="gap-0 py-0 shadow-sm">
      {/* role="list": Safari drops the list semantics once the markers are gone. */}
      <ul role="list" className="divide-y">
        {entries.map((entry) => {
          const template = entry.journal_templates
          const insightTypes = [
            ...new Set(
              (entry.journal_responses ?? [])
                .map((response) => response.insight_type)
                .filter(isInsightType)
            ),
          ].slice(0, 2)

          return (
            <li key={entry.id}>
              <Link
                href={`/journal/${entry.id}`}
                className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50"
              >
                <IconTile size="sm">{template?.icon ?? '📓'}</IconTile>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-semibold">
                      {entry.prompt_text ?? template?.name ?? 'Journal Entry'}
                    </span>
                    {insightTypes.map((insightType) => (
                      <span
                        key={insightType}
                        className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary"
                      >
                        {insightTypeLabel(insightType)}
                      </span>
                    ))}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {formatDateOnly(entry.entry_date, {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                    })}
                    {' · '}
                    {entryExcerpt(entry.journal_responses) ?? 'A quiet reflection saved for this day.'}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
