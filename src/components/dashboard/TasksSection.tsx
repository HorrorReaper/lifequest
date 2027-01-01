'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, ChevronDown, ListTodo, Loader2, Plus } from 'lucide-react'
import { playTickSound } from '@/lib/check-sound'
import { createClient } from '@/lib/supabase/client'
import { completeTaskWithReward, createTask, type TaskPriority } from '@/lib/tasks'
import type { DashboardTask } from '@/lib/dashboard-tasks'
import { useUserStore } from '@/lib/stores/user-store'
import { formatTaskDate } from '@/lib/task-manager'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { ClickableSection } from '@/components/dashboard/ClickableSection'
import { SectionAddButton } from '@/components/dashboard/SectionAddButton'
import { SectionStatHeader } from '@/components/dashboard/SectionStatHeader'
import { TaskEditorDialog, type TaskEditorDraft } from '@/components/tasks/TaskEditorDialog'

interface TasksSectionProps {
  userId: string
  /** The user's current day, from the profile timezone. */
  today?: string
  /** Tasks with a block in today's plan, marked "In plan". */
  plannedTaskIds?: readonly string[]
  /** Due today or earlier. */
  dueTasks: DashboardTask[]
  /**
   * Open tasks with no due date, shown only when nothing is due.
   *
   * The dashboard's task query has always included undated tasks, so leaving
   * them out entirely would show an empty section to anyone who never sets due
   * dates while they hold a full backlog.
   */
  undatedTasks: DashboardTask[]
  /** Every open task, for the footer count. */
}

const TASKS_PREVIEW_COUNT = 5

const priorityStripe: Record<TaskPriority, string> = {
  high: 'bg-red-500',
  medium: 'bg-yellow-500',
  low: 'bg-blue-500',
}

