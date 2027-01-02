import Link from 'next/link'
import { ArrowLeft, Check, ChevronLeft, ChevronRight, PenLine, Star } from 'lucide-react'
import { MarkdownView } from '@/components/ui/markdown-view'
import { formatDateOnly } from '@/lib/dates'
import { INSIGHT_TYPE_ICONS, INSIGHT_TYPE_STYLES, insightTypeLabel } from '@/lib/insights'
import {
  entryEditPath,
  type AnswerContent,
  type NeighbourEntry,
  type ReadingItem,
} from '@/lib/journal-entry'
import { formatMetricValue } from '@/lib/metrics'
import type { FieldValue } from '@/lib/types'
import { cn } from '@/lib/utils'

interface EntryReadingPageProps {
  entryId: string
  /** The local day the entry is for, as a date key. */
  entryDate: string
  icon: string
  name: string
  items: ReadingItem[]
  /** Values logged for the entry's day by the metrics this template asks for. */
  metrics: { id: string; name: string; unit: string | null; value: number }[]
  previous: NeighbourEntry | null
  next: NeighbourEntry | null
  /** Opened from the archive, so the way back leads there. */
  fromEntries?: boolean
}

const NAV_LINK_CLASS =
  'inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
const QUIET_LINK_CLASS = 'text-muted-foreground hover:text-foreground'
const QUESTION_CLASS = 'mb-1.5 text-sm font-semibold text-muted-foreground'

function Answer({ content }: { content: AnswerContent }) {
  switch (content.kind) {
    case 'text':
      return (
        <p className="whitespace-pre-wrap text-lg leading-relaxed [overflow-wrap:anywhere]">
          {content.text}
        </p>
      )
    case 'markdown':
      return <MarkdownView content={content.text} />
    case 'scale':
      return (
        <p className="text-lg tabular-nums">
          {content.value}
          {content.max !== null && (
            <span className="text-base text-muted-foreground"> of {content.max}</span>
          )}
        </p>
      )
    case 'rating':
      return (
        <p
          role="img"
          aria-label={`${content.value} of ${content.max} stars`}
          className="flex flex-wrap gap-1"
        >
          {Array.from({ length: content.max }, (_, index) => (
            <Star
              key={index}
              aria-hidden="true"
              className={cn(
                'size-5',
                index < content.value ? 'fill-amber-500 text-amber-500' : 'text-muted-foreground/50'
              )}
            />
          ))}
        </p>
      )
    case 'list':
      return (
        // Without list markers Safari drops the list role unless it is spelled out.
        <ul role="list" className="space-y-2">
          {content.lines.map((line, index) => (
            <li key={index} className="flex items-baseline gap-3 text-lg leading-snug">
              {line.checked !== undefined && (
                <span
                  className={cn(
                    'flex size-5 shrink-0 items-center justify-center self-start rounded-md border',
                    line.checked && 'border-primary bg-primary text-primary-foreground'
                  )}
                >
                  {line.checked && <Check className="size-3.5" aria-hidden="true" />}
                  <span className="sr-only">{line.checked ? 'Done:' : 'Not done:'}</span>
                </span>
              )}
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{line.text}</span>
              {line.detail && (
                <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                  {line.detail}
                </span>
              )}
            </li>
          ))}
        </ul>
      )
  }
}

/** How the answer was marked: its insight type and topics. */
function InsightMark({ value }: { value: FieldValue }) {
  if (!value.insight_type) return null
  const Icon = INSIGHT_TYPE_ICONS[value.insight_type]
  return (
    <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
      <span
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium',
          INSIGHT_TYPE_STYLES[value.insight_type]
        )}
      >
        <Icon className="size-3.5" aria-hidden="true" />
        {insightTypeLabel(value.insight_type)}
      </span>
      {(value.topic_tags ?? []).map((tag) => (
        <span key={tag} className="text-muted-foreground">
          #{tag}
        </span>
      ))}
    </p>
  )
}

