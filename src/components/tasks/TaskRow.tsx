'use client'

import {
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  Coins,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Sun,
  Trash2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CompletionToggle } from '@/components/ui/completion-toggle'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { addDays } from '@/lib/dates'
import { canBetOn, type TaskBet } from '@/lib/task-bets'
import { formatTaskDate } from '@/lib/task-manager'
import type { ManagedTask } from '@/lib/tasks'
import { cn } from '@/lib/utils'
import { PRIORITY_CIRCLE, TaskPriorityLabel } from './task-priority'
import styles from './task-row.module.css'

/** A task just ticked off: its tick is playing, then its row closes. */
export type SettlingPhase = 'ticked' | 'leaving'

/** What a row can do with its task. */
export interface TaskRowActions {
  onToggle: (task: ManagedTask, completed: boolean) => void
  onEdit: (task: ManagedTask) => void
  onMove: (task: ManagedTask, dueDate: string) => void
  onBet: (task: ManagedTask) => void
  onDelete: (task: ManagedTask) => void
}

interface TaskRowProps extends TaskRowActions {
  task: ManagedTask
  todayKey: string
  /** When a done task was completed, if that is worth saying. */
  doneOn?: string | null
  /** Say when it is due; under a heading such as "Tomorrow" that is said. */
  showDue?: boolean
  /** The task's description, on one line. */
  showDescription?: boolean
  planned?: boolean
  busy?: boolean
  bet?: TaskBet
  betsEnabled?: boolean
  settling?: SettlingPhase
  /** Everything for the day is done. */
  allDone?: boolean
  waveIndex?: number
  /** Offer "Do today" in the row itself: for tasks without a date. */
  offerToday?: boolean
}

/**
 * One task: the check circle, the task itself as a button that opens it, and
 * everything else behind one menu.
 */
export function TaskRow({
  task,
  todayKey,
  doneOn = null,
  showDue = false,
  showDescription = true,
  planned = false,
  busy = false,
  bet,
  betsEnabled = false,
  settling,
  allDone = false,
  waveIndex,
  offerToday = false,
  onToggle,
  onEdit,
  onMove,
  onBet,
  onDelete,
}: TaskRowProps) {
  const done = task.is_completed || settling !== undefined
  // What is said about an open task stays until its row closes, so the row
  // does not shrink under its own tick.
  const detailed = !task.is_completed || settling !== undefined
  const overdue = detailed && task.due_date !== null && task.due_date < todayKey
  const tomorrow = addDays(todayKey, 1)
  // The due date is what an open bet is on, so it stays.
  const movable = bet?.status !== 'open'

  return (
    <li className={cn(styles.row, settling === 'leaving' && styles.leaving)}>
      <div className={styles.content}>
        <div className="flex min-h-15 items-center gap-1 py-1.5 pr-1.5 pl-4">
          <CompletionToggle
            checked={done}
            onCheckedChange={(completed) => onToggle(task, completed)}
            busy={busy}
            itemLabel={task.title}
            celebrating={settling === 'ticked'}
            allDone={allDone}
            waveIndex={waveIndex}
            openClassName={PRIORITY_CIRCLE[task.priority]}
          />
          <button
            type="button"
            onClick={() => onEdit(task)}
            disabled={busy}
            aria-label={`Edit ${task.title}`}
            className="ml-1.5 min-h-12 min-w-0 flex-1 cursor-pointer rounded-lg px-1.5 py-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span
              className={cn(
                'block text-base leading-snug break-words',
                done ? 'text-muted-foreground' : 'font-medium'
              )}
            >
              <span className={cn(styles.title, done && styles.struck, settling === 'ticked' && styles.striking)}>
                {task.title}
              </span>
            </span>
            {showDescription && detailed && task.description && (
              <span className="mt-0.5 line-clamp-1 text-sm break-all text-muted-foreground">{task.description}</span>
            )}
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-sm text-muted-foreground empty:hidden">
              {detailed && <TaskPriorityLabel priority={task.priority} />}
              {overdue && (
                <span className="inline-flex items-center gap-1 text-amber-900 dark:text-amber-200">
                  <CalendarDays className="size-3.5" aria-hidden="true" />
                  From {formatTaskDate(task.due_date!)}
                </span>
              )}
              {detailed && !overdue && showDue && task.due_date && (
                <span className="inline-flex items-center gap-1">
                  <CalendarDays className="size-3.5" aria-hidden="true" />
                  {task.due_date === todayKey
                    ? 'Today'
                    : task.due_date === tomorrow
                      ? 'Tomorrow'
                      : formatTaskDate(task.due_date, 'en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                </span>
              )}
              {detailed && planned && (
                <span className="inline-flex items-center gap-1 font-medium text-primary">
                  <CalendarCheck className="size-3.5" aria-hidden="true" />
                  In today&apos;s plan
                </span>
              )}
              {bet && <BetLabel bet={bet} />}
              {doneOn && <span>{formatTaskDate(doneOn)}</span>}
            </span>
          </button>

          {offerToday && !done && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => onMove(task, todayKey)}
              disabled={busy}
              aria-label={`Do ${task.title} today`}
              className="h-10 shrink-0 bg-primary/12 px-3 font-semibold text-primary hover:bg-primary/20 sm:h-9"
            >
              Do today
            </Button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={busy}
              aria-label={`More for ${task.title}`}
              className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted data-popup-open:text-foreground"
            >
              <MoreHorizontal className="size-5" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 rounded-xl [&_[data-slot=dropdown-menu-item]]:min-h-11 [&_[data-slot=dropdown-menu-item]]:gap-2.5 [&_[data-slot=dropdown-menu-item]]:px-2.5 [&_[data-slot=dropdown-menu-item]]:text-[0.9375rem]">
              {done ? (
                <DropdownMenuItem onClick={() => onToggle(task, false)}>
                  <RotateCcw />
                  Reopen
                </DropdownMenuItem>
              ) : (
                <>
                  {movable && !offerToday && task.due_date !== todayKey && (
                    <DropdownMenuItem onClick={() => onMove(task, todayKey)}>
                      <Sun />
                      Do today
                    </DropdownMenuItem>
                  )}
                  {movable && task.due_date !== tomorrow && (
                    <DropdownMenuItem onClick={() => onMove(task, tomorrow)}>
                      <CalendarClock />
                      Move to tomorrow
                    </DropdownMenuItem>
                  )}
                  {betsEnabled && canBetOn(task, todayKey, bet) && (
                    <DropdownMenuItem onClick={() => onBet(task)}>
                      <Coins />
                      Bet coins
                    </DropdownMenuItem>
                  )}
                </>
              )}
              <DropdownMenuItem onClick={() => onEdit(task)}>
                <Pencil />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => onDelete(task)}>
                <Trash2 />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </li>
  )
}

/** A task's bet: what is at stake while it runs, and how it went. */
function BetLabel({ bet }: { bet: TaskBet }) {
  const look =
    bet.status === 'open'
      ? { tone: 'text-amber-800 dark:text-amber-200', text: `Bet ${bet.stake} · win ${bet.stake * 2}` }
      : bet.status === 'won'
        ? { tone: 'text-emerald-800 dark:text-emerald-200', text: `Won ${bet.payout}` }
        : { tone: '', text: `Lost ${bet.stake}` }
  return (
    <span className={cn('inline-flex items-center gap-1 font-medium', look.tone)}>
      <Coins className="size-3.5" aria-hidden="true" />
      <span>{look.text}</span>
    </span>
  )
}
