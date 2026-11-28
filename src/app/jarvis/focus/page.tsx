import { FocusTimer } from '@/components/jarvis/FocusTimer'
import { focusPrefill } from '@/lib/jarvis/time'
import { getJarvisContext } from '@/lib/jarvis/server'

export default async function JarvisFocusPage({
  searchParams,
}: {
  searchParams: Promise<{ dauer?: string | string[]; aufgabe?: string | string[] }>
}) {
  const [ctx, params] = await Promise.all([getJarvisContext(), searchParams])
  // A plan block's "Fokus starten" link pre-fills duration and task; unknown values fall back.
  const prefill = focusPrefill(params, ctx.openTasks.map((task) => task.id))
  return (
    <div className="jv-screen h-full p-6">
      <FocusTimer
        initialSession={ctx.activeFocus}
        serverNow={ctx.serverNow}
        openTasks={ctx.openTasks}
        initialMinutes={prefill.minutes}
        initialTaskIds={prefill.taskIds}
      />
    </div>
  )
}
