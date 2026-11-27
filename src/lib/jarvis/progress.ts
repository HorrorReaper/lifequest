export interface DailyProgress {
  done: number
  total: number
  /** 0–1; 0 when nothing is due today. */
  ratio: number
}

/** Completed today divided by completed today plus what is still due. */
export function dailyProgress(completedToday: number, openDue: number): DailyProgress {
  const total = completedToday + openDue
  return { done: completedToday, total, ratio: total === 0 ? 0 : completedToday / total }
}
