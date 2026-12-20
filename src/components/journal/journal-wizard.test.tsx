import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'

import type { FieldValue, TemplateField } from '@/lib/types'
import {
  advanceJournalStep,
  buildJournalSteps,
  isJournalFieldComplete,
  journalAnswerHint,
  journalDraftKey,
  journalFieldProblem,
  JournalStepPanel,
  numberRangeError,
  removeStoredJournalDraft,
  restoreJournalDraft,
  serializeJournalDraft,
} from './journal-wizard'

function field(
  id: string,
  fieldType: TemplateField['field_type'],
  overrides: Partial<TemplateField> = {}
): TemplateField {
  return {
    id,
    template_id: 'template-1',
    field_type: fieldType,
    label: id,
    description: null,
    placeholder: null,
    is_required: false,
    sort_order: 0,
    config: {},
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

beforeEach(() => {
  window.sessionStorage.clear()
})

afterEach(() => {
  cleanup()
})

describe('buildJournalSteps', () => {
  it('groups display-only fields with the next answerable field', () => {
    const heading = field('heading', 'heading')
    const prompt = field('prompt', 'prompt')
    const answer = field('answer', 'textarea')
    const divider = field('divider', 'divider')
    const mood = field('mood', 'mood')

    const steps = buildJournalSteps([heading, prompt, answer, divider, mood])

    expect(steps).toHaveLength(2)
    expect(steps[0].fields.map((item) => item.id)).toEqual([
      'heading',
      'prompt',
      'answer',
    ])
    expect(steps[0].answerField?.id).toBe('answer')
    expect(steps[1].fields.map((item) => item.id)).toEqual(['divider', 'mood'])
    expect(
      steps.every(
        (step) =>
          step.fields.filter(
            (item) => !['divider', 'heading', 'prompt'].includes(item.field_type)
          ).length <= 1
      )
    ).toBe(true)
  })

  it('keeps trailing display content mounted with the final answer', () => {
    const steps = buildJournalSteps([
      field('answer', 'text'),
      field('trailing-divider', 'divider'),
    ])

    expect(steps).toHaveLength(1)
    expect(steps[0].fields.map((item) => item.id)).toEqual([
      'answer',
      'trailing-divider',
    ])
  })
})

describe('journal step validation and navigation', () => {
  it('blocks a required unanswered step and advances once it is complete', () => {
    const required = field('required-answer', 'text', { is_required: true })
    const optional = field('optional-answer', 'textarea')
    const steps = buildJournalSteps([required, optional])
    const emptyValue: FieldValue = {
      field_id: required.id,
      value_text: '',
    }

    expect(isJournalFieldComplete(required, emptyValue)).toBe(false)
    expect(
      advanceJournalStep({
        activeStep: 0,
        steps,
        values: { [required.id]: emptyValue },
      })
    ).toEqual({ nextStep: 0, blockedFieldId: required.id })

    const completedValue = { ...emptyValue, value_text: 'A useful reflection' }
    expect(isJournalFieldComplete(required, completedValue)).toBe(true)
    expect(
      advanceJournalStep({
        activeStep: 0,
        steps,
        values: { [required.id]: completedValue },
      })
    ).toEqual({ nextStep: 1, blockedFieldId: null })
  })

  it('allows an optional prompt to be skipped', () => {
    const steps = buildJournalSteps([
      field('optional', 'textarea'),
      field('next', 'mood'),
    ])

    expect(
      advanceJournalStep({
        activeStep: 0,
        steps,
        values: {},
      })
    ).toEqual({ nextStep: 1, blockedFieldId: null })
  })
})

describe('journal drafts', () => {
  it('uses user- and target-scoped keys', () => {
    const newKey = journalDraftKey({
      userId: 'user-1',
      templateId: 'template-1',
    })
    const otherUserKey = journalDraftKey({
      userId: 'user-2',
      templateId: 'template-1',
    })
    const editKey = journalDraftKey({
      userId: 'user-1',
      templateId: 'template-1',
      existingEntryId: 'entry-1',
    })

    expect(newKey).not.toBe(otherUserKey)
    expect(newKey).not.toBe(editKey)
  })

  it('restores known valid fields, ignores stale fields, and clamps the step', () => {
    const known = field('known', 'textarea')
    const rawDraft = JSON.stringify({
      version: 1,
      activeStep: 99,
      values: {
        known: { field_id: 'known', value_text: 'Recovered answer' },
        stale: { field_id: 'stale', value_text: 'Old template field' },
      },
    })

    expect(restoreJournalDraft(rawDraft, [known], 2)).toEqual({
      activeStep: 1,
      values: {
        known: { field_id: 'known', value_text: 'Recovered answer' },
      },
    })
  })

  it('restores a draft where the answer was marked as a win', () => {
    // insight_type is validated against a hardcoded Set in this module (kept
    // in sync with InsightType by hand, not by the type checker), so this
    // guards against 'win' being valid everywhere else but silently
    // rejected here, which would discard the whole draft on restore.
    const known = field('known', 'textarea')
    const rawDraft = JSON.stringify({
      version: 1,
      activeStep: 0,
      values: {
        known: {
          field_id: 'known',
          value_text: 'Shipped the feature end to end',
          insight_type: 'win',
          topic_tags: ['launch'],
          insight_marked_at: '2026-08-03T09:00:00.000Z',
        },
      },
    })

    expect(restoreJournalDraft(rawDraft, [known], 1)).toEqual({
      activeStep: 0,
      values: {
        known: {
          field_id: 'known',
          value_text: 'Shipped the feature end to end',
          insight_type: 'win',
          topic_tags: ['launch'],
          insight_marked_at: '2026-08-03T09:00:00.000Z',
        },
      },
    })
  })

  it('rejects malformed drafts instead of partially applying them', () => {
    const known = field('known', 'number')
    const malformed = JSON.stringify({
      version: 1,
      activeStep: 0,
      values: {
        known: { field_id: 'known', value_number: 'not-a-number' },
      },
    })

    expect(restoreJournalDraft('{broken json', [known], 1)).toBeNull()
    expect(restoreJournalDraft(malformed, [known], 1)).toBeNull()
  })

  it('round-trips the Metrics block inputs and accepts a draft without them', () => {
    const known = field('known', 'textarea')
    const values = { known: { field_id: 'known', value_text: 'Answer' } }

    expect(
      restoreJournalDraft(
        serializeJournalDraft({ activeStep: 0, values, metricInputs: { 'metric-1': '81,6' } }),
        [known],
        1
      )
    ).toEqual({ activeStep: 0, values, metricInputs: { 'metric-1': '81,6' } })

    const withoutInputs = restoreJournalDraft(
      serializeJournalDraft({ activeStep: 0, values }),
      [known],
      1
    )
    expect(withoutInputs).toEqual({ activeStep: 0, values })
    expect(withoutInputs?.metricInputs).toBeUndefined()
  })

  it('drops a Metrics block input that is not text instead of discarding the draft', () => {
    const known = field('known', 'textarea')
    const rawDraft = JSON.stringify({
      version: 1,
      activeStep: 0,
      values: {},
      metricInputs: { 'metric-1': 81.6, 'metric-2': '5' },
    })

    expect(restoreJournalDraft(rawDraft, [known], 1)?.metricInputs).toEqual({ 'metric-2': '5' })
  })

  it('serializes and explicitly clears a stored draft', () => {
    const storageKey = 'journal-draft-test'
    window.sessionStorage.setItem(
      storageKey,
      serializeJournalDraft({
        activeStep: 1,
        values: {
          answer: { field_id: 'answer', value_text: 'Temporary answer' },
        },
      })
    )

    removeStoredJournalDraft(window.sessionStorage, storageKey)

    expect(window.sessionStorage.getItem(storageKey)).toBeNull()
  })
})

describe('JournalStepPanel', () => {
  function StatefulAnswer() {
    const [answer, setAnswer] = useState('')

    return (
      <label>
        Answer
        <input
          value={answer}
          onChange={(event) => setAnswer(event.target.value)}
        />
      </label>
    )
  }

  it('keeps child-local state mounted while the panel becomes inactive', () => {
    const view = render(
      <JournalStepPanel active>
        <StatefulAnswer />
      </JournalStepPanel>
    )
    const input = view.getByLabelText('Answer') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'Still here' } })

    view.rerender(
      <JournalStepPanel active={false}>
        <StatefulAnswer />
      </JournalStepPanel>
    )

    const mountedInput = view.container.querySelector('input') as HTMLInputElement
    expect(mountedInput.value).toBe('Still here')
    expect(view.container.firstElementChild?.className).toContain('hidden')
  })

  it('hides an inactive step at every width, not only on a phone', () => {
    // The visibility is a Tailwind class and jsdom loads no CSS, so the
    // class list is the only place the rule can be read back. A `md:`
    // override here would put every step back on one page at desktop width.
    const view = render(
      <JournalStepPanel active={false}>
        <p>Answer</p>
      </JournalStepPanel>
    )

    expect(view.container.firstElementChild?.className).not.toMatch(/md:/)
  })
})

