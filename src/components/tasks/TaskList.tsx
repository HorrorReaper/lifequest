'use client'

import { TaskManager } from './TaskManager'

export interface TaskListProps {
  userId: string
  /** The user's current day, resolved from their profile timezone. */
  today: string
  /** The profile timezone; needed by the full layout (see TaskManager). */
  timezone?: string
  /** The page's title, when the manager is the whole page. */
  title?: string
  /** Compact mode for dashboard widget */
  compact?: boolean
  /** Limit how many tasks to display */
  limit?: number
  /** Show only open (incomplete) tasks */
  onlyOpen?: boolean
  /** Open the add-task form when the widget mounts */
  initiallyOpen?: boolean
  /** Filter the existing task collection; new tasks inherit this project. */
  projectId?: string
  /** Admin work does not award task XP. Defaults to the public Tasks behavior. */
  awardCompletionXp?: boolean
  /** Tasks that have a block in today's plan. */
  plannedTaskIds?: readonly string[]
}


/**
 * Backward-compatible dashboard entry point.
 * The full `/tasks` route uses the same controller with the manager layout.
 */
export function TaskList(props: TaskListProps) {
  return <TaskManager {...props} />
}
