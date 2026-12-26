import { describe, expect, it } from 'vitest'
import {
  durationFigure,
  formatRelativeMinutes,
  nextUpFor,
  plannedTaskProgress,
  openTasksBehind,
  splitPlanByTime,
  type PlanStatusBlock,
} from '@/lib/dashboard-plan'

function block(
  id: string,
  startTime: string,
  endTime: string,
  extra: Partial<PlanStatusBlock> = {}
): PlanStatusBlock {
  return { id, startTime, endTime, title: id, ...extra }
}

const at = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

describe('splitPlanByTime', () => {
  it('sorts blocks into behind, now and ahead by the clock', () => {
    const split = splitPlanByTime(
      [block('c', '14:00', '15:00'), block('a', '08:00', '09:00'), block('b', '10:00', '12:00')],
      at('11:00')
    )
    expect(split.ordered.map((b) => b.id)).toEqual(['a', 'b', 'c'])
    expect(split.past.map((b) => b.id)).toEqual(['a'])
    expect(split.current?.id).toBe('b')
    expect(split.upcoming.map((b) => b.id)).toEqual(['c'])
  })
})

describe('nextUpFor', () => {
  const base = { nowMinutes: at('12:00'), openTaskCount: 3, openHabits: 2 }

  it('asks for a first task on an empty account, and for a plan otherwise', () => {
    expect(nextUpFor({ ...base, blocks: [], openTaskCount: 0 }).kind).toBe('first-task')
    expect(nextUpFor({ ...base, blocks: [] }).kind).toBe('plan-day')
  })

  it('puts the morning briefing before a first task while the briefing is open', () => {
    expect(nextUpFor({ ...base, blocks: [], openTaskCount: 0, briefingOpen: true }).kind).toBe('plan-day')
    expect(nextUpFor({ ...base, blocks: [], openTaskCount: 0, briefingOpen: false }).kind).toBe('first-task')
    expect(
      nextUpFor({ ...base, blocks: [], openTaskCount: 0, briefingOpen: true, eveningReviewDue: true }).kind
    ).toBe('evening-review')
  })

  it('leads with the running block, then the next one', () => {
    const blocks = [block('now', '11:30', '12:30'), block('later', '14:00', '15:00')]
    expect(nextUpFor({ ...base, blocks })).toMatchObject({
      kind: 'current',
      minutesLeft: 30,
    })
    expect(nextUpFor({ ...base, blocks, nowMinutes: at('13:00') })).toMatchObject({
      kind: 'next',
      minutesUntil: 60,
    })
  })

  // The confirmed bug: once every block was over, the dashboard called the
  // day done while the tasks in those blocks were still open.
  it('never calls a day done just because every block is over', () => {
    const blocks = [
      block('a', '08:00', '09:00', { taskId: 't1', taskCompleted: false }),
      block('b', '09:00', '10:00', { taskId: 't2', taskCompleted: false }),
      block('c', '10:00', '11:00', { taskId: 't3', taskCompleted: true }),
    ]
    expect(nextUpFor({ ...base, blocks })).toMatchObject({
      kind: 'open-after-plan',
      moreOpen: 1,
    })
  })

  it('reports the plan as over -- not as done -- when no linked task is open', () => {
    const blocks = [block('a', '08:00', '09:00'), block('b', '09:00', '10:00', { taskId: 't1', taskCompleted: true })]
    expect(nextUpFor({ ...base, blocks })).toEqual({ kind: 'plan-finished', openHabits: 2 })
  })
})

describe('nextUpFor, tasks and reflections', () => {
  const base = { nowMinutes: at('12:00'), openTaskCount: 3, openHabits: 0 }
  const reflection = (templateId: string, written: boolean) => ({
    templateId,
    title: templateId,
    written,
  })

  it('names the tasks due today when there is no plan yet', () => {
    expect(
      nextUpFor({ ...base, blocks: [], dueTodayCount: 4, overdueCount: 1 })
    ).toEqual({ kind: 'tasks-due', dueToday: 4, overdue: 1 })
    // Open tasks without a due date still only ask for a plan.
    expect(nextUpFor({ ...base, blocks: [] }).kind).toBe('plan-day')
  })

  it('carries how long the running block is, for its progress', () => {
    expect(
      nextUpFor({ ...base, blocks: [block('now', '11:30', '13:00')] })
    ).toMatchObject({ kind: 'current', minutesLeft: 60, durationMinutes: 90 })
  })

  it('counts the planned tasks behind an open one', () => {
    const blocks = [
      block('a', '08:00', '09:00', { taskId: 't1', taskCompleted: false }),
      block('b', '09:00', '10:00', { taskId: 't2', taskCompleted: true }),
      block('c', '10:00', '10:30', { taskId: 't2', taskCompleted: true }),
    ]
    expect(nextUpFor({ ...base, blocks })).toMatchObject({
      kind: 'open-after-plan',
      plannedTasks: 2,
      plannedDone: 1,
    })
  })

  it('puts open habits before reflections', () => {
    const blocks = [block('a', '08:00', '09:00')]
    expect(
      nextUpFor({ ...base, blocks, openHabits: 2, reflections: [reflection('j1', false)] })
    ).toEqual({ kind: 'plan-finished', openHabits: 2 })
  })

  it('points at the first unwritten reflection, then says the journal is done', () => {
    const blocks = [block('a', '08:00', '09:00')]
    expect(
      nextUpFor({
        ...base,
        blocks,
        reflections: [reflection('j1', true), reflection('j2', false)],
      })
    ).toEqual({
      kind: 'journal-open',
      reflection: reflection('j2', false),
      planned: 2,
      written: 1,
    })
    expect(
      nextUpFor({ ...base, blocks, reflections: [reflection('j1', true)] })
    ).toEqual({ kind: 'journal-done', written: 1 })
    expect(nextUpFor({ ...base, blocks })).toEqual({ kind: 'plan-finished', openHabits: 0 })
  })
})