describe('number limits', () => {
  const weight = (number: number | null): FieldValue => ({
    field_id: 'weight',
    value_text: null,
    value_number: number,
    value_boolean: null,
    value_json: null,
  })

  it('accepts any decimal when the field sets no limits', () => {
    expect(numberRangeError(field('weight', 'number'), weight(72.5))).toBeNull()
    expect(numberRangeError(field('weight', 'number'), weight(140.25))).toBeNull()
  })

  it('names the limit a value breaks', () => {
    const limited = field('weight', 'number', { config: { min: 40, max: 200 } })
    expect(numberRangeError(limited, weight(39.9))).toBe('Enter 40 or more.')
    expect(numberRangeError(limited, weight(200.5))).toBe('Enter 200 or less.')
    expect(numberRangeError(limited, weight(72.5))).toBeNull()
  })

  it('leaves an empty optional number alone', () => {
    const limited = field('weight', 'number', { config: { min: 40 } })
    expect(journalFieldProblem(limited, weight(null))).toBeNull()
  })

  it('keeps the wizard on a step whose number is out of range', () => {
    const limited = field('weight', 'number', { config: { max: 100 } })
    const steps = buildJournalSteps([limited, field('notes', 'textarea')])

    expect(
      advanceJournalStep({ activeStep: 0, steps, values: { weight: weight(120) } })
    ).toEqual({ nextStep: 0, blockedFieldId: 'weight' })
    expect(
      advanceJournalStep({ activeStep: 0, steps, values: { weight: weight(72.5) } })
    ).toEqual({ nextStep: 1, blockedFieldId: null })
  })
})

