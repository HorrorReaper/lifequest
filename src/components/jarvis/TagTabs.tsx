import Link from 'next/link'
import { cn } from '@/lib/utils'

const VIEWS = [
  { key: 'plan', label: 'Plan' },
  { key: 'kalender', label: 'Kalender' },
] as const

/** Link tabs: the view lives in the URL, so it survives router.refresh(). */
export function TagTabs({ active }: { active: 'plan' | 'kalender' }) {
  return (
    <nav aria-label="Tag-Ansicht" className="flex gap-2 rounded-xl bg-[var(--jv-bg)] p-1">
      {VIEWS.map(({ key, label }) => (
        <Link
          key={key}
          href={`/jarvis/tag?ansicht=${key}`}
          aria-current={active === key ? 'page' : undefined}
          className={cn(
            'flex h-14 flex-1 items-center justify-center rounded-lg text-lg font-medium',
            active === key ? 'bg-[var(--jv-accent)]/15 text-[var(--jv-accent)]' : 'text-[var(--jv-muted)]',
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}
