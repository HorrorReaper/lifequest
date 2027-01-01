"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, formatDateOnly } from "@/lib/dates";
import { buildDateWindow } from "@/lib/habit-manager";
import { cn } from "@/lib/utils";

/** Days offered as buttons; older ones are reached through the date field. */
const STRIP_DAYS = 14;

interface HabitHistoryPickerProps {
  today: string;
  selectedDate: string;
  onChange: (date: string) => void;
}

/** Chooses the day whose check-ins the History view shows. */
export function HabitHistoryPicker({ today, selectedDate, onChange }: HabitHistoryPickerProps) {
  const dates = buildDateWindow(today, STRIP_DAYS).reverse();

  return (
    <div className="space-y-2">
      <div className="flex gap-1 overflow-x-auto pb-1">
        {dates.map((date) => (
          <button
            key={date}
            type="button"
            aria-pressed={selectedDate === date}
            aria-label={formatDateOnly(date, { weekday: "long", month: "long", day: "numeric" })}
            onClick={() => onChange(date)}
            className={cn(
              "min-h-15 min-w-12 flex-1 cursor-pointer rounded-xl text-center text-[0.8125rem] outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
              selectedDate === date
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted"
            )}
          >
            {formatDateOnly(date, { weekday: "short" })}
            <span
              className={cn(
                "block text-lg leading-tight font-semibold",
                selectedDate !== date && "text-foreground"
              )}
            >
              {formatDateOnly(date, { day: "numeric" })}
            </span>
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Previous day"
          onClick={() => onChange(addDays(selectedDate, -1))}
          className="size-11 sm:size-11"
        >
          <ChevronLeft className="size-5" />
        </Button>
        <label className="min-w-0">
          <span className="sr-only">History date</span>
          <Input
            type="date"
            value={selectedDate}
            max={today}
            onChange={(event) => {
              if (event.target.value && event.target.value <= today) {
                onChange(event.target.value);
              }
            }}
            className="h-11 w-44 rounded-xl bg-card text-center sm:h-11 dark:[color-scheme:dark]"
          />
        </label>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Next day"
          disabled={selectedDate >= today}
          onClick={() => onChange(addDays(selectedDate, 1))}
          className="size-11 sm:size-11"
        >
          <ChevronRight className="size-5" />
        </Button>
      </div>
    </div>
  );
}