describe('journalAnswerHint', () => {
  it('says Required. for a required field without a description', () => {
    expect(journalAnswerHint(field('a', 'textarea', { is_required: true }))).toBe('Required.')
  })

  it('shows only the description of an optional field', () => {
    expect(journalAnswerHint(field('a', 'textarea', { description: 'One line is enough.' }))).toBe(
      'One line is enough.'
    )
  })

  it('shows the description and Required. for a required field with a description', () => {
    expect(
      journalAnswerHint(field('a', 'textarea', { is_required: true, description: 'One line is enough.' }))
    ).toBe('One line is enough. Required.')
  })

  it('ends a description without a full stop before adding Required.', () => {
    expect(
      journalAnswerHint(field('a', 'textarea', { is_required: true, description: 'Pick the one that fits' }))
    ).toBe('Pick the one that fits. Required.')
  })

  it('keeps a description that already ends in a question mark', () => {
    expect(
      journalAnswerHint(field('a', 'textarea', { is_required: true, description: 'What stood out?' }))
    ).toBe('What stood out? Required.')
  })

  it('adds no full stop after a description ending in a colon, bracket or quote', () => {
    for (const [description, expected] of [
      ['Pick one:', 'Pick one: Required.'],
      ['Short (a line)', 'Short (a line) Required.'],
      ['Say "enough"', 'Say "enough" Required.'],
    ]) {
      expect(journalAnswerHint(field('a', 'textarea', { is_required: true, description }))).toBe(expected)
    }
  })

  it('has nothing to say for an optional field without a description', () => {
    expect(journalAnswerHint(field('a', 'textarea', { description: '  ' }))).toBeNull()
  })
})
