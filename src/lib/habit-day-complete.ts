// When ticking off a habit completes the day, for the dashboard's Habits
// section and /habits. Whether the day was celebrated already is kept in
// day-celebration.ts, for both together.

export interface HabitDayProgress {
  /** Habits done today before this check-in. */
  doneBefore: number
  /** Habits done today with this check-in applied. */
  doneAfter: number
  /** Active (not archived) habits. */
  total: number
}

/** True for the check-in that ticks off the last open habit of the day. */
export function completesHabitDay({ doneBefore, doneAfter, total }: HabitDayProgress): boolean {
  return total > 0 && doneBefore < total && doneAfter === total
}
