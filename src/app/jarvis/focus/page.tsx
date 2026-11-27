import { FocusTimer } from '@/components/jarvis/FocusTimer'
import { getJarvisContext } from '@/lib/jarvis/server'

export default async function JarvisFocusPage() {
  const ctx = await getJarvisContext()
  return (
    <div className="jv-screen h-full p-6">
      <FocusTimer userId={ctx.userId} initialSession={ctx.activeFocus} serverNow={ctx.serverNow} openTasks={ctx.openTasks} />
    </div>
  )
}