export function TasksSection({
  userId,
  today,
  plannedTaskIds = [],
  dueTasks,
  undatedTasks,
}: TasksSectionProps) {
  const [supabase] = useState(() => createClient())
  const router = useRouter()
  const addXp = useUserStore((state) => state.addXp)

  const [completedIds, setCompletedIds] = useState<Set<string>>(() => new Set())
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorSaving, setEditorSaving] = useState(false)
  const [editorError, setEditorError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)

  async function handleCreate(draft: TaskEditorDraft) {
    setEditorSaving(true)
    setEditorError(null)
    try {
      await createTask(supabase, userId, draft)
      setEditorOpen(false)
      window.dispatchEvent(new CustomEvent('lifequest-data-updated'))
      router.refresh()
    } catch (createError) {
      setEditorError(
        createError instanceof Error && createError.message
          ? createError.message
          : 'Could not create the task.'
      )
    } finally {
      setEditorSaving(false)
    }
  }

  const showingUndated = dueTasks.length === 0 && undatedTasks.length > 0
  const tasks = dueTasks.length > 0 ? dueTasks : undatedTasks
  const overdueCount = dueTasks.filter((task) => task.isOverdue).length

  async function completeTask(task: DashboardTask) {
    if (busyId || completedIds.has(task.id)) return

    setBusyId(task.id)
    setError(null)
    setCompletedIds((current) => new Set(current).add(task.id))
    playTickSound()

    try {
      // Pays XP once per task, however often it is reopened and completed.
      const result = await completeTaskWithReward(supabase, userId, task)
      if (result.awarded) addXp(5, result.previousTotal)

      window.dispatchEvent(new CustomEvent('lifequest-data-updated'))
      router.refresh()
    } catch (toggleError) {
      setCompletedIds((current) => {
        const next = new Set(current)
        next.delete(task.id)
        return next
      })
      setError(
        toggleError instanceof Error && toggleError.message
          ? toggleError.message
          : `Could not complete ${task.title}.`
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <ClickableSection href="/tasks" className="rounded-2xl border bg-card p-5">
      {/* Empty, the section's own "Add task" button is the way in. The
          number counts what is due today itself; overdue and undated work
          sits beside it as chips rather than inflating it. */}
      <SectionStatHeader
        icon={ListTodo}
        title="Tasks"
        href="/tasks"
        value={tasks.length > 0 ? dueTasks.length - overdueCount : undefined}
        unit="due today"
        action={
          tasks.length > 0 && (
            <SectionAddButton label="Add task" onClick={() => setEditorOpen(true)} />
          )
        }
      />

      {(overdueCount > 0 || showingUndated) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {overdueCount > 0 && (
            <span className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-sm font-medium tabular-nums text-destructive sm:text-xs">
              {overdueCount} overdue
            </span>
          )}
          {showingUndated && (
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-sm tabular-nums text-muted-foreground sm:text-xs">
              {undatedTasks.length} without a date
            </span>
          )}
        </div>
      )}

      {tasks.length === 0 ? (
        <div className="mt-4 space-y-3">
          <p className="text-base leading-relaxed text-muted-foreground">
            Nothing due today. Capture the next thing that needs doing.
          </p>
          <Button size="sm" variant="outline" onClick={() => setEditorOpen(true)}>
            <Plus />
            Add task
          </Button>
        </div>
      ) : (
        <>
          <ul className="mt-4 space-y-2">
            {(expanded ? tasks : tasks.slice(0, TASKS_PREVIEW_COUNT)).map((task) => {
              const done = completedIds.has(task.id)
              const busy = busyId === task.id

              return (
                <li key={task.id}>
                  {/* Sized to match HabitsSection: mobile-first, stepping back
                      down at sm where a cursor needs less room than a thumb. */}
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={done}
                    aria-label={done ? `${task.title}, completed` : `Complete ${task.title}`}
                    onClick={() => void completeTask(task)}
                    disabled={busy || done}
                    className={cn(
                      'flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border px-3 text-left transition-colors disabled:cursor-default disabled:opacity-60 sm:min-h-12',
                      done
                        ? 'border-primary/40 bg-primary/5'
                        : 'border-border bg-background hover:border-foreground/25 hover:bg-muted/50'
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'w-[3px] shrink-0 rounded-full',
                        'h-8 sm:h-7',
                        priorityStripe[task.priority]
                      )}
                    />
                    <span
                      className={cn(
                        'flex size-7 shrink-0 items-center justify-center rounded-md border transition-colors sm:size-6',
                        done ? 'border-primary bg-primary text-primary-foreground' : 'border-border'
                      )}
                    >
                      {busy ? (
                        <Loader2 className="size-4 animate-spin sm:size-3.5" />
                      ) : (
                        done && <Check className="size-4 sm:size-3.5" />
                      )}
                    </span>
                    <span
                      className={cn(
                        'min-w-0 flex-1 truncate text-base',
                        done && 'text-muted-foreground line-through'
                      )}
                    >
                      {task.title}
                    </span>
                    {!done && plannedTaskIds.includes(task.id) && (
                      <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-sm font-medium text-primary">
                        In plan
                      </span>
                    )}
                    {task.dueDate && (
                      <span
                        className={cn(
                          'shrink-0 text-sm tabular-nums sm:text-xs',
                          task.isOverdue ? 'text-destructive' : 'text-muted-foreground'
                        )}
                      >
                        {task.isOverdue ? 'Overdue' : `Due ${formatTaskDate(task.dueDate)}`}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>

          {tasks.length > TASKS_PREVIEW_COUNT && (
            <button
              type="button"
              onClick={() => setExpanded((current) => !current)}
              aria-expanded={expanded}
              className="mt-2 flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:text-xs"
            >
              {expanded ? 'Show less' : `Show ${tasks.length - TASKS_PREVIEW_COUNT} more`}
              <ChevronDown
                className={cn('size-4 transition-transform sm:size-3.5', expanded && 'rotate-180')}
              />
            </button>
          )}
        </>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}


      <TaskEditorDialog
        key={editorOpen ? 'open' : 'closed'}
        open={editorOpen}
        task={null}
        today={today}
        saving={editorSaving}
        error={editorError}
        onOpenChange={(open) => {
          setEditorOpen(open)
          if (!open) setEditorError(null)
        }}
        onSubmit={handleCreate}
      />
    </ClickableSection>
  )
}
