import Link from "next/link";
import { Loader2, RotateCcw } from "lucide-react";
import { habitTintClass } from "@/components/habits/HabitEditorDialog";
import { Button } from "@/components/ui/button";
import { CalmNote } from "@/components/ui/calm-note";
import type { Habit } from "@/lib/types";
import { cn } from "@/lib/utils";

interface ArchivedHabitListProps {
  habits: Habit[];
  isRestoring: (habit: Habit) => boolean;
  onRestore: (habit: Habit) => void;
}

/** Paused habits, each with its stats page and a way back. */
export function ArchivedHabitList({ habits, isRestoring, onRestore }: ArchivedHabitListProps) {
  if (habits.length === 0) {
    return <CalmNote title="Nothing archived." text="Habits you pause wait here with their history." />;
  }
  return (
    <ul className="divide-y divide-border/70 rounded-2xl border bg-card">
      {habits.map((habit) => {
        const busy = isRestoring(habit);
        return (
          <li key={habit.id} className="flex min-h-15 items-center gap-3 py-1.5 pr-3 pl-4">
            <span
              aria-hidden
              className={cn(
                "grid size-10 shrink-0 place-items-center rounded-xl text-xl",
                habitTintClass(habit.color)
              )}
            >
              {habit.emoji}
            </span>
            {/* line-clamp sets its own display: on the inline link `truncate` did nothing and
                a long name ran underneath the Restore button. */}
            <Link
              href={`/habits/${habit.id}`}
              className="line-clamp-2 min-w-0 flex-1 text-base leading-snug font-medium break-words hover:text-primary"
            >
              {habit.name}
            </Link>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => onRestore(habit)}
              aria-label={`Restore ${habit.name}`}
              className="h-10 shrink-0 px-3 sm:h-9"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />}
              Restore
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