describe('nextUpFor, evening review', () => {
  const base = { nowMinutes: at('19:00'), openTaskCount: 3, openHabits: 2 }

  it('asks for the evening review once no block is running or ahead', () => {
    const blocks = [
      block('a', '08:00', '09:00', { taskId: 't1', taskCompleted: false }),
      block('b', '10:00', '11:00'),
    ]
    expect(nextUpFor({ ...base, blocks, eveningReviewDue: true })).toEqual({
      kind: 'evening-review',
      openTasks: 1,
      openHabits: 2,
    })
    // Without it due, the open task leads again.
    expect(nextUpFor({ ...base, blocks }).kind).toBe('open-after-plan')
  })

  it('asks for it on an evening without a plan too', () => {
    expect(nextUpFor({ ...base, blocks: [], eveningReviewDue: true })).toEqual({
      kind: 'evening-review',
      openTasks: 0,
      openHabits: 2,
    })
  })

  it('never puts it ahead of a block that is running or still to come', () => {
    const running = [block('late', '18:30', '19:30')]
    expect(nextUpFor({ ...base, blocks: running, eveningReviewDue: true }).kind).toBe('current')
    const ahead = [block('later', '20:00', '20:30')]
    expect(nextUpFor({ ...base, blocks: ahead, eveningReviewDue: true }).kind).toBe('next')
  })
})

describe('plannedTaskProgress', () => {
  it('counts each linked task once and skips blocks without one', () => {
    expect(
      plannedTaskProgress([
        block('a', '08:00', '09:00', { taskId: 't1', taskCompleted: true }),
        block('b', '09:00', '10:00', { taskId: 't1', taskCompleted: true }),
        block('c', '10:00', '11:00', { taskId: 't2', taskCompleted: false }),
        block('d', '11:00', '12:00'),
      ])
    ).toEqual({ planned: 2, done: 1 })
  })
})

describe('durationFigure', () => {
  it('splits a duration into a figure and its unit', () => {
    expect(durationFigure(45)).toEqual({ value: '45', unit: 'min' })
    expect(durationFigure(80)).toEqual({ value: '1 h 20', unit: 'min' })
    expect(durationFigure(120)).toEqual({ value: '2', unit: 'h' })
    expect(durationFigure(-4)).toEqual({ value: '0', unit: 'min' })
  })
})

describe('openTasksBehind', () => {
  it('counts each open linked task once and ignores blocks without a task', () => {
    const past = [
      block('a', '08:00', '09:00', { taskId: 't1', taskCompleted: false }),
      block('b', '09:00', '10:00', { taskId: 't1', taskCompleted: false }),
      block('c', '10:00', '11:00'),
      block('d', '11:00', '11:30', { taskId: 't2', taskCompleted: true }),
    ]
    expect(openTasksBehind(past).map((b) => b.id)).toEqual(['a'])
  })
})

describe('formatRelativeMinutes', () => {
  it('reads as minutes, then hours and minutes', () => {
    expect(formatRelativeMinutes(5)).toBe('5 min')
    expect(formatRelativeMinutes(60)).toBe('1 h')
    expect(formatRelativeMinutes(80)).toBe('1 h 20 min')
    expect(formatRelativeMinutes(-3)).toBe('0 min')
  })
})

describe('nextUpFor, plan tomorrow', () => {
  const base = { nowMinutes: at('21:00'), openTaskCount: 0, openHabits: 0 }

  it('comes after a due evening review and before the rest, without blocks', () => {
    expect(nextUpFor({ ...base, blocks: [], eveningReviewDue: true, planTomorrowDue: true }).kind).toBe('evening-review')
    expect(nextUpFor({ ...base, blocks: [], planTomorrowDue: true }).kind).toBe('plan-tomorrow')
    expect(nextUpFor({ ...base, blocks: [], openTaskCount: 3, dueTodayCount: 2, planTomorrowDue: true }).kind).toBe('plan-tomorrow')
  })

  it('waits for a running or upcoming block, then comes before what the day left open', () => {
    const evening = block('read', '21:30', '22:00')
    expect(nextUpFor({ ...base, blocks: [evening], planTomorrowDue: true }).kind).toBe('next')
    const open = block('write', '09:00', '10:00', { taskId: 't1', taskCompleted: false })
    expect(nextUpFor({ ...base, blocks: [open], openHabits: 2 }).kind).toBe('open-after-plan')
    expect(nextUpFor({ ...base, blocks: [open], openHabits: 2, planTomorrowDue: true }).kind).toBe('plan-tomorrow')
  })

  it('is not offered when not due', () => {
    expect(nextUpFor({ ...base, blocks: [] }).kind).not.toBe('plan-tomorrow')
  })
})
