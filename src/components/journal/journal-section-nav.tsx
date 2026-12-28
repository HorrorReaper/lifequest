import Link from 'next/link'
import { BookHeart, BookOpenCheck, LayoutTemplate, Lightbulb, LineChart } from 'lucide-react'
import { PROMPTS_PATH } from '@/lib/prompts/categories'

const SECTIONS = [
  { href: '/journal/diary', label: 'Diary', icon: BookHeart },
  { href: PROMPTS_PATH, label: 'Prompts', icon: Lightbulb },
  { href: '/journal/insights', label: 'Insights', icon: BookOpenCheck },
  { href: '/journal/metrics', label: 'Metrics', icon: LineChart },
  { href: '/journal/templates', label: 'Templates', icon: LayoutTemplate },
]

/** The journal's sub-pages, always in view so nobody has to find a menu first. */
export function JournalSectionNav() {
  return (
    <nav aria-label="Journal sections" className="grid grid-cols-5 gap-1.5 sm:gap-3">
      {SECTIONS.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          className="flex min-w-0 flex-col items-center gap-1.5 rounded-xl border bg-card px-0.5 py-3 sm:px-1 text-xs font-medium shadow-sm transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm"
        >
          <Icon className="size-5 text-primary" aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  )
}
