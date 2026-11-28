import { CalendarClock, CheckSquare, Gift, Square } from 'lucide-react'
import type { AgendaDay, AgendaEntry } from '@/lib/jarvis/agenda'
import { cn } from '@/lib/utils'

function EntryIcon({ entry }: { entry: AgendaEntry }) {
  const className = 'size-6 shrink-0 text-[var(--jv-accent)]'
  if (entry.kind === 'plan') return <CalendarClock className={className} aria-hidden="true" />
  if (entry.kind === 'occasion') return <Gift className={className} aria-hidden="true" />
  return entry.done ? <CheckSquare className={className} aria-hidden="true" /> : <Square className={className} aria-hidden="true" />
}

export function AgendaList({ days, occasionsAvailable }: { days: AgendaDay[]; occasionsAvailable: boolean }) {
  return (
    <div className="h-full overflow-y-auto pr-1">
      {days.map((day) => (
        <section key={day.date} className="mb-4">
          <h2 className="jv-display mb-1 text-xl font-semibold">
            {day.secondary ? `${day.label} · ${day.secondary}` : day.label}
          </h2>
          {day.entries.length === 0 ? (
            <p className="py-2 text-[var(--jv-muted)]">Nichts geplant</p>
          ) : (
            <ul>
              {day.entries.map((entry) => {
                const done = entry.kind === 'task' && entry.done
                return (
                  <li
                    key={entry.id}
                    data-done={done ? 'true' : undefined}
                    className={cn('flex min-h-14 items-center gap-3 border-b border-[var(--jv-edge)] py-2', done && 'opacity-50')}
                  >
                    <EntryIcon entry={entry} />
                    <span className={cn('truncate text-lg', done && 'line-through')}>{entry.label}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      ))}
      {!occasionsAvailable && <p className="mt-2 text-sm text-[var(--jv-muted)]">Anlässe gerade nicht verfügbar</p>}
    </div>
  )
}
