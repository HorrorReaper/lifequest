import { toPlanBlocks } from './plan'

export const ASSISTANT_QUESTIONS = [
  { id: 'heute', label: 'Was steht heute an?' },
  { id: 'naechstes', label: 'Was sollte ich als Nächstes tun?' },
] as const

export interface AssistantPlanItem {
  start: string
  end: string
  title: string
  task_id: string | null
}

/** Today's day-plan blocks as compact chat context, ordered by start time. */
export function buildAssistantPlan(blocks: unknown): AssistantPlanItem[] {
  return toPlanBlocks(blocks)
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .map((block) => ({ start: block.startTime, end: block.endTime, title: block.title, task_id: block.taskId }))
}

export function assistantErrorMessage(status: number | 'timeout' | 'network'): string {
  if (status === 401) return 'Du bist abgemeldet. Melde dich in JARVIS neu an.'
  if (status === 403) return 'Schalte den Assistenten in LifeQuest unter Einstellungen ein.'
  if (status === 503) return 'Der Assistent ist noch nicht eingerichtet.'
  if (status === 'timeout') return 'JARVIS hat zu lange auf eine Antwort gewartet.'
  return 'JARVIS konnte gerade nicht antworten.'
}

const NOTICES: Record<string, string> = {
  create_task: 'Aufgabe angelegt',
  complete_task: 'Aufgabe abgehakt',
  create_habit: 'Habit angelegt',
  check_habit: 'Habit abgehakt',
}

/** What the chat changed, in German; null when it changed nothing. */
export function assistantActionNotice(action: { type?: string; status?: string } | undefined): string | null {
  if (!action || action.status !== 'completed' || !action.type) return null
  return NOTICES[action.type] ?? null
}
