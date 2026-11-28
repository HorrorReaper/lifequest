import { AgendaList } from '@/components/jarvis/AgendaList'
import { Panel } from '@/components/jarvis/Panel'
import { PlanTimeline } from '@/components/jarvis/PlanTimeline'
import { TagTabs } from '@/components/jarvis/TagTabs'
import { getJarvisDay } from '@/lib/jarvis/server'

export default async function JarvisTagPage({
  searchParams,
}: {
  searchParams: Promise<{ ansicht?: string | string[] }>
}) {
  const { ansicht } = await searchParams
  const view = ansicht === 'kalender' ? 'kalender' : 'plan'
  const day = await getJarvisDay()
  return (
    <div className="jv-screen flex h-full flex-col gap-4 p-6">
      <TagTabs active={view} />
      <Panel className="min-h-0 flex-1 overflow-hidden">
        {view === 'plan' ? (
          <PlanTimeline blocks={day.plan} timezone={day.timezone} serverNow={day.serverNow} />
        ) : (
          <AgendaList days={day.agenda} occasionsAvailable={day.occasionsAvailable} />
        )}
      </Panel>
    </div>
  )
}
