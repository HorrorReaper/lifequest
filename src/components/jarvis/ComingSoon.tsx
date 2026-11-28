import { cn } from '@/lib/utils'
import { Panel } from './Panel'

/** One "Demnächst" card; used alone or side by side. */
export function ComingSoonPanel({ title, description, className }: { title: string; description: string; className?: string }) {
  return (
    <Panel className={cn('p-10 text-center', className)}>
      <p className="text-sm uppercase tracking-[0.3em] text-[var(--jv-accent)]">Demnächst</p>
      <h1 className="jv-display mt-3 text-4xl font-semibold">{title}</h1>
      <p className="mt-4 text-[var(--jv-muted)]">{description}</p>
    </Panel>
  )
}

export function ComingSoon({ title, description }: { title: string; description: string }) {
  return (
    <div className="jv-screen grid h-full place-items-center p-8">
      <ComingSoonPanel title={title} description={description} className="max-w-xl" />
    </div>
  )
}
