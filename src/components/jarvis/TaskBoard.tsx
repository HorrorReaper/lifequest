'use client'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { JarvisTask } from '@/lib/jarvis/data'
import { TaskList } from './TaskCheckRow'

const TRIGGER =
  'px-6 text-lg text-[var(--jv-muted)] data-active:bg-[var(--jv-accent)]/20 data-active:text-[var(--jv-text)] dark:data-active:bg-[var(--jv-accent)]/20'

export function TaskBoard({
  dueTasks,
  openTasks,
  today,
  userId,
}: {
  dueTasks: JarvisTask[]
  openTasks: JarvisTask[]
  today: string
  userId: string
}) {
  return (
    <Tabs defaultValue="due" className="flex min-h-0 flex-1 flex-col">
      <TabsList size="touch" className="bg-[var(--jv-bg)]">
        <TabsTrigger value="due" className={TRIGGER}>Heute &amp; überfällig ({dueTasks.length})</TabsTrigger>
        <TabsTrigger value="open" className={TRIGGER}>Alle offenen ({openTasks.length})</TabsTrigger>
      </TabsList>
      <TabsContent value="due" className="mt-3 min-h-0 flex-1 overflow-y-auto">
        <TaskList tasks={dueTasks} today={today} userId={userId} emptyText="Für heute ist alles erledigt." />
      </TabsContent>
      <TabsContent value="open" className="mt-3 min-h-0 flex-1 overflow-y-auto">
        <TaskList tasks={openTasks} today={today} userId={userId} emptyText="Keine offenen Aufgaben." />
      </TabsContent>
    </Tabs>
  )
}
