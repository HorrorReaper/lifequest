import Link from 'next/link'
import { Card } from '@/components/ui/card'
import { IconTile } from '@/components/ui/icon-tile'
import { formatDateOnly } from '@/lib/dates'
import { JournalEntry, JournalResponse } from '@/lib/types'
import { BookOpenText, ChevronRight } from 'lucide-react'
import { insightTypeLabel, isInsightType } from '@/lib/insights'

interface EntryTimelineProps {
  entries: JournalEntry[]
}

function valueJsonPreview(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null

  const candidate = value as {
    title?: unknown
    note?: unknown
    action_text?: unknown
  }
  const parts = [candidate.title, candidate.note, candidate.action_text]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .map((part) => part.trim())

  return parts[0] ?? null
}

function responsePreview(response: JournalResponse) {
  if (response.value_text?.trim()) return response.value_text.trim()
  return valueJsonPreview(response.value_json)
}

function entryPreview(entry: JournalEntry) {
  return [...(entry.journal_responses ?? [])]
    .sort((a, b) => (a.template_fields?.sort_order ?? 0) - (b.template_fields?.sort_order ?? 0))
    .map(responsePreview)
    .find((preview): preview is string => Boolean(preview))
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
                    {entryPreview(entry) ?? 'A quiet reflection saved for this day.'}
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
