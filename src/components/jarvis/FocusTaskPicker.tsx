'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import type { JarvisTask } from '@/lib/jarvis/data'

const MAX = 3

export function FocusTaskPicker({
  tasks,
  selected,
  onChange,
}: {
  tasks: JarvisTask[]
  selected: string[]
  onChange: (ids: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : selected.length < MAX ? [...selected, id] : selected)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <button
            type="button"
            className="h-[72px] rounded-2xl border border-[var(--jv-edge)] px-6 text-lg text-[var(--jv-text)] transition-transform active:scale-[0.98]"
          />
        }
      >
        {selected.length === 0 ? 'Aufgaben verknüpfen' : `${selected.length} Aufgabe${selected.length > 1 ? 'n' : ''} verknüpft`}
      </DialogTrigger>
      {/* The dialog portals to <body>, outside the themed shell, so it carries the theme itself. */}
      <DialogContent
        data-jarvis-theme="cyan"
        showCloseButton={false}
        className="border border-[var(--jv-edge)] bg-[var(--jv-bg)] text-[var(--jv-text)] ring-0 sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle className="text-xl text-[var(--jv-text)]">Bis zu drei Aufgaben für diesen Block</DialogTitle>
        </DialogHeader>
        {tasks.length === 0 ? (
          <p className="py-4 text-lg text-[var(--jv-muted)]">Keine offenen Aufgaben.</p>
        ) : (
          <ul className="max-h-72 overflow-y-auto">
            {tasks.map((task) => (
              <li key={task.id}>
                <button
                  type="button"
                  aria-pressed={selected.includes(task.id)}
                  onClick={() => toggle(task.id)}
                  className={cn(
                    'flex h-14 w-full items-center px-3 text-left text-lg',
                    selected.includes(task.id) && 'text-[var(--jv-accent)]',
                  )}
                >
                  <span className="truncate">{task.title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter className="border-[var(--jv-edge)] bg-transparent">
          <button type="button" onClick={() => setOpen(false)} className="h-14 rounded-xl px-6 text-lg">
            Fertig
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
