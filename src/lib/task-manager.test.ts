import { describe, expect, it } from 'vitest'
import { localDateKey, parseLocalDate } from '@/lib/dates'
import type { ManagedTask } from './tasks'
import {
  completedOn,
  completesTaskDay,
  countTaskViews,
  formatTaskDate,
  groupTasks,
  patchTaskLocally,
  removeTaskLocally,
  searchTasks,
  sortTasks,
  taskViewForDate,
  tasksDoneToday,
} from './task-manager'

function task(
  id: string,
  patch: Partial<ManagedTask> = {}
): ManagedTask {
  return {
    id,
    user_id: 'user-1',
    title: `Task ${id}`,
    description: null,
    is_completed: false,
    due_date: null,
    priority: 'medium',
    created_at: `2026-07-${id.padStart(2, '0')}T10:00:00Z`,
    updated_at: `2026-07-${id.padStart(2, '0')}T10:00:00Z`,
    ...patch,
  }
}

describe('task manager date handling', () => {
  it('creates date-only keys from local calendar values without UTC conversion', () => {
    const local = new Date(2026, 6, 25, 0, 5)
    expect(localDateKey(local)).toBe('2026-07-25')

    const parsed = parseLocalDate('2026-07-25')
    expect(parsed?.getFullYear()).toBe(2026)
    expect(parsed?.getMonth()).toBe(6)
    expect(parsed?.getDate()).toBe(25)
    expect(formatTaskDate('not-a-date')).toBe('not-a-date')
  })

  it('rejects a date that does not exist', () => {
    expect(parseLocalDate('2026-02-30')).toBeNull()
  })
})

describe('task manager grouping and filters', () => {
  const today = '2026-07-25'
  const tasks = [
    task('1', { due_date: '2026-07-24', priority: 'low' }),
    task('2', { due_date: today, priority: 'high' }),
    task('3', { due_date: '2026-07-26', priority: 'medium' }),
    task('4', { due_date: null, priority: 'high' }),
    task('5', { is_completed: true, due_date: today, priority: 'low' }),
  ]

  it('puts overdue work in Today and completed work only in Completed', () => {
    expect(taskViewForDate(tasks[0], today)).toBe('today')
    expect(taskViewForDate(tasks[2], today)).toBe('upcoming')
    expect(taskViewForDate(tasks[3], today)).toBe('no-date')
    expect(taskViewForDate(tasks[4], today)).toBe('completed')
    expect(countTaskViews(tasks, today)).toEqual({
      today: 2,
      upcoming: 1,
      'no-date': 1,
      completed: 1,
    })
  })

  it('sorts high, medium, then low and filters title or description', () => {
    expect(sortTasks(tasks).map((item) => item.priority)).toEqual([
      'high',
      'high',
      'medium',
      'low',
      'low',
    ])

    const matching = searchTasks(
      [
        task('6', {
          title: 'Write launch brief',
          description: 'Clarify positioning',
          due_date: today,
          priority: 'high',
        }),
        task('7', {
          title: 'Buy groceries',
          description: 'Protein and fruit',
          due_date: today,
          priority: 'low',
        }),
      ],
      { search: 'positioning', priority: 'high' }
    )

    expect(matching.map((item) => item.id)).toEqual(['6'])
  })

  it('searches every view, done tasks last', () => {
    expect(searchTasks(tasks, { search: 'task', priority: 'all' }).map((item) => item.id)).toEqual([
      '2', '4', '3', '1', '5',
    ])
  })
})

describe('task groups', () => {
  const today = '2026-07-25'
  const ids = (groups: ReturnType<typeof groupTasks>) =>
    groups.map((group) => [group.label, group.tasks.map((item) => item.id)])

  it('puts overdue tasks first and by priority within each group', () => {
    const tasks = [
      task('1', { due_date: today, priority: 'low' }),
      task('2', { due_date: today, priority: 'high' }),
      task('3', { due_date: '2026-07-20' }),
    ]
    expect(ids(groupTasks(tasks, 'today', today, 'UTC'))).toEqual([
      ['From earlier', ['3']],
      ['Today', ['2', '1']],
    ])
    // On its own, today's list needs no heading.
    expect(ids(groupTasks(tasks.slice(0, 2), 'today', today, 'UTC'))).toEqual([[null, ['2', '1']]])
  })

  it('splits what is ahead into tomorrow, the next days and later, by date', () => {
    const tasks = [
      task('1', { due_date: '2026-08-02', priority: 'high' }),
      task('2', { due_date: '2026-08-01' }),
      task('3', { due_date: '2026-07-28', priority: 'low' }),
      task('4', { due_date: '2026-07-26' }),
    ]
    expect(ids(groupTasks(tasks, 'upcoming', today, 'UTC'))).toEqual([
      ['Tomorrow', ['4']],
      ['Next 7 days', ['3', '2']],
      ['Later', ['1']],
    ])
  })

  it('tells what was done today in the profile timezone', () => {
    const tasks = [
      // 01:30 on the 25th in Berlin, still the 24th in UTC.
      task('1', { is_completed: true, updated_at: '2026-07-24T23:30:00Z' }),
      task('2', { is_completed: true, updated_at: '2026-07-25T09:00:00Z', due_date: '2026-08-10' }),
      task('3', { is_completed: true, updated_at: '2026-07-20T09:00:00Z' }),
      task('4', { updated_at: '2026-07-25T09:00:00Z' }),
    ]
    expect(tasksDoneToday(tasks, today, 'Europe/Berlin').map((item) => item.id)).toEqual(['2', '1'])
    expect(tasksDoneToday(tasks, today, 'UTC').map((item) => item.id)).toEqual(['2'])
    expect(completedOn(tasks[3], 'UTC')).toBeNull()
    expect(ids(groupTasks(tasks, 'completed', today, 'UTC'))).toEqual([
      ['Today', ['2']],
      ['Earlier', ['1', '3']],
    ])
  })

  it('knows the check-off that leaves nothing open for today', () => {
    const tasks = [
      task('1', { due_date: today }),
      task('2', { due_date: today, is_completed: true }),
      task('3', { due_date: '2026-07-26' }),
      task('4'),
    ]
    expect(completesTaskDay(tasks, '1', today)).toBe(true)
    expect(completesTaskDay(tasks, '3', today)).toBe(false)
    expect(completesTaskDay([...tasks, task('5', { due_date: '2026-07-01' })], '1', today)).toBe(false)
  })
})

describe('optimistic task helpers', () => {
  it('supports completion/reopen patches and rollback with the original task', () => {
    const original = task('1')
    const completed = patchTaskLocally([original], original.id, {
      is_completed: true,
    })
    expect(completed[0].is_completed).toBe(true)

    const rolledBack = patchTaskLocally(completed, original.id, original)
    expect(rolledBack).toEqual([original])
  })

  it('removes a task optimistically without mutating the original array', () => {
    const original = [task('1'), task('2')]
    expect(removeTaskLocally(original, '1').map((item) => item.id)).toEqual([
      '2',
    ])
    expect(original).toHaveLength(2)
  })
})
