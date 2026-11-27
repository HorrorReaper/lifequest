'use client'

import { useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { ProgressRing } from '@/components/ui/progress-ring'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FOCUS_DEFAULT, FOCUS_PRESETS, clampFocusMinutes, formatCountdown } from '@/lib/jarvis/time'
import type { JarvisTask } from '@/lib/jarvis/data'
import type { FocusSessionRow } from '@/lib/supabase/database.types'
import { cn } from '@/lib/utils'
import { FocusTaskPicker } from './FocusTaskPicker'
import { useFocusSession } from './useFocusSession'

const bigButton = 'h-[72px] rounded-2xl px-8 text-lg font-medium transition-transform active:scale-[0.98] disabled:opacity-50'
const stepButton =
  'grid size-[72px] place-items-center rounded-2xl border border-[var(--jv-edge)] transition-transform active:scale-[0.98]'

export function FocusTimer({
  userId,
  initialSession,
  serverNow,
  openTasks,
}: {
  userId: string
  initialSession: FocusSessionRow | null
  serverNow: number
  openTasks: JarvisTask[]
}) {
  const { session, remaining, busy, start, finish } = useFocusSession({ userId, initialSession, serverNow })
  const [minutes, setMinutes] = useState(FOCUS_DEFAULT)
  const [taskIds, setTaskIds] = useState<string[]>([])
  const [confirmCancel, setConfirmCancel] = useState(false)

  if (session) {
    const total = session.planned_minutes * 60
    const linked = openTasks.filter((t) => session.committed_task_ids.includes(t.id) || t.id === session.task_id)
    return (
      <div className="flex h-full items-center justify-center gap-12">
        <ProgressRing value={total ? (total - remaining) / total : 0} size={340} strokeWidth={10} className="text-[var(--jv-accent)]">
          <span className="jv-display text-6xl font-semibold text-[var(--jv-text)]">{formatCountdown(remaining)}</span>
        </ProgressRing>
        <div className="flex w-80 flex-col gap-4">
          <p className="text-sm uppercase tracking-[0.2em] text-[var(--jv-muted)]">Fokus · {session.planned_minutes} Min</p>
          {linked.map((t) => (
            <p key={t.id} className="truncate text-lg">{t.title}</p>
          ))}
          <button type="button" disabled={busy} onClick={() => void finish('completed')} className={cn(bigButton, 'bg-[var(--jv-accent)] text-[var(--jv-bg)]')}>
            Abschließen
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirmCancel(true)} className={cn(bigButton, 'border border-[var(--jv-edge)]')}>
            Abbrechen
          </button>
        </div>
        <Dialog open={confirmCancel} onOpenChange={setConfirmCancel}>
          {/* The dialog portals to <body>, outside the themed shell, so it carries the theme itself. */}
          <DialogContent
            data-jarvis-theme="cyan"
            showCloseButton={false}
            className="border border-[var(--jv-edge)] bg-[var(--jv-bg)] text-[var(--jv-text)] ring-0 sm:max-w-lg"
          >
            <DialogHeader>
              <DialogTitle className="text-xl leading-snug text-[var(--jv-text)]">
                Fokus wirklich abbrechen? Abgebrochene Blöcke bringen keine XP.
              </DialogTitle>
            </DialogHeader>
            <DialogFooter className="border-[var(--jv-edge)] bg-transparent">
              <button type="button" onClick={() => setConfirmCancel(false)} className="h-14 rounded-xl px-6 text-lg">
                Weiter fokussieren
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmCancel(false)
                  void finish('cancelled')
                }}
                className="h-14 rounded-xl px-6 text-lg text-[var(--jv-warn)]"
              >
                Ja, abbrechen
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col items-center justify-center gap-8">
      <div className="flex items-center gap-6">
        <button type="button" aria-label="5 Minuten weniger" onClick={() => setMinutes((m) => clampFocusMinutes(m - 5))} className={stepButton}>
          <Minus className="size-8" aria-hidden="true" />
        </button>
        <p className="jv-display w-64 text-center text-7xl font-semibold">{minutes} Min</p>
        <button type="button" aria-label="5 Minuten mehr" onClick={() => setMinutes((m) => clampFocusMinutes(m + 5))} className={stepButton}>
          <Plus className="size-8" aria-hidden="true" />
        </button>
      </div>
      <div className="flex gap-3">
        {FOCUS_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={minutes === preset}
            onClick={() => setMinutes(preset)}
            className={cn('h-14 w-24 rounded-xl border text-lg', minutes === preset ? 'border-[var(--jv-accent)] text-[var(--jv-accent)]' : 'border-[var(--jv-edge)]')}
          >
            {preset}
          </button>
        ))}
      </div>
      <div className="flex gap-4">
        <FocusTaskPicker tasks={openTasks} selected={taskIds} onChange={setTaskIds} />
        <button type="button" disabled={busy} onClick={() => void start(minutes, taskIds)} className={cn(bigButton, 'bg-[var(--jv-accent)] text-[var(--jv-bg)]')}>
          Fokus starten
        </button>
      </div>
    </div>
  )
}
