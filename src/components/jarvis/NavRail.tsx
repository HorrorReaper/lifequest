'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Bot, CheckSquare, Home, Timer, Workflow, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export const JARVIS_NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/jarvis', label: 'Home', icon: Home },
  { href: '/jarvis/focus', label: 'Fokus', icon: Timer },
  { href: '/jarvis/tasks', label: 'Aufgaben', icon: CheckSquare },
  { href: '/jarvis/automations', label: 'Automationen', icon: Workflow },
  { href: '/jarvis/assistant', label: 'Assistent', icon: Bot },
]

function isActive(pathname: string, href: string) {
  return href === '/jarvis' ? pathname === '/jarvis' : pathname === href || pathname.startsWith(`${href}/`)
}

export function NavRail() {
  const pathname = usePathname()
  return (
    <nav aria-label="JARVIS" className="flex h-full w-24 shrink-0 flex-col border-r border-[var(--jv-edge)] bg-[var(--jv-rail)]">
      {JARVIS_NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href)
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex h-[120px] w-full flex-col items-center justify-center gap-2 text-[13px] font-medium tracking-wide transition-colors',
              active ? 'text-[var(--jv-accent)]' : 'text-[var(--jv-muted)] active:text-[var(--jv-text)]',
            )}
          >
            <Icon className="size-8" aria-hidden="true" strokeWidth={1.6} />
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
