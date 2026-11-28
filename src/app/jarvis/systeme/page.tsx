import { ComingSoonPanel } from '@/components/jarvis/ComingSoon'

export default function JarvisSystemePage() {
  return (
    <div className="jv-screen grid h-full grid-cols-2 items-center gap-6 p-8">
      <ComingSoonPanel title="Automationen" description="Hier steuerst du später deine n8n-Workflows direkt vom Dashboard." />
      <ComingSoonPanel title="Assistent" description="Dein KI-Assistent für Fragen, Planung und Notizen zieht hier bald ein." />
    </div>
  )
}
