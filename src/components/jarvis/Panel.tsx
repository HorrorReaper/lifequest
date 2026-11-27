import { cn } from '@/lib/utils'

/** A JARVIS surface: translucent panel with thin cyan HUD corners (no blur). */
export function Panel({ className, children, ...props }: React.ComponentProps<'section'>) {
  return (
    <section
      className={cn('relative rounded-2xl border border-[var(--jv-edge)] bg-[var(--jv-panel)] p-5', className)}
      {...props}
    >
      <span aria-hidden="true" className="pointer-events-none absolute left-2 top-2 size-3 border-l border-t border-[var(--jv-accent)]/70" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 size-3 border-b border-r border-[var(--jv-accent)]/70" />
      {children}
    </section>
  )
}
