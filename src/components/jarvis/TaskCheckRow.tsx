'use client'

import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { JarvisTask } from '@/lib/jarvis/data'
import { useTaskCheckOff } from './useTaskCheckOff'

const PRIORITY_LABEL = { high: 'Hoch', medium: 'Mittel', low: 'Niedrig' } as const

function dueLabel(due: string | null, today: string) {
  if (!due) return null
  if (due < today) return { text: 'Überfällig', overdue: true }
  if (due === today) return { text: 'Heute', overdue: false }
  const [, m, d] = due.split('-')
  return { text: `${d}.${m}.`, overdue: false }
}

export function TaskCheckRow({
  task,
  today,
  done,
  onCheck,
}: {
  task: JarvisTask
  today: string
  done: boolean
  onCheck: (task: JarvisTask) => void
}) {
  const due = dueLabel(task.due_date, today)
  return (
    <li className={cn('flex h-[72px] items-center gap-4 border-b border-[var(--jv-edge)] px-2 transition-opacity', done && 'opacity-50')}>
      <button
        type="button"
        disabled={done}
        onClick={() => onCheck(task)}
        aria-label={`${task.title} ${done ? 'erledigt' : 'erledigen'}`}
        className={cn(
          'grid size-14 shrink-0 place-items-center rounded-xl border-2 transition-transform active:scale-95',
          done ? 'border-[var(--jv-accent)] bg-[var(--jv-accent)]/20' : 'border-[var(--jv-edge)]',
        )}
      >
        {done && <Check className="size-7 text-[var(--jv-accent)]" aria-hidden="true" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn('truncate text-lg', done && 'line-through')}>{task.title}</p>
        <p className="text-sm text-[var(--jv-muted)]">
          {due && <span className={cn(due.overdue && 'text-[var(--jv-warn)]')}>{due.text} · </span>}
          {PRIORITY_LABEL[task.priority]}
        </p>
      </div>
    </li>
  )
}

export function TaskList({
  tasks,
  today,
  userId,
  emptyText,
}: {
  tasks: JarvisTask[]
  today: string
  userId: string
  emptyText: string
}) {
  const { isDone, check } = useTaskCheckOff(userId)
  if (tasks.length === 0) return <p className="py-6 text-center text-lg text-[var(--jv-muted)]">{emptyText}</p>
  return (
    <ul>
      {tasks.map((task) => (
        <TaskCheckRow key={task.id} task={task} today={today} done={isDone(task.id)} onCheck={(t) => void check(t)} />
      ))}
    </ul>
  )
}