/**
 * A saved entry to read: each question small, each answer as text. Nothing
 * here is an input; "Edit" leads to the form the entry was written in.
 */
export function EntryReadingPage({
  entryId,
  entryDate,
  icon,
  name,
  items,
  metrics,
  previous,
  next,
  fromEntries = false,
}: EntryReadingPageProps) {
  function neighbourLink(target: NeighbourEntry, side: 'previous' | 'next') {
    const day = formatDateOnly(target.entryDate, { month: 'short', day: 'numeric' })
    return (
      <Link
        href={`/journal/${target.id}${fromEntries ? '?from=entries' : ''}`}
        aria-label={`${side === 'previous' ? 'Previous' : 'Next'} entry: ${target.name}, ${day}`}
        className={cn(NAV_LINK_CLASS, QUIET_LINK_CLASS, 'min-w-0 max-w-1/2', side === 'next' && 'ml-auto')}
      >
        {side === 'previous' && <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />}
        {/* Morning and evening share a date, so within a day the name tells them apart. */}
        <span className="truncate">{target.entryDate === entryDate ? target.name : day}</span>
        {side === 'next' && <ChevronRight className="size-4 shrink-0" aria-hidden="true" />}
      </Link>
    )
  }

  return (
    <div className="min-h-svh bg-background px-4 pb-24 pt-5 sm:px-8 sm:pt-8">
      <article className="mx-auto max-w-2xl">
        <div className="flex items-center justify-between gap-2">
          <Link
            href={fromEntries ? '/journal/entries' : '/journal'}
            className={cn(NAV_LINK_CLASS, QUIET_LINK_CLASS)}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {fromEntries ? 'Entries' : 'Journal'}
          </Link>
          <Link
            href={entryEditPath(entryId)}
            className={cn(NAV_LINK_CLASS, 'text-primary hover:text-primary/80')}
          >
            <PenLine className="size-4" aria-hidden="true" />
            Edit
          </Link>
        </div>

        <header className="mb-5 mt-4">
          <p className="text-sm font-semibold uppercase tracking-[0.06em] text-primary">
            {formatDateOnly(entryDate, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            })}
          </p>
          <h1 className="mt-1.5 font-heading text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
            <span aria-hidden="true">{icon} </span>
            {name}
          </h1>
        </header>

        {items.length === 0 && metrics.length === 0 && (
          <p className="border-t py-5 text-muted-foreground">Nothing was written in this entry.</p>
        )}

        {items.map((item) =>
          item.kind === 'heading' ? (
            <h2
              key={item.id}
              className="border-t pb-1 pt-6 font-heading text-xl font-semibold tracking-tight"
            >
              {item.label}
            </h2>
          ) : (
            <section
              key={item.id}
              aria-labelledby={`question-${item.id}`}
              className="border-t py-5 [h2+&]:border-t-0 [h2+&]:pt-3"
            >
              <h3 id={`question-${item.id}`} className={QUESTION_CLASS}>
                {item.question}
              </h3>
              <Answer content={item.content} />
              <InsightMark value={item.value} />
            </section>
          )
        )}

        {metrics.length > 0 && (
          <section aria-labelledby="entry-metrics" className="border-t py-5">
            <h3 id="entry-metrics" className={QUESTION_CLASS}>
              Metrics
            </h3>
            <dl className="space-y-1.5">
              {metrics.map((metric) => (
                <div key={metric.id} className="flex items-baseline justify-between gap-3 text-lg">
                  <dt className="min-w-0 [overflow-wrap:anywhere]">{metric.name}</dt>
                  <dd className="shrink-0 tabular-nums">
                    {formatMetricValue(metric.value, metric.unit)}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {(previous || next) && (
          <nav aria-label="Other entries" className="flex items-center gap-6 border-t pt-3">
            {previous && neighbourLink(previous, 'previous')}
            {next && neighbourLink(next, 'next')}
          </nav>
        )}
      </article>
    </div>
  )
}
