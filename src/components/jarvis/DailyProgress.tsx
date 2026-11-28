import { ProgressRing } from '@/components/ui/progress-ring'
import type { DailyProgress } from '@/lib/jarvis/progress'

export function DailyProgressPanel({
  progress,
  xpToday,
  size = 132,
}: {
  progress: DailyProgress
  xpToday: number
  size?: number
}) {
  const label = progress.total === 0 ? 'Heute ist nichts fällig' : `${progress.done} von ${progress.total} erledigt`
  return (
    <div className="flex items-center gap-5">
      <ProgressRing value={progress.ratio} size={size} strokeWidth={8} className="text-[var(--jv-accent)]">
        <span className="jv-display text-2xl font-semibold">{Math.round(progress.ratio * 100)}%</span>
      </ProgressRing>
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-[var(--jv-muted)]">Tagesfortschritt</p>
        <p className="mt-1 text-xl">{label}</p>
        <p className="jv-display mt-1 text-lg text-[var(--jv-accent)]">+{xpToday} XP heute</p>
      </div>
    </div>
  )
}
