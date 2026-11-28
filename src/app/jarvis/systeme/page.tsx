import Link from 'next/link'
import { ComingSoonPanel } from '@/components/jarvis/ComingSoon'
import { Panel } from '@/components/jarvis/Panel'

export default function JarvisSystemePage() {
  return (
    <div className="jv-screen grid h-full grid-cols-2 items-center gap-6 p-8">
      <ComingSoonPanel title="Automationen" description="Hier steuerst du später deine n8n-Workflows direkt vom Dashboard." />
      <Link href="/jarvis/systeme/assistent" className="block active:scale-[0.99]">
        <Panel className="p-10 text-center">
          <h1 className="jv-display text-4xl font-semibold">Assistent</h1>
          <p className="mt-4 text-[var(--jv-muted)]">Frag JARVIS, was heute ansteht.</p>
          <span className="mt-6 inline-flex h-14 items-center rounded-xl bg-[var(--jv-accent)] px-8 text-lg font-medium text-[var(--jv-bg)]">
            Öffnen
          </span>
        </Panel>
      </Link>
    </div>
  )
}
