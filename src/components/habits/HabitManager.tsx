"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useReducedMotion } from "framer-motion";
import { Archive, ArrowUpDown, ChevronLeft, Plus, RotateCcw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  createHabit,
  DuplicateHabitError,
  fetchHabits,
  hasDuplicateHabitName,
  setHabitLogCompletion,
  updateHabit,
} from "@/lib/habits";
import { playTickSound } from "@/lib/check-sound";
import { addDays, dateInTimezone, formatDateOnly } from "@/lib/dates";
import { applyHabitCheckInReward } from "@/lib/habit-check-in";
import { completesHabitDay } from "@/lib/habit-day-complete";
import { useUserStore } from "@/lib/stores/user-store";
import {
  buildHabitSummary,
  habitLogKey,
  indexHabitLogs,
  moveHabit,
  patchHabitOptimistically,
} from "@/lib/habit-manager";
import type { Habit, HabitLog } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SummitCard } from "@/components/scene/SummitCard";
import { useDayCelebration } from "@/components/scene/use-day-celebration";
import { Button } from "@/components/ui/button";
import { CalmNote } from "@/components/ui/calm-note";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { LoadState } from "@/components/ui/load-state";
import { MoreMenu } from "@/components/ui/more-menu";
import { PageHeader } from "@/components/ui/page-header";
import { useSettling } from "@/components/ui/use-settling";
import { ViewTabs, type ViewTab } from "@/components/ui/view-tabs";
import { suggestHabits, type FocusAnswer } from "@/lib/focus-areas";
import { ArchivedHabitList } from "@/components/habits/ArchivedHabitList";
import { HabitEditorDialog, type HabitEditorValue } from "@/components/habits/HabitEditorDialog";
import { HabitHistoryPicker } from "@/components/habits/HabitHistoryPicker";
import { HabitRow } from "@/components/habits/HabitRow";
import { SortableHabitList } from "@/components/habits/SortableHabitList";
import { DAY_COMPLETE_BAR_CLASS, DayCompleteAnnouncer } from "@/components/habits/day-complete";

type HabitView = "today" | "history";

const VIEWS: ViewTab<HabitView>[] = [
  { value: "today", label: "Today" },
  { value: "history", label: "History" },
];

interface MutationFailure {
  message: string;
  retry?: () => void | Promise<void>;
}

interface HabitManagerProps {
  userId: string;
  timezone: string;
  today: string;
  /** What the user wants help with; the create form suggests habits for it. */
  focusAnswers?: FocusAnswer[];
  /** Opens the create form on mount; set by `/habits?new=1` (the + menu). */
  initiallyOpen?: boolean;
}

/** Drops `?new=1` once its form closes, so a reload does not reopen it. */
function clearNewHabitParam() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("new")) return;
  url.searchParams.delete("new");
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}

