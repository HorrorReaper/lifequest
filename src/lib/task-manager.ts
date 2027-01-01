import { addDays, dateInTimezone, parseLocalDate } from '@/lib/dates'

// Grouping and counting take the current day as a required argument rather
// than defaulting to the browser's. The default used to be `localDateKey()`,
// which made the Today column roll over on the device clock while the rest of
// the app used the profile timezone. Requiring it forces every caller to say
// which day it means.
import type { ManagedTask, TaskPriority } from './tasks'

export type TaskView = 'today' | 'upcoming' | 'no-date' | 'completed'
export type TaskPriorityFilter = TaskPriority | 'all'

export interface TaskFilters {
  search: string
  priority: TaskPriorityFilter
}

export const TASK_VIEW_LABELS: Record<TaskView, string> = {
  today: 'Today',
  upcoming: 'Upcoming',
  'no-date': 'No date',
  completed: 'Done',
}

export const TASK_PRIORITY_ORDER: Record<TaskPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
}

// English on purpose, like the rest of the interface: the browser's own
// locale used to turn "Oct 30" into "30. Okt." inside an English sentence.
export function formatTaskDate(
  dateKey: string,
  locale = 'en-US',
  options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }
): string {
  const date = parseLocalDate(dateKey)
  if (!date) return dateKey
  return new Intl.DateTimeFormat(locale, options).format(date)
}

export function taskViewForDate(
  task: Pick<ManagedTask, 'due_date' | 'is_completed'>,
  todayKey: string
): TaskView {
  if (task.is_completed) return 'completed'
  if (!task.due_date) return 'no-date'
  return task.due_date <= todayKey ? 'today' : 'upcoming'
}

export function sortTasks(tasks: ManagedTask[]): ManagedTask[] {
  return [...tasks].sort((left, right) => {
    const priorityDifference =
      TASK_PRIORITY_ORDER[left.priority] - TASK_PRIORITY_ORDER[right.priority]
    if (priorityDifference !== 0) return priorityDifference

    if (left.due_date && right.due_date) {
      const dueDifference = left.due_date.localeCompare(right.due_date)
      if (dueDifference !== 0) return dueDifference
    } else if (left.due_date) {
      return -1
    } else if (right.due_date) {
      return 1
    }

    const createdDifference = right.created_at.localeCompare(left.created_at)
    if (createdDifference !== 0) return createdDifference
    return left.title.localeCompare(right.title)
  })
}

export function filtersActive(filters: TaskFilters): boolean {
  return Boolean(filters.search.trim()) || filters.priority !== 'all'
}

/**
 * Every task matching the search and the priority, whatever view it is in:
 * open ones first, done ones after. Someone searching knows the task's name,
 * not which view it ended up in.
 */
export function searchTasks(
  tasks: ManagedTask[],
  filters: TaskFilters
): ManagedTask[] {
  const normalizedSearch = filters.search.trim().toLocaleLowerCase()

  const matching = sortTasks(
    tasks.filter((task) => {
      if (filters.priority !== 'all' && task.priority !== filters.priority) {
        return false
      }
      if (!normalizedSearch) return true

      return `${task.title} ${task.description ?? ''}`
        .toLocaleLowerCase()
        .includes(normalizedSearch)
    })
  )
  return [
    ...matching.filter((task) => !task.is_completed),
    ...matching.filter((task) => task.is_completed),
  ]
}

/**
 * The day a done task was completed. Tasks store no completion time, so this
 * is the day of their last change, the same reading the evening recap uses:
 * editing a done task later moves it to that day.
 */
export function completedOn(task: ManagedTask, timezone: string): string | null {
  if (!task.is_completed || !task.updated_at) return null
  const changed = new Date(task.updated_at)
  return Number.isNaN(changed.getTime()) ? null : dateInTimezone(changed, timezone)
}

export interface TaskGroup {
  key: string
  /** Null when the view needs no heading. */
  label: string | null
  tasks: ManagedTask[]
}

/** The groups a view shows, in order, without the empty ones. */
export function groupTasks(
  tasks: ManagedTask[],
  view: TaskView,
  todayKey: string,
  timezone: string
): TaskGroup[] {
  const inView = sortTasks(tasks.filter((task) => taskViewForDate(task, todayKey) === view))
  const due = (task: ManagedTask) => task.due_date ?? ''
  let groups: TaskGroup[]

  if (view === 'today') {
    const earlier = inView.filter((task) => due(task) < todayKey)
    groups = [
      { key: 'earlier', label: 'From earlier', tasks: earlier },
      {
        key: 'today',
        label: earlier.length > 0 ? 'Today' : null,
        tasks: inView.filter((task) => due(task) === todayKey),
      },
    ]
  } else if (view === 'upcoming') {
    const tomorrow = addDays(todayKey, 1)
    const weekEnd = addDays(todayKey, 7)
    // By date here: what comes first matters more than how important it is.
    const later = inView
      .filter((task) => due(task) > tomorrow)
      .sort((left, right) => due(left).localeCompare(due(right)))
    groups = [
      { key: 'tomorrow', label: 'Tomorrow', tasks: inView.filter((task) => due(task) === tomorrow) },
      { key: 'week', label: 'Next 7 days', tasks: later.filter((task) => due(task) <= weekEnd) },
      { key: 'later', label: 'Later', tasks: later.filter((task) => due(task) > weekEnd) },
    ]
  } else if (view === 'completed') {
    const latest = [...inView].sort((left, right) => right.updated_at.localeCompare(left.updated_at))
    groups = [
      { key: 'done-today', label: 'Today', tasks: latest.filter((task) => completedOn(task, timezone) === todayKey) },
      { key: 'done-earlier', label: 'Earlier', tasks: latest.filter((task) => completedOn(task, timezone) !== todayKey) },
    ]
  } else {
    groups = [{ key: 'no-date', label: null, tasks: inView }]
  }

  return groups.filter((group) => group.tasks.length > 0)
}

/** Everything ticked off today, latest first, whatever its due date was. */
export function tasksDoneToday(tasks: ManagedTask[], todayKey: string, timezone: string): ManagedTask[] {
  return tasks
    .filter((task) => completedOn(task, timezone) === todayKey)
    .sort((left, right) => right.updated_at.localeCompare(left.updated_at))
}

/** True when ticking off `taskId` leaves nothing open for today. */
export function completesTaskDay(tasks: ManagedTask[], taskId: string, todayKey: string): boolean {
  const open = tasks.filter((task) => taskViewForDate(task, todayKey) === 'today')
  return open.length === 1 && open[0].id === taskId
}

export function countTaskViews(
  tasks: ManagedTask[],
  todayKey: string
): Record<TaskView, number> {
  return tasks.reduce<Record<TaskView, number>>(
    (counts, task) => {
      counts[taskViewForDate(task, todayKey)] += 1
      return counts
    },
    { today: 0, upcoming: 0, 'no-date': 0, completed: 0 }
  )
}

export function patchTaskLocally(
  tasks: ManagedTask[],
  taskId: string,
  patch: Partial<ManagedTask>
): ManagedTask[] {
  return tasks.map((task) => (task.id === taskId ? { ...task, ...patch } : task))
}

export function removeTaskLocally(
  tasks: ManagedTask[],
  taskId: string
): ManagedTask[] {
  return tasks.filter((task) => task.id !== taskId)
}
