import { Flag } from 'lucide-react'
import type { TaskPriority } from '@/lib/tasks'
import { cn } from '@/lib/utils'

const LABELS: Record<TaskPriority, string> = { high: 'High', medium: 'Medium', low: 'Low' }

const TEXT: Record<TaskPriority, string> = {
  high: 'text-red-700 dark:text-red-300',
  medium: 'text-amber-800 dark:text-amber-300',
  low: 'text-sky-800 dark:text-sky-300',
}

/** The open check circle in the priority's colour. The word says it as well. */
export const PRIORITY_CIRCLE: Record<TaskPriority, string> = {
  high: 'border-red-600/80 dark:border-red-400/80',
  medium: 'border-amber-500 dark:border-amber-400/80',
  low: 'border-sky-600/60 dark:border-sky-400/70',
}

export function TaskPriorityLabel({ priority }: { priority: TaskPriority }) {
  return (
    <span className={cn('inline-flex items-center gap-1 font-semibold', TEXT[priority])}>
      <Flag className="size-3.5 fill-current" aria-hidden="true" />
      {LABELS[priority]}
      <span className="sr-only"> priority</span>
    </span>
  )
}
