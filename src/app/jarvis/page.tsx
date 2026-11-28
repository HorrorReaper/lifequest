import { Clock } from '@/components/jarvis/Clock'
import { DailyProgressPanel } from '@/components/jarvis/DailyProgress'
import { FocusTile } from '@/components/jarvis/FocusTile'
import { Panel } from '@/components/jarvis/Panel'
import { PlanNowPanel } from '@/components/jarvis/PlanNowPanel'
import { TaskList } from '@/components/jarvis/TaskCheckRow'
import { getJarvisContext } from '@/lib/jarvis/server'

export default async function JarvisHomePage() {
  const ctx = await getJarvisContext()
  const next = (ctx.dueTasks.length > 0 ? ctx.dueTasks : ctx.openTasks).slice(0, 3)
  return (
    <div className="jv-screen grid h-full grid-cols-[1fr_440px] gap-6 p-8">
      <div className="flex min-h-0 flex-col justify-between gap-4">
        <Clock timezone={ctx.timezone} displayName={ctx.displayName} serverNow={ctx.serverNow} />
        <PlanNowPanel blocks={ctx.todayPlan} timezone={ctx.timezone} serverNow={ctx.serverNow} />
        <FocusTile initialSession={ctx.activeFocus} serverNow={ctx.serverNow} />
      </div>
      <div className="flex min-h-0 flex-col gap-4">
        <Panel>
          <DailyProgressPanel progress={ctx.progress} xpToday={ctx.xpToday} size={112} />
        </Panel>
        <Panel className="min-h-0 flex-1 overflow-hidden">
          <p className="mb-1 text-sm uppercase tracking-[0.2em] text-[var(--jv-muted)]">Als Nächstes</p>
          <TaskList tasks={next} today={ctx.today} userId={ctx.userId} emptyText="Alles erledigt – stark." />
        </Panel>
      </div>
    </div>
  )
}
