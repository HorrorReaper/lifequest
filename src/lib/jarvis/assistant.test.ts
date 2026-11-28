import { describe, expect, it } from 'vitest'
import { ASSISTANT_QUESTIONS, assistantActionNotice, assistantErrorMessage, buildAssistantPlan } from './assistant'

describe('ASSISTANT_QUESTIONS', () => {
  it('offers the two preset questions', () => {
    expect(ASSISTANT_QUESTIONS.map((q) => q.label)).toEqual(['Was steht heute an?', 'Was sollte ich als Nächstes tun?'])
  })
})

describe('buildAssistantPlan', () => {
  it('maps day-plan blocks to a compact, ordered list', () => {
    expect(
      buildAssistantPlan([
        { id: 'b', start_time: '11:00', end_time: '12:00', title: 'Lesen', category: 'learning' },
        { id: 'a', start_time: '09:00', end_time: '10:30', title: 'Bericht', category: 'work', source_type: 'task', source_id: 't1' },
      ]),
    ).toEqual([
      { start: '09:00', end: '10:30', title: 'Bericht', task_id: 't1' },
      { start: '11:00', end: '12:00', title: 'Lesen', task_id: null },
    ])
  })

  it('is empty for missing or invalid input', () => {
    expect(buildAssistantPlan(null)).toEqual([])
    expect(buildAssistantPlan([{ start_time: 'x', end_time: '09:00', title: 'Kaputt' }])).toEqual([])
  })
})

describe('assistantErrorMessage', () => {
  it('explains each failure in German', () => {
    expect(assistantErrorMessage(401)).toBe('Du bist abgemeldet. Melde dich in JARVIS neu an.')
    expect(assistantErrorMessage(403)).toBe('Schalte den Assistenten in LifeQuest unter Einstellungen ein.')
    expect(assistantErrorMessage(503)).toBe('Der Assistent ist noch nicht eingerichtet.')
    expect(assistantErrorMessage('timeout')).toBe('JARVIS hat zu lange auf eine Antwort gewartet.')
    expect(assistantErrorMessage('network')).toBe('JARVIS konnte gerade nicht antworten.')
    expect(assistantErrorMessage(500)).toBe('JARVIS konnte gerade nicht antworten.')
  })
})

describe('assistantActionNotice', () => {
  it('names completed changes only', () => {
    expect(assistantActionNotice({ type: 'create_task', status: 'completed' })).toBe('Aufgabe angelegt')
    expect(assistantActionNotice({ type: 'complete_task', status: 'completed' })).toBe('Aufgabe abgehakt')
    expect(assistantActionNotice({ type: 'create_habit', status: 'completed' })).toBe('Habit angelegt')
    expect(assistantActionNotice({ type: 'check_habit', status: 'completed' })).toBe('Habit abgehakt')
    expect(assistantActionNotice({ type: 'analyze_journals', status: 'completed' })).toBeNull()
    expect(assistantActionNotice({ type: 'create_task', status: 'none' })).toBeNull()
    expect(assistantActionNotice({ type: 'none', status: 'none' })).toBeNull()
    expect(assistantActionNotice(undefined)).toBeNull()
  })
})
