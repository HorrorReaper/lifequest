"use client";

import { useRef, type ReactNode } from "react";
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import type { Habit } from "@/lib/types";

interface SortableHabitListProps {
  heading?: string;
  habits: Habit[];
  onMove: (habitId: string, overHabitId: string) => void;
  /** A `HabitRow`, which picks the drag up. */
  renderRow: (habit: Habit, index: number) => ReactNode;
}

/** A list of habit rows that can be dragged into another order. */
export function SortableHabitList({ heading, habits, onMove, renderRow }: SortableHabitListProps) {
  // A tap on a row opens it, so dragging has to be told apart from tapping:
  // the mouse needs a few pixels of travel, a finger a long press (which
  // also leaves a normal swipe free to scroll the page).
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  // Set for the length of a drag and one tick after it: the mouseup that
  // drops a row is followed by a click on it, which must not open it.
  const draggingRef = useRef(false);

  function releaseDrag() {
    setTimeout(() => {
      draggingRef.current = false;
    }, 0);
  }

  function handleDragEnd(event: DragEndEvent) {
    releaseDrag();
    if (event.over) onMove(String(event.active.id), String(event.over.id));
  }

  return (
    <section aria-label={heading}>
      {heading && (
        <h2 className="mb-2 px-1 text-sm font-semibold text-muted-foreground">{heading}</h2>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={() => {
          draggingRef.current = true;
        }}
        onDragEnd={handleDragEnd}
        onDragCancel={releaseDrag}
      >
        <SortableContext
          items={habits.map((habit) => habit.id)}
          strategy={verticalListSortingStrategy}
        >
          <ul
            onClickCapture={(event) => {
              if (draggingRef.current) event.stopPropagation();
            }}
            className="divide-y divide-border/70 rounded-2xl border bg-card"
          >
            {habits.map(renderRow)}
          </ul>
        </SortableContext>
      </DndContext>
    </section>
  );
}
