import { Panel } from './Panel'

export function ComingSoon({ title, description }: { title: string; description: string }) {
  return (
    <div className="jv-screen grid h-full place-items-center p-8">
      <Panel className="max-w-xl p-10 text-center">
        <p className="text-sm uppercase tracking-[0.3em] text-[var(--jv-accent)]">Demnächst</p>
        <h1 className="jv-display mt-3 text-4xl font-semibold">{title}</h1>
        <p className="mt-4 text-[var(--jv-muted)]">{description}</p>
      </Panel>
    </div>
  )
}
