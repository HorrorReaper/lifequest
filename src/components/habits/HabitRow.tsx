"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Flame, GripVertical } from "lucide-react";
import { habitTintClass } from "@/components/habits/HabitEditorDialog";
import styles from "@/components/ui/check-row.module.css";
import { CompletionToggle } from "@/components/ui/completion-toggle";
import type { SettlingPhase } from "@/components/ui/use-settling";
import { dateInTimezone, formatDateOnly } from "@/lib/dates";
import { buildHabitSummary, recentHabitDays } from "@/lib/habit-manager";
import type { Habit, HabitLog } from "@/lib/types";
import { cn } from "@/lib/utils";

/** From here on a streak is worth a number; one day is just today's tick. */
const STREAK_SHOWN_FROM = 2;

interface HabitRowProps {
  habit: Habit;
  logs: HabitLog[];
  timezone: string;
  today: string;
  /** The day the circle checks off. */
  date: string;
  completed: boolean;
  settling?: SettlingPhase;
  /** Every habit is done today. */
  allDone?: boolean;
  waveIndex?: number;
  /** Shows a grip in place of the circle, for changing the order. */
  ordering?: boolean;
  dragDisabled?: boolean;
  /** The circle cannot be used: the day is before the habit or in the future. */
  disabled?: boolean;
  busy?: boolean;
  onToggle: (completed: boolean) => void;
  /** Opens the habit's editor, which also archives and links to its stats. */
  onEdit: () => void;
}

/**
 * One habit: the check circle, and the rest of the row as one button that
 * opens the habit. The whole row is also the drag source -- a long press on
 * touch, a short drag with the mouse -- while the grip, shown when changing
 * the order, is the keyboard's way in. Only the pointer listeners go on the
 * row: with the keyboard ones there too, Enter or Space on the check circle
 * would bubble up and pick the row up instead of checking the habit off.
 */
export function HabitRow({
  habit,
  logs,
  timezone,
  today,
  date,
  completed,
  settling,
  allDone = false,
  waveIndex,
  ordering = false,
  dragDisabled = false,
  disabled = false,
  busy = false,
  onToggle,
  onEdit,
}: HabitRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: habit.id, disabled: dragDisabled });
  const isToday = date === today;
  // dnd-kit types its listeners as bare Functions; they are the sensors'
  // React event handlers (see SortableHabitList).
  const pointerListeners = dragDisabled
    ? undefined
    : {
        onMouseDown: listeners?.onMouseDown as React.MouseEventHandler | undefined,
        onTouchStart: listeners?.onTouchStart as React.TouchEventHandler | undefined,
      };

  const body = (
    <>
      <span
        aria-hidden
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-xl text-xl",
          habitTintClass(habit.color)
        )}
      >
        {habit.emoji}
      </span>
      <span className="min-w-0 flex-1">
        <span
          title={habit.name}
          className={cn(
            "line-clamp-2 text-base leading-snug break-words",
            completed && isToday && !ordering ? "text-muted-foreground" : "font-medium"
          )}
        >
          {habit.name}
        </span>
        {isToday && !ordering && (
          <HabitProgress habit={habit} logs={logs} timezone={timezone} today={today} />
        )}
      </span>
    </>
  );
  const bodyClass =
    "ml-1.5 flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg px-1.5 py-1 text-left";

  return (
    <li
      ref={setNodeRef}
      {...pointerListeners}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        styles.row,
        settling === "leaving" && styles.leaving,
        // No text selection and no touch callout: a long press picks the row
        // up rather than selecting its text or opening the browser's menu.
        !dragDisabled && "select-none [-webkit-touch-callout:none]",
        isDragging && "relative z-20 rounded-xl bg-card opacity-90 shadow-xl ring-2 ring-primary/20"
      )}
    >
      <div className={styles.content}>
        <div className="flex min-h-15 items-center py-1.5 pr-2 pl-4">
          {ordering ? (
            <button
              type="button"
              ref={setActivatorNodeRef}
              {...attributes}
              {...listeners}
              disabled={dragDisabled}
              aria-label={`Drag ${habit.name} to reorder`}
              className="-m-2 grid size-11 shrink-0 cursor-grab touch-none place-items-center rounded-xl text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40"
            >
              <GripVertical className="size-5" aria-hidden="true" />
            </button>
          ) : (
            <CompletionToggle
              checked={completed}
              onCheckedChange={onToggle}
              itemLabel={habit.name}
              label={`${completed ? "Undo check-in for" : "Check in"} ${habit.name} ${
                isToday ? "today" : `on ${formatDateOnly(date, { month: "long", day: "numeric" })}`
              }`}
              disabled={disabled}
              busy={busy}
              celebrating={settling === "ticked"}
              allDone={allDone}
              waveIndex={waveIndex}
            />
          )}
          {ordering ? (
            <div className={bodyClass}>{body}</div>
          ) : (
            <button
              type="button"
              onClick={onEdit}
              aria-label={`Edit ${habit.name}`}
              className={cn(
                bodyClass,
                "cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              )}
            >
              {body}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

/** The last days as dots and the streak. Nothing at all after a longer pause. */
function HabitProgress({
  habit,
  logs,
  timezone,
  today,
}: {
  habit: Habit;
  logs: HabitLog[];
  timezone: string;
  today: string;
}) {
  const { currentStreak, completionDates } = buildHabitSummary({ habit, logs, today, timezone });
  const days = recentHabitDays({
    createdDate: dateInTimezone(new Date(habit.created_at), timezone),
    completionDates,
    today,
  });
  if (days.length === 0) return null;
  const done = days.filter((day) => day.done).length;

  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-2.5 text-sm text-muted-foreground">
      <span
        role="img"
        aria-label={
          days.length === 1 ? "Done on its first day" : `Done on ${done} of the last ${days.length} days`
        }
        className="inline-flex h-5 items-center gap-1"
      >
        {days.map((day) => (
          <span
            key={day.date}
            className={cn(
              "size-2 rounded-full",
              day.done
                ? "bg-primary/85"
                : day.date === today
                  ? "border-[1.5px] border-muted-foreground/70"
                  : "bg-muted-foreground/25"
            )}
          />
        ))}
      </span>
      {currentStreak >= STREAK_SHOWN_FROM && (
        <span className="inline-flex items-center gap-1">
          <Flame className="size-3.5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
          {currentStreak} days
        </span>
      )}
    </span>
  );
}
