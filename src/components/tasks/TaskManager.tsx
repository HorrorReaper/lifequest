'use client'

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useRouter } from 'next/navigation'
import { useReducedMotion } from 'framer-motion'
import {
  Coins,
  Inbox,
  ListTodo,
  Plus,
  Search,
  TriangleAlert,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { SummitCard } from '@/components/scene/SummitCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { SearchInput } from '@/components/ui/search-input'
import { ViewTabs } from '@/components/ui/view-tabs'
import { playTickSound } from '@/lib/check-sound'
import { useUserStore } from '@/lib/stores/user-store'
import { createClient } from '@/lib/supabase/client'
import { formatDateOnly } from '@/lib/dates'
import { claimDayCelebration, releaseDayCelebration } from '@/lib/day-celebration'
import {
  completedOn,
  completesTaskDay,
  countTaskViews,
  filtersActive,
  groupTasks,
  removeTaskLocally,
  searchTasks,
  sortTasks,
  TASK_VIEW_LABELS,
  tasksDoneToday,
  type TaskPriorityFilter,
  type TaskView,
} from '@/lib/task-manager'
import {
  awardTaskCompletionXp,
  createTask,
  deleteTask,
  fetchTasks,
  toggleTask,
  updateTask,
  type ManagedTask,
} from '@/lib/tasks'
import {
  describeSettledBet,
  fetchTaskBets,
  isDueDateLockedError,
  placeTaskBet,
  PLACE_BET_MESSAGES,
  settleTaskBets,
  type TaskBet,
} from '@/lib/task-bets'
import { TaskBetDialog } from './TaskBetDialog'
import { TaskDeleteDialog } from './TaskDeleteDialog'
import {
  TaskEditorDialog,
  type TaskEditorDraft,
} from './TaskEditorDialog'
import { TaskRow, type TaskRowActions } from './TaskRow'
import { useSettling } from './use-settling'

interface TaskManagerProps {
  userId: string
  /**
   * The user's current day as a date key, resolved from their profile
   * timezone by the server. Grouping and "defer to tomorrow" both key off
   * it, so reading it from the browser instead would roll the Today column
   * over at a different moment than the rest of the application.
   */
  today: string
  /**
   * The profile timezone, for telling what was done today. The full layout
   * needs it; the compact one shows no done tasks.
   */
  timezone?: string
  /** The page's title. With it the manager renders the page header itself. */
  title?: string
  compact?: boolean
  limit?: number
  onlyOpen?: boolean
  initiallyOpen?: boolean
  projectId?: string
  awardCompletionXp?: boolean
  /**
   * Tasks that sit in a block of today's plan. Shown as "In today's plan",
   * which is a different fact from the due date: a task can be planned for
   * today and due next week, or due today and not planned at all.
   */
  plannedTaskIds?: readonly string[]
}

type RetryAction =
  | { kind: 'toggle'; taskId: string; completed: boolean }
  | { kind: 'move'; taskId: string; dueDate: string | null }
  | { kind: 'delete'; task: ManagedTask }

interface MutationError {
  message: string
  retry: RetryAction
}

const VIEWS: TaskView[] = ['today', 'upcoming', 'no-date', 'completed']

const PRIORITY_FILTERS: Array<{ value: TaskPriorityFilter; label: string }> = [
  { value: 'all', label: 'Any priority' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
]

/** Tasks without a date offered on a day with nothing due. */
const SUGGESTION_COUNT = 3

/** A short note over the navigation. One at a time: a new one replaces it. */
function notifyWithUndo(message: string, onUndo: () => void) {
  toast(message, { id: 'task-note', action: { label: 'Undo', onClick: onUndo } })
}

/**
 * Drops `?new=1` once the form it opened is closed, so a reload does not
 * open it again. replaceState rather than the router: the list is already
 * loaded and a navigation would remount it for nothing.
 */
function clearNewTaskParam() {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('new')) return
  url.searchParams.delete('new')
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
}

function errorMessage(error: unknown, fallback: string): string {
  if (isDueDateLockedError(error)) {
    return 'The due date is locked while a bet runs on this task.'
  }
  return error instanceof Error && error.message ? error.message : fallback
}

export function TaskManager({
  userId,
  today,
  timezone = 'UTC',
  title,
  compact = false,
  limit,
  onlyOpen = false,
  initiallyOpen = false,
  projectId,
  awardCompletionXp = true,
  plannedTaskIds = [],
}: TaskManagerProps) {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()
  const { addXp } = useUserStore()
  const coins = useUserStore((state) => state.coins)
  const setCoins = useUserStore((state) => state.setCoins)
  const [tasks, setTasks] = useState<ManagedTask[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [view, setView] = useState<TaskView>('today')
  const [searchOpen, setSearchOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [priority, setPriority] = useState<TaskPriorityFilter>('all')
  const [editorOpen, setEditorOpen] = useState(initiallyOpen)
  const [editingTask, setEditingTask] = useState<ManagedTask | null>(null)
  const [editorSaving, setEditorSaving] = useState(false)
  const [editorError, setEditorError] = useState<string | null>(null)
  const [deleteCandidate, setDeleteCandidate] = useState<ManagedTask | null>(
    null
  )
  const [mutationKeys, setMutationKeys] = useState<Set<string>>(() => new Set())
  const [mutationError, setMutationError] = useState<MutationError | null>(null)
  const lockRef = useRef(new Set<string>())
  // Bets by task id (docs/features/planning-tasks-habits.md#task-bets).
  // Only on the user's own task lists, where tasks earn rewards; not in Work.
  const betsEnabled = awardCompletionXp && !projectId
  const [bets, setBets] = useState<Map<string, TaskBet>>(() => new Map())
  const [betTask, setBetTask] = useState<ManagedTask | null>(null)
  const [betPlacing, setBetPlacing] = useState(false)
  const [betError, setBetError] = useState<string | null>(null)
  const [betNotices, setBetNotices] = useState<string[]>([])
  const reduceMotion = useReducedMotion()
  const { settling, settle, release } = useSettling(reduceMotion)
  // Finishing the day is a thing of the user's own list; Work filters by
  // project, where "everything for today" would not be true.
  const celebratesDay = !compact && betsEnabled
  const [celebrating, setCelebrating] = useState(false)
  const endCelebration = useCallback(() => setCelebrating(false), [])
  const loadedRef = useRef(false)
  const loadNumber = useRef(0)

  const loadBets = useCallback(async () => {
    try {
      setBets(await fetchTaskBets(supabase))
    } catch (error) {
      // Bets are extra; the task list stands without them.
      console.error('Task bets could not be loaded', error)
    }
  }, [supabase])

  /** Settles what is due and says how each newly settled bet went. */
  const settleBets = useCallback(async () => {
    try {
      const settled = await settleTaskBets(supabase)
      if (settled.length > 0) {
        setBetNotices((current) => [...current, ...settled.map(describeSettledBet)])
        setCoins(settled[settled.length - 1].coins)
      }
    } catch (error) {
      console.error('Task bets could not be settled', error)
    }
    await loadBets()
  }, [loadBets, setCoins, supabase])

  useEffect(() => {
    if (!betsEnabled) return
    queueMicrotask(() => {
      void settleBets()
    })
  }, [betsEnabled, settleBets])

  const load = useCallback(async () => {
    // Every change on this page asks for a reload too. Only the first load
    // shows the placeholder: later ones would tear the list away from under
    // a tick that is still playing.
    const number = ++loadNumber.current
    if (!loadedRef.current) setLoading(true)
    setLoadError(null)
    try {
      const data = await fetchTasks(supabase, userId, {
        onlyOpen,
        limit,
        ...(projectId ? { projectId } : {}),
      })
      if (number !== loadNumber.current) return
      loadedRef.current = true
      setTasks(data)
    } catch (error) {
      if (number !== loadNumber.current) return
      // A list that is already there stays; it is only a little older.
      if (loadedRef.current) console.error('Tasks could not be refreshed', error)
      else setLoadError(errorMessage(error, 'Tasks could not be loaded.'))
    } finally {
      if (number === loadNumber.current) setLoading(false)
    }
  }, [limit, onlyOpen, projectId, supabase, userId])

  useEffect(() => {
    queueMicrotask(() => {
      void load()
    })
  }, [load])

  useEffect(() => {
    const handleDataUpdated = () => {
      void load()
    }
    window.addEventListener('lifequest-data-updated', handleDataUpdated)
    return () =>
      window.removeEventListener('lifequest-data-updated', handleDataUpdated)
  }, [load])

  function beginMutation(key: string): boolean {
    if (lockRef.current.has(key)) return false
    lockRef.current.add(key)
    setMutationKeys(new Set(lockRef.current))
    return true
  }

  function endMutation(key: string) {
    lockRef.current.delete(key)
    setMutationKeys(new Set(lockRef.current))
  }

  function notifyDataUpdated() {
    window.dispatchEvent(new CustomEvent('lifequest-data-updated'))
    router.refresh()
  }

  function openCreate() {
    setEditingTask(null)
    setEditorError(null)
    setEditorOpen(true)
  }

  function openEdit(task: ManagedTask) {
    setEditingTask(task)
    setEditorError(null)
    setEditorOpen(true)
  }

  async function handleEditorSubmit(draft: TaskEditorDraft) {
    const key = editingTask ? `edit:${editingTask.id}` : 'create'
    if (!beginMutation(key)) return
    setEditorSaving(true)
    setEditorError(null)

    try {
      if (editingTask) {
        const updated = await updateTask(supabase, editingTask.id, {
          title: draft.title,
          description: draft.description,
          due_date: draft.due_date,
          priority: draft.priority,
        })
        setTasks((current) =>
          current.map((task) => (task.id === updated.id ? updated : task))
        )
      } else {
        const created = await createTask(supabase, userId, {
          ...draft,
          ...(projectId ? { project_id: projectId } : {}),
        })
        setTasks((current) => [created, ...current])
      }

      setEditorOpen(false)
      setEditingTask(null)
      notifyDataUpdated()
    } catch (error) {
      setEditorError(
        errorMessage(
          error,
          editingTask
            ? 'Changes could not be saved. Try again.'
            : 'The task could not be created. Try again.'
        )
      )
    } finally {
      setEditorSaving(false)
      endMutation(key)
    }
  }

  /** Pays the task's XP, once per task. True when it paid. */
  async function awardXp(task: ManagedTask): Promise<boolean> {
    try {
      const result = await awardTaskCompletionXp(
        supabase,
        userId,
        task
      )
      if (result.awarded) addXp(5, result.previousTotal)
      return result.awarded
    } catch (error) {
      console.error('Failed to award task XP', error)
      return false
    }
  }

  async function performToggle(
    task: ManagedTask,
    completed: boolean,
    isRetry = false
  ) {
    const key = `toggle:${task.id}`
    if (!beginMutation(key)) return
    // Built rather than taken over: a row that is still settling hands over
    // its task as it looked while open.
    const previous = { ...task, is_completed: !completed }
    setMutationError(null)
    let celebrated = false
    if (completed) {
      playTickSound()
      settle(task.id)
      if (
        celebratesDay &&
        view === 'today' &&
        !filtersActive({ search, priority }) &&
        completesTaskDay(tasks, task.id, today)
      ) {
        celebrated = claimDayCelebration('tasks', userId, today)
        setCelebrating(celebrated)
      }
    } else {
      release(task.id)
      setCelebrating(false)
    }
    setTasks((current) =>
      current.map((item) =>
        item.id === task.id
          ? { ...item, is_completed: completed, updated_at: new Date().toISOString() }
          : item
      )
    )

    try {
      const updated = await toggleTask(supabase, task.id, completed)
      setTasks((current) =>
        current.map((item) => (item.id === updated.id ? updated : item))
      )
      if (completed) {
        const paid = awardCompletionXp && (await awardXp(updated))
        if (!compact) {
          notifyWithUndo(paid ? '+5 XP' : 'Task done', () => void performToggle(updated, false))
        }
        // Completing settles an open bet in the database; report it now.
        if (bets.get(task.id)?.status === 'open') await settleBets()
      }
      notifyDataUpdated()
    } catch (error) {
      setTasks((current) =>
        current.map((item) => (item.id === previous.id ? previous : item))
      )
      release(task.id)
      if (celebrated) {
        // Given back, so the retry that works gets its celebration.
        setCelebrating(false)
        releaseDayCelebration('tasks', userId)
      }
      setMutationError({
        message: errorMessage(
          error,
          isRetry
            ? 'The task still could not be updated.'
            : 'The task change was not saved.'
        ),
        retry: { kind: 'toggle', taskId: task.id, completed },
      })
    } finally {
      endMutation(key)
    }
  }

  async function performMove(
    task: ManagedTask,
    dueDate: string | null,
    { isRetry = false, undoable = true } = {}
  ) {
    const key = `move:${task.id}`
    if (!beginMutation(key)) return
    const previousDate = task.due_date
    const withDate = (date: string | null) => (current: ManagedTask[]) =>
      current.map((item) =>
        item.id === task.id ? { ...item, due_date: date } : item
      )
    setMutationError(null)
    setTasks(withDate(dueDate))

    try {
      const updated = await updateTask(supabase, task.id, {
        due_date: dueDate,
      })
      setTasks((current) =>
        current.map((item) => (item.id === updated.id ? updated : item))
      )
      if (undoable && !compact) {
        notifyWithUndo(
          dueDate === today ? 'Added to today' : 'Moved to tomorrow',
          () => void performMove(updated, previousDate, { undoable: false })
        )
      }
      notifyDataUpdated()
    } catch (error) {
      setTasks(withDate(previousDate))
      setMutationError({
        message: errorMessage(
          error,
          isRetry
            ? 'The task still could not be moved.'
            : 'The task stayed on its original date.'
        ),
        retry: { kind: 'move', taskId: task.id, dueDate },
      })
    } finally {
      endMutation(key)
    }
  }

  async function performDelete(task: ManagedTask, isRetry = false) {
    const key = `delete:${task.id}`
    if (!beginMutation(key)) return
    setDeleteCandidate(null)
    setMutationError(null)
    setTasks((current) => removeTaskLocally(current, task.id))

    try {
      await deleteTask(supabase, task.id)
      notifyDataUpdated()
    } catch (error) {
      setTasks((current) =>
        current.some((item) => item.id === task.id)
          ? current
          : [...current, task]
      )
      setMutationError({
        message: errorMessage(
          error,
          isRetry
            ? 'The task still could not be deleted.'
            : 'The task was restored because deletion failed.'
        ),
        retry: { kind: 'delete', task },
      })
    } finally {
      endMutation(key)
    }
  }

  async function placeBet(stake: number) {
    if (!betTask) return
    const key = `bet:${betTask.id}`
    if (!beginMutation(key)) return
    setBetPlacing(true)
    setBetError(null)
    try {
      const result = await placeTaskBet(supabase, betTask.id, stake)
      if (!result.ok) {
        setBetError(PLACE_BET_MESSAGES[result.reason])
        return
      }
      setCoins(result.coins)
      setBetTask(null)
      await loadBets()
    } finally {
      setBetPlacing(false)
      endMutation(key)
    }
  }

  async function retryMutation() {
    if (!mutationError) return
    const action = mutationError.retry
    const currentTask =
      action.kind === 'delete'
        ? action.task
        : tasks.find((task) => task.id === action.taskId)
    if (!currentTask) {
      setMutationError(null)
      return
    }

    if (action.kind === 'toggle') {
      await performToggle(currentTask, action.completed, true)
    } else if (action.kind === 'move') {
      await performMove(currentTask, action.dueDate, { isRetry: true })
    } else {
      await performDelete(currentTask, true)
    }
  }

  // A task that is still settling counts as open until its row has closed.
  const shownTasks = useMemo(
    () =>
      settling.size === 0
        ? tasks
        : tasks.map((task) =>
            settling.has(task.id) ? { ...task, is_completed: false } : task
          ),
    [settling, tasks]
  )
  const counts = useMemo(
    () => countTaskViews(shownTasks, today),
    [shownTasks, today]
  )
  const filters = { search, priority }
  const searching = filtersActive(filters)
  const doneToday = compact ? [] : tasksDoneToday(shownTasks, today, timezone)
  const dayFinished = celebratesDay && counts.today === 0 && doneToday.length > 0
  const playing = dayFinished && celebrating

  function resetFilters() {
    setSearch('')
    setPriority('all')
  }

  function changeView(next: TaskView) {
    setView(next)
    // A celebration nobody was there for does not start later.
    setCelebrating(false)
  }

  const rowActions: TaskRowActions = {
    onToggle: (task, completed) => void performToggle(task, completed),
    onEdit: openEdit,
    onMove: (task, dueDate) => void performMove(task, dueDate),
    onBet: (task) => {
      setBetError(null)
      setBetTask(task)
    },
    onDelete: setDeleteCandidate,
  }

  function renderList(
    items: ManagedTask[],
    options: {
      heading?: string | null
      showDue?: boolean
      offerToday?: boolean
      allDone?: boolean
      waving?: boolean
    } = {}
  ) {
    const { heading, showDue = false, offerToday = false, allDone = false, waving = false } = options
    return (
      <section key={heading ?? 'list'} aria-label={heading ?? undefined}>
        {heading && (
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted-foreground">{heading}</h2>
        )}
        <ul className="divide-y divide-border/70 rounded-2xl border bg-card">
          {items.map((task, index) => {
            const doneOn = completedOn(task, timezone)
            return (
              <TaskRow
                key={task.id}
                task={task}
                todayKey={today}
                doneOn={doneOn === today ? null : doneOn}
                showDue={showDue}
                offerToday={offerToday}
                showDescription={!compact}
                planned={plannedTaskIds.includes(task.id)}
                busy={[...mutationKeys].some((key) => key.endsWith(`:${task.id}`))}
                bet={bets.get(task.id)}
                betsEnabled={betsEnabled}
                settling={settling.get(task.id)}
                allDone={allDone}
                waveIndex={waving ? index : undefined}
                {...rowActions}
              />
            )
          })}
        </ul>
      </section>
    )
  }

  function renderView() {
    if (searching) {
      const found = searchTasks(shownTasks, filters)
      return found.length > 0 ? (
        renderList(found, { heading: `${found.length} found in all tasks`, showDue: true })
      ) : (
        <CalmNote title="No matching tasks" text="Nothing matches your search and priority.">
          <Button type="button" variant="outline" onClick={resetFilters}>
            <X className="size-4" />
            Clear search and filter
          </Button>
        </CalmNote>
      )
    }

    const groups = groupTasks(shownTasks, view, today, timezone).map((group) =>
      renderList(group.tasks, {
        heading: group.label,
        showDue: view === 'upcoming' && group.key !== 'tomorrow',
        offerToday: view === 'no-date',
      })
    )
    if (view !== 'today') {
      return groups.length > 0 ? groups : <CalmNote {...EMPTY_VIEWS[view]} />
    }

    const undated = sortTasks(
      shownTasks.filter((task) => !task.is_completed && !task.due_date)
    )
    return (
      <>
        {groups}
        {groups.length === 0 &&
          (dayFinished ? (
            <SummitCard
              title="That was everything for today."
              detail={`${doneToday.length === 1 ? 'One task' : `${doneToday.length} tasks`} finished. Enjoy the rest of it.`}
              playing={playing}
              onPlayed={endCelebration}
            />
          ) : (
            <>
              <CalmNote
                title="Nothing due today."
                text={
                  undated.length > 0
                    ? 'Pick one of these, or leave the day free.'
                    : 'Enjoy the free day, or add something.'
                }
              />
              {undated.length > 0 &&
                renderList(undated.slice(0, SUGGESTION_COUNT), {
                  heading: 'Waiting without a date',
                  offerToday: true,
                })}
              {undated.length > SUGGESTION_COUNT && (
                <Button type="button" variant="ghost" onClick={() => changeView('no-date')}>
                  All {undated.length} without a date
                </Button>
              )}
            </>
          ))}
        {doneToday.length > 0 &&
          renderList(doneToday, {
            heading: 'Done today',
            allDone: dayFinished,
            waving: playing,
          })}
      </>
    )
  }

  const notices = (
    <>
      <BetNotices notices={betNotices} onDismiss={() => setBetNotices([])} />
      <MutationErrorBanner
        error={mutationError}
        onDismiss={() => setMutationError(null)}
        onRetry={() => void retryMutation()}
      />
    </>
  )

  const actions = (
    <>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label={searchOpen ? 'Close search' : 'Search tasks'}
        aria-expanded={searchOpen}
        onClick={() => {
          if (searchOpen) resetFilters()
          setSearchOpen(!searchOpen)
        }}
        className="size-11 text-muted-foreground aria-expanded:bg-muted aria-expanded:text-foreground sm:size-11"
      >
        {searchOpen ? <X className="size-5" /> : <Search className="size-5" />}
      </Button>
      <Button onClick={openCreate} className="h-11 rounded-xl px-4 font-semibold sm:h-11">
        <Plus className="size-4" />
        Add task
      </Button>
    </>
  )

  const compactTasks = compact
    ? sortTasks(
        onlyOpen ? shownTasks.filter((task) => !task.is_completed) : shownTasks
      ).slice(0, limit)
    : []

  return (
    <>
      {compact ? (
        <Card
          size="sm"
          className="bg-background/60 shadow-none ring-border/80"
        >
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
            <CardTitle className="flex items-center gap-2 text-lg">
              <ListTodo className="size-5" />
              Tasks
              {compactTasks.length > 0 && (
                <Badge variant="secondary">{compactTasks.length} open</Badge>
              )}
            </CardTitle>
            <Button size="sm" onClick={openCreate}>
              <Plus className="size-4" />
              Add
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {notices}
            <LoadState loading={loading} error={loadError} onRetry={() => void load()}>
              {compactTasks.length > 0 ? (
                renderList(compactTasks, { showDue: true })
              ) : (
                <div className="rounded-2xl border border-dashed px-5 py-9 text-center">
                  <Inbox className="mx-auto size-8 text-muted-foreground/60" />
                  <p className="mt-3 text-sm font-medium">No open tasks</p>
                </div>
              )}
            </LoadState>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {title ? (
            <PageHeader
              title={title}
              description={
                loading || loadError || (counts.today === 0 && !dayFinished)
                  ? formatDateOnly(today, { weekday: 'long', month: 'long', day: 'numeric' })
                  : dayFinished
                    ? 'Done for today'
                    : `${counts.today} left for today`
              }
              actions={actions}
              inlineActions
            />
          ) : (
            <div className="flex items-center justify-end gap-2">{actions}</div>
          )}
          {/* Kept mounted: a live region only announces text that changes inside it. */}
          <span role="status" className="sr-only">
            {playing ? 'All tasks for today are done' : ''}
          </span>

          {searchOpen && (
            <div className="space-y-2.5">
              <SearchInput
                autoFocus
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Escape') return
                  resetFilters()
                  setSearchOpen(false)
                }}
                aria-label="Search all tasks"
                placeholder="Search all tasks"
                className="h-11 rounded-xl bg-card sm:h-11"
              />
              <div role="group" aria-label="Priority" className="flex flex-wrap gap-1.5">
                {PRIORITY_FILTERS.map((option) => (
                  <Button
                    key={option.value}
                    type="button"
                    variant={priority === option.value ? 'default' : 'outline'}
                    aria-pressed={priority === option.value}
                    onClick={() => setPriority(option.value)}
                    className="h-10 rounded-full px-3.5 sm:h-9"
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {notices}

          {searching ? (
            <LoadState loading={loading} error={loadError} onRetry={() => void load()}>
              {renderView()}
            </LoadState>
          ) : (
            <ViewTabs
              label="Task views"
              tabs={VIEWS.map((value) => ({
                value,
                label: TASK_VIEW_LABELS[value],
                count: value === 'completed' ? undefined : counts[value],
              }))}
              value={view}
              onValueChange={changeView}
            >
              <div className="space-y-5 pt-5">
                <LoadState loading={loading} error={loadError} onRetry={() => void load()}>
                  {renderView()}
                </LoadState>
              </div>
            </ViewTabs>
          )}
        </div>
      )}

      <TaskEditorDialog
        key={`${editingTask?.id ?? 'new'}:${editorOpen ? 'open' : 'closed'}`}
        open={editorOpen}
        task={editingTask}
        today={today}
        dueDateLocked={
          editingTask ? bets.get(editingTask.id)?.status === 'open' : false
        }
        saving={editorSaving}
        error={editorError}
        onOpenChange={(open) => {
          setEditorOpen(open)
          if (!open) {
            setEditingTask(null)
            setEditorError(null)
            clearNewTaskParam()
          }
        }}
        onSubmit={handleEditorSubmit}
      />
      <TaskBetDialog
        task={betTask}
        balance={coins}
        todayKey={today}
        placing={betPlacing}
        error={betError}
        onCancel={() => setBetTask(null)}
        onConfirm={(stake) => void placeBet(stake)}
      />
      <TaskDeleteDialog
        task={deleteCandidate}
        deleting={
          deleteCandidate
            ? mutationKeys.has(`delete:${deleteCandidate.id}`)
            : false
        }
        onCancel={() => setDeleteCandidate(null)}
        onConfirm={() => {
          if (deleteCandidate) void performDelete(deleteCandidate)
        }}
      />
    </>
  )
}

/** How newly settled bets went, until dismissed. */
function BetNotices({
  notices,
  onDismiss,
}: {
  notices: string[]
  onDismiss: () => void
}) {
  if (notices.length === 0) return null
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm"
    >
      <Coins
        className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300"
        aria-hidden="true"
      />
      <ul className="min-w-0 flex-1 space-y-1">
        {notices.map((notice, index) => (
          <li key={index}>{notice}</li>
        ))}
      </ul>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        onClick={onDismiss}
        className="size-10 shrink-0"
        aria-label="Dismiss bet results"
      >
        <X className="size-4" />
      </Button>
    </div>
  )
}

const EMPTY_VIEWS: Record<Exclude<TaskView, 'today'>, { title: string; text: string }> = {
  upcoming: { title: 'Nothing planned ahead.', text: 'Tasks with a later date show up here.' },
  'no-date': { title: 'Everything has a date.', text: 'Tasks without one wait here.' },
  completed: { title: 'Nothing done yet.', text: 'Tasks you tick off collect here.' },
}

/** An empty view, said in plain words on the page instead of a dashed box. */
function CalmNote({
  title,
  text,
  children,
}: {
  title: string
  text: string
  children?: React.ReactNode
}) {
  return (
    <div className="px-1 pt-2">
      <p className="text-lg font-semibold">{title}</p>
      <p className="mt-0.5 text-[0.9375rem] text-muted-foreground">{text}</p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  )
}

function LoadState({
  loading,
  error,
  onRetry,
  children,
}: {
  loading: boolean
  error: string | null
  onRetry: () => void
  children: React.ReactNode
}) {
  if (loading) {
    return (
      <div
        className="h-48 animate-pulse rounded-2xl border bg-muted/50"
        role="status"
        aria-label="Loading tasks"
      />
    )
  }
  if (!error) return children
  return (
    <div
      role="alert"
      className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4"
    >
      <div className="flex gap-3">
        <TriangleAlert className="mt-0.5 size-5 shrink-0 text-destructive" />
        <div>
          <p className="text-sm font-medium">Could not load tasks</p>
          <p className="mt-1 text-sm text-muted-foreground">{error}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onRetry}
            className="mt-3"
          >
            Retry
          </Button>
        </div>
      </div>
    </div>
  )
}

function MutationErrorBanner({
  error,
  onDismiss,
  onRetry,
}: {
  error: MutationError | null
  onDismiss: () => void
  onRetry: () => void
}) {
  if (!error) return null

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3"
    >
      <TriangleAlert className="size-5 shrink-0 text-destructive" />
      <p className="min-w-0 flex-1 text-sm">{error.message}</p>
      <Button type="button" size="sm" variant="outline" onClick={onRetry}>
        Retry
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={onDismiss}>
        Dismiss
      </Button>
    </div>
  )
}