function messageFromError(error: unknown, fallback: string) {
  if (error instanceof DuplicateHabitError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function HabitManager({
  userId,
  timezone,
  today,
  focusAnswers = [],
  initiallyOpen = false,
}: HabitManagerProps) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [habits, setHabits] = useState<Habit[]>([]);
  const [logs, setLogs] = useState<HabitLog[]>([]);
  const [view, setView] = useState<HabitView>("today");
  const [ordering, setOrdering] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [historyDate, setHistoryDate] = useState(() => addDays(today, -1));
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [failure, setFailure] = useState<MutationFailure | null>(null);
  const [busyKeys, setBusyKeys] = useState<Set<string>>(new Set());
  const [editorOpen, setEditorOpen] = useState(initiallyOpen);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Habit | null>(null);
  const addXp = useUserStore((state) => state.addXp);
  const setCoins = useUserStore((state) => state.setCoins);
  const dayFinish = useDayCelebration("habits", userId, today);
  const reduceMotion = useReducedMotion();
  const { settling, settle, release } = useSettling(reduceMotion);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [habitRows, logResult] = await Promise.all([
        fetchHabits(supabase, userId, true),
        supabase
          .from("habit_logs")
          .select("*")
          .eq("user_id", userId)
          .lte("log_date", today)
          .order("log_date", { ascending: true }),
      ]);
      if (logResult.error) throw logResult.error;
      setHabits(habitRows);
      setLogs((logResult.data ?? []) as HabitLog[]);
    } catch (error) {
      setLoadError(messageFromError(error, "Could not load your habits."));
    } finally {
      setLoading(false);
    }
  }, [supabase, today, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeHabits = useMemo(
    () => habits.filter((habit) => !habit.is_archived),
    [habits]
  );
  const archivedHabits = useMemo(
    () => habits.filter((habit) => habit.is_archived),
    [habits]
  );
  const logIndex = useMemo(() => indexHabitLogs(logs), [logs]);
  const doneToday = activeHabits.filter(
    (habit) => logIndex.get(habitLogKey(habit.id, today))?.completed
  ).length;
  const allDoneToday = activeHabits.length > 0 && doneToday === activeHabits.length;
  // The header and the bar count a tick at once; in the list a habit stays
  // where it is until its tick has played.
  const doneIds = new Set(
    activeHabits
      .filter((habit) => {
        const key = habitLogKey(habit.id, today);
        return logIndex.get(key)?.completed && !settling.has(key);
      })
      .map((habit) => habit.id)
  );
  const dayFinished = activeHabits.length > 0 && doneIds.size === activeHabits.length;
  const playing = dayFinished && dayFinish.celebrating;

  function setBusy(key: string, busy: boolean) {
    setBusyKeys((current) => {
      const next = new Set(current);
      if (busy) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function notifyUpdated() {
    window.dispatchEvent(new CustomEvent("lifequest-data-updated"));
    router.refresh();
  }

  async function saveCompletion(
    habit: Habit,
    date: string,
    completed: boolean,
    previousLog?: HabitLog
  ) {
    const key = habitLogKey(habit.id, date);
    if (busyKeys.has(key) || date > today) return;

    const optimisticLog: HabitLog = previousLog
      ? { ...previousLog, completed }
      : {
          id: `optimistic-${key}`,
          user_id: userId,
          habit_id: habit.id,
          entry_id: null,
          log_date: date,
          completed,
          created_at: new Date().toISOString(),
        };
    // Only ticking off today's last open habit completes the day; a past
    // day filled in from the history view does not.
    const wasCompleted = previousLog?.completed ?? false;
    const completesDay =
      view === "today" &&
      completesHabitDay({
        doneBefore: doneToday,
        doneAfter: doneToday + (completed && !wasCompleted ? 1 : 0) - (!completed && wasCompleted ? 1 : 0),
        total: activeHabits.length,
      });

    setFailure(null);
    setBusy(key, true);
    if (completed) {
      playTickSound();
      settle(key);
      if (completesDay) dayFinish.celebrate();
    } else {
      release(key);
      dayFinish.end();
    }
    setLogs((current) => [
      ...current.filter(
        (log) => !(log.habit_id === habit.id && log.log_date === date)
      ),
      optimisticLog,
    ]);

    try {
      const savedLog = await setHabitLogCompletion(supabase, {
        existingLog: previousLog,
        userId,
        habitId: habit.id,
        date,
        completed,
      });
      setLogs((current) => [
        ...current.filter(
          (log) => !(log.habit_id === habit.id && log.log_date === date)
        ),
        savedLog,
      ]);
      try {
        // buildHabitSummary runs over the logs including the one just saved,
        // so currentStreak already counts this check-in -- which is the streak
        // applyHabitCheckInReward expects.
        const summary = buildHabitSummary({
          habit,
          logs: [...logs.filter((log) => log.habit_id === habit.id), savedLog],
          today,
          timezone,
        });
        const outcome = await applyHabitCheckInReward(supabase, {
          habitId: habit.id,
          date,
          completed,
          wasCompleted: previousLog?.completed ?? false,
          streak: summary.currentStreak,
          skillCategory: habit.skill_category ?? null,
        });
        if (outcome) {
          addXp(outcome.xpDelta, outcome.totalXp - outcome.xpDelta);
          setCoins(outcome.coins);
        }
      } catch (rewardError) {
        console.error("Failed to apply habit check-in reward", rewardError);
      }
      notifyUpdated();
    } catch (error) {
      release(key);
      if (completesDay) dayFinish.cancel();
      setLogs((current) => {
        const withoutOptimistic = current.filter(
          (log) => !(log.habit_id === habit.id && log.log_date === date)
        );
        return previousLog ? [...withoutOptimistic, previousLog] : withoutOptimistic;
      });
      setFailure({
        message: messageFromError(error, `Could not update ${habit.name}.`),
        retry: () => saveCompletion(habit, date, completed, previousLog),
      });
    } finally {
      setBusy(key, false);
    }
  }

  async function handleEditorSubmit(value: HabitEditorValue) {
    const mutationKey = editingHabit ? `edit-${editingHabit.id}` : "create";
    if (busyKeys.has(mutationKey)) return;
    if (hasDuplicateHabitName(habits, value.name, editingHabit?.id)) {
      setFailure({ message: "An active habit with this name already exists." });
      return;
    }

    setBusy(mutationKey, true);
    setFailure(null);
    try {
      if (editingHabit) {
        const next = {
          ...editingHabit,
          name: value.name.trim().replace(/\s+/g, " "),
          emoji: value.emoji,
          color: value.color,
          skill_category: value.skillCategory,
        };
        const transaction = patchHabitOptimistically(habits, next.id, next);
        setHabits(transaction.next);
        try {
          await updateHabit(supabase, editingHabit.id, {
            name: next.name,
            emoji: next.emoji,
            color: next.color,
            skill_category: next.skill_category,
          });
        } catch (error) {
          setHabits(transaction.rollback);
          throw error;
        }
      } else {
        const created = await createHabit(supabase, userId, {
          ...value,
          skillCategory: value.skillCategory,
          sortOrder: activeHabits.length,
        });
        setHabits((current) => [...current, created]);
      }
      setEditorOpen(false);
      setEditingHabit(null);
      notifyUpdated();
    } catch (error) {
      setFailure({
        message: messageFromError(error, "Could not save this habit."),
        retry: () => handleEditorSubmit(value),
      });
    } finally {
      setBusy(mutationKey, false);
    }
  }

  async function persistOrder(nextActive: Habit[], previousHabits: Habit[]) {
    if (busyKeys.has("reorder")) return;
    setBusy("reorder", true);
    setFailure(null);
    setHabits([...nextActive, ...previousHabits.filter((habit) => habit.is_archived)]);
    try {
      await Promise.all(
        nextActive.map((habit, index) =>
          updateHabit(supabase, habit.id, { sort_order: index })
        )
      );
      notifyUpdated();
    } catch (error) {
      setHabits(previousHabits);
      setFailure({
        message: messageFromError(error, "Could not save the new habit order."),
        retry: () => persistOrder(nextActive, previousHabits),
      });
    } finally {
      setBusy("reorder", false);
    }
  }

  function handleMove(habitId: string, overHabitId: string) {
    const next = moveHabit(activeHabits, habitId, overHabitId);
    if (next !== activeHabits) void persistOrder(next, habits);
  }

  async function setArchived(habit: Habit, isArchived: boolean) {
    const key = `${isArchived ? "archive" : "restore"}-${habit.id}`;
    if (busyKeys.has(key)) return;
    const nextHabit = { ...habit, is_archived: isArchived };
    const transaction = patchHabitOptimistically(habits, habit.id, nextHabit);
    setBusy(key, true);
    setFailure(null);
    setHabits(transaction.next);
    try {
      await updateHabit(supabase, habit.id, { is_archived: isArchived });
      setArchiveTarget(null);
      notifyUpdated();
    } catch (error) {
      setHabits(transaction.rollback);
      setFailure({
        message: messageFromError(
          error,
          isArchived ? "Could not archive this habit." : "Could not restore this habit."
        ),
        retry: () => setArchived(habit, isArchived),
      });
    } finally {
      setBusy(key, false);
    }
  }

  function startCreate() {
    setFailure(null);
    setEditingHabit(null);
    setEditorOpen(true);
  }

  function startEdit(habit: Habit) {
    setFailure(null);
    setEditingHabit(habit);
    setEditorOpen(true);
  }

  function changeView(next: HabitView) {
    setView(next);
    setOrdering(false);
    // A celebration nobody was there for does not start later.
    dayFinish.end();
  }

  function startOrdering() {
    changeView("today");
    setOrdering(true);
  }

  function openArchived() {
    dayFinish.end();
    setShowArchived(true);
  }

  function renderList(
    items: Habit[],
    {
      heading,
      date = today,
      allDone = false,
    }: { heading?: string; date?: string; allDone?: boolean } = {}
  ) {
    const inToday = view === "today";
    return (
      <SortableHabitList
        heading={heading}
        habits={items}
        onMove={handleMove}
        renderRow={(habit, index) => {
          const key = habitLogKey(habit.id, date);
          const log = logIndex.get(key);
          const phase = settling.get(key);
          const createdDate = dateInTimezone(new Date(habit.created_at), timezone);
          return (
            <HabitRow
              key={habit.id}
              habit={habit}
              logs={logs}
              timezone={timezone}
              today={today}
              date={date}
              completed={log?.completed ?? false}
              // Only Today moves a done habit elsewhere, so only there its row closes.
              settling={inToday || phase === "ticked" ? phase : undefined}
              allDone={allDone}
              waveIndex={allDone && playing ? index : undefined}
              ordering={ordering}
              dragDisabled={!inToday || items.length < 2 || busyKeys.has("reorder")}
              disabled={date > today || date < createdDate}
              busy={busyKeys.has(key)}
              onToggle={(completed) => void saveCompletion(habit, date, completed, log)}
              onEdit={() => startEdit(habit)}
            />
          );
        }}
      />
    );
  }

  function renderToday() {
    if (ordering) return renderList(activeHabits, { heading: "Drag to change the order" });
    if (dayFinished) {
      const count =
        activeHabits.length === 1 ? "Your habit is" : `All ${activeHabits.length} are`;
      return (
        <>
          <SummitCard
            title="All habits done today."
            detail={`${count} checked off. See you tomorrow.`}
            playing={playing}
            onPlayed={dayFinish.end}
          />
          {renderList(activeHabits, { allDone: true })}
        </>
      );
    }
    const done = activeHabits.filter((habit) => doneIds.has(habit.id));
    return (
      <>
        {renderList(activeHabits.filter((habit) => !doneIds.has(habit.id)))}
        {done.length > 0 && renderList(done, { heading: "Done today" })}
      </>
    );
  }

  function renderHistory() {
    const done = activeHabits.filter(
      (habit) => logIndex.get(habitLogKey(habit.id, historyDate))?.completed
    ).length;
    const day = formatDateOnly(historyDate, { month: "short", day: "numeric" });
    return (
      <>
        <HabitHistoryPicker today={today} selectedDate={historyDate} onChange={setHistoryDate} />
        {renderList(activeHabits, {
          heading: `${day}: ${done} of ${activeHabits.length} done`,
          date: historyDate,
        })}
      </>
    );
  }

  const header = showArchived ? (
    <PageHeader
      eyebrow={
        <Button
          variant="link"
          onClick={() => setShowArchived(false)}
          className="-ml-1 h-11 gap-1 px-1 font-semibold sm:h-11"
        >
          <ChevronLeft className="size-4" />
          Habits
        </Button>
      }
      title="Archived"
      description="Paused habits keep their history."
    />
  ) : (
    <PageHeader
      title="Habits"
      description={
        allDoneToday
          ? "All done today"
          : doneToday > 0
            ? `${doneToday} of ${activeHabits.length} done today`
            : formatDateOnly(today, { weekday: "long", month: "long", day: "numeric" })
      }
      inlineActions
      // In the header, so it is reachable at the top on every width: at the
      // bottom of the list the fixed navigation covers it on a phone.
      actions={
        ordering ? (
          <Button
            onClick={() => setOrdering(false)}
            className="h-11 rounded-xl px-4 font-semibold sm:h-11"
          >
            Done
          </Button>
        ) : (
          <>
            <MoreMenu label="More options" disabled={loading}>
              {activeHabits.length > 1 && (
                <DropdownMenuItem onClick={startOrdering}>
                  <ArrowUpDown />
                  Change order
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={openArchived}>
                <Archive />
                Archived habits
              </DropdownMenuItem>
            </MoreMenu>
            <Button
              onClick={startCreate}
              disabled={loading}
              className="h-11 rounded-xl px-4 font-semibold sm:h-11"
            >
              <Plus className="size-4" />
              Add habit
            </Button>
          </>
        )
      }
    />
  );

  return (
    <div className="space-y-4">
      <div>
        {header}
        {!showArchived && activeHabits.length > 0 && (
          // Opens with the day's first tick; an empty bar would only say "nothing yet".
          <div
            className={cn(
              "grid transition-[grid-template-rows] duration-300 motion-reduce:transition-none",
              doneToday > 0 ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
            )}
          >
            <div className="overflow-hidden">
              <div
                role="progressbar"
                aria-label="Habits done today"
                aria-valuemin={0}
                aria-valuemax={activeHabits.length}
                aria-valuenow={doneToday}
                className="mt-3.5 h-2 overflow-hidden rounded-full bg-muted-foreground/20"
              >
                <div
                  className={cn(
                    "h-full rounded-full transition-[width,background-color] duration-300",
                    allDoneToday ? DAY_COMPLETE_BAR_CLASS : "bg-primary"
                  )}
                  style={{ width: `${Math.round((doneToday / activeHabits.length) * 100)}%` }}
                />
              </div>
            </div>
          </div>
        )}
      </div>
      <DayCompleteAnnouncer celebrating={dayFinish.celebrating} />

      {failure && !editorOpen && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm text-destructive">{failure.message}</p>
          <div className="flex gap-2">
            {failure.retry && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setFailure(null);
                  void failure.retry?.();
                }}
              >
                <RotateCcw className="size-3.5" />
                Retry
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setFailure(null)}>
              Dismiss
            </Button>
          </div>
        </div>
      )}

      <LoadState label="habits" loading={loading} error={loadError} onRetry={() => void load()}>
        {showArchived ? (
          <ArchivedHabitList
            habits={archivedHabits}
            isRestoring={(habit) => busyKeys.has(`restore-${habit.id}`)}
            onRestore={(habit) => void setArchived(habit, false)}
          />
        ) : activeHabits.length === 0 ? (
          <CalmNote
            title="No habits yet."
            text="Pick one small thing worth repeating every day. You check it off here."
          >
            <Button onClick={startCreate} className="h-11 rounded-xl px-4 font-semibold sm:h-11">
              <Plus className="size-4" />
              Add your first habit
            </Button>
          </CalmNote>
        ) : (
          <ViewTabs label="Habit views" tabs={VIEWS} value={view} onValueChange={changeView}>
            <div className="space-y-5 pt-5">
              {view === "today" ? renderToday() : renderHistory()}
            </div>
          </ViewTabs>
        )}
      </LoadState>

      <HabitEditorDialog
        open={editorOpen}
        habit={editingHabit}
        suggestions={
          focusAnswers.length > 0 && !loading
            ? suggestHabits(focusAnswers, { exclude: habits.map((habit) => habit.name) })
            : undefined
        }
        busy={busyKeys.has(editingHabit ? `edit-${editingHabit.id}` : "create")}
        error={failure?.message}
        onOpenChange={(open) => {
          setEditorOpen(open);
          if (!open) {
            setEditingHabit(null);
            clearNewHabitParam();
          }
        }}
        onSubmit={handleEditorSubmit}
        detailsHref={editingHabit ? `/habits/${editingHabit.id}` : undefined}
        // Hands over to the confirmation below rather than archiving from
        // here, so archiving stays a two-step action wherever it starts.
        onArchive={() => {
          const habit = editingHabit;
          setEditorOpen(false);
          setEditingHabit(null);
          setArchiveTarget(habit);
        }}
      />

      <Dialog
        open={archiveTarget !== null}
        onOpenChange={(open) => {
          if (!open) setArchiveTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader className="pr-8">
            <DialogTitle className="leading-snug break-words">
              Archive {archiveTarget?.name}?
            </DialogTitle>

            <DialogDescription>
              Its check-in history stays available, and you can restore it later.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setArchiveTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={
                archiveTarget
                  ? busyKeys.has(`archive-${archiveTarget.id}`)
                  : false
              }
              onClick={() => {
                if (archiveTarget) void setArchived(archiveTarget, true);
              }}
            >
              Archive habit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
