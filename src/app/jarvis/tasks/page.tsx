import { DailyProgressPanel } from '@/components/jarvis/DailyProgress'
import { Panel } from '@/components/jarvis/Panel'
import { TaskBoard } from '@/components/jarvis/TaskBoard'
import { getJarvisContext } from '@/lib/jarvis/server'

export default async function JarvisTasksPage() {
  const ctx = await getJarvisContext()
  return (
    <div className="jv-screen flex h-full flex-col gap-4 p-6">
      <DailyProgressPanel progress={ctx.progress} xpToday={ctx.xpToday} size={88} />
      <Panel className="flex min-h-0 flex-1 flex-col">
        <TaskBoard dueTasks={ctx.dueTasks} openTasks={ctx.openTasks} today={ctx.today} userId={ctx.userId} />
      </Panel>
    </div>
  )
}
