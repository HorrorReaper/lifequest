import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FieldConfigEditor } from '@/components/template-builder/field-config-editor'
import type { BuilderField } from '@/components/template-builder/sortable-field-item'

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))

function numberField(overrides: Partial<BuilderField> = {}): BuilderField {
  return {
    id: 'field-1',
    field_type: 'number',
    label: 'Weight',
    description: null,
    placeholder: null,
    is_required: false,
    sort_order: 0,
    config: {},
    xp_rules: [],
    ...overrides,
  }
}

function renderEditor(feedsMetricByFieldId: Record<string, string>) {
  return render(
    <FieldConfigEditor
      field={numberField()}
      open
      onClose={vi.fn()}
      onSave={vi.fn()}
      feedsMetricByFieldId={feedsMetricByFieldId}
    />
  )
}

afterEach(cleanup)

describe('FieldConfigEditor, metric link', () => {
  it('no longer offers to track a number field as a metric', () => {
    renderEditor({})

    expect(screen.queryByText(/Track as metric/i)).toBeNull()
    expect(screen.queryByText(/Unit \(optional\)/i)).toBeNull()
  })

  it('names the metric a field feeds', () => {
    renderEditor({ 'field-1': 'Weight' })

    expect(screen.getByText('Feeds metric: Weight')).toBeTruthy()
    expect(screen.getByText('Renaming this field unlinks it from the metric.')).toBeTruthy()
  })

  it('says nothing about metrics for a field that feeds none', () => {
    renderEditor({ 'other-field': 'Sleep' })

    expect(screen.queryByText(/Feeds metric/)).toBeNull()
    expect(screen.queryByText(/Renaming this field/)).toBeNull()
  })
})

describe('FieldConfigEditor, insight default', () => {
  function renderFor(field: BuilderField) {
    const onSave = vi.fn()
    render(
      <FieldConfigEditor field={field} open onClose={vi.fn()} onSave={onSave} feedsMetricByFieldId={{}} />
    )
    return onSave
  }

  function select() {
    return screen.getByRole('combobox', { name: 'Automatically mark as' }) as HTMLSelectElement
  }

  it.each(['text', 'textarea', 'markdown'] as const)('offers the setting for a %s field', (fieldType) => {
    renderFor(numberField({ field_type: fieldType }))
    expect(select().value).toBe('')
    expect(Array.from(select().options).map((option) => option.textContent)).toEqual([
      'Nothing',
      'Learning',
      'Problem',
      'Idea',
      'Decision',
      'Win',
    ])
    expect(
      screen.getByText('New answers start with this mark. It can still be changed while writing.')
    ).toBeTruthy()
  })

  it('does not offer it for other field types', () => {
    renderFor(numberField())
    expect(screen.queryByRole('combobox', { name: 'Automatically mark as' })).toBeNull()
  })

  it('stores the chosen type in the field config', () => {
    const onSave = renderFor(numberField({ field_type: 'textarea', config: { maxLength: 500 } }))
    fireEvent.change(select(), { target: { value: 'win' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Field' }))
    expect(onSave.mock.calls[0][0].config).toEqual({ maxLength: 500, defaultInsightType: 'win' })
  })

  it('removes the key when Nothing is chosen', () => {
    const onSave = renderFor(
      numberField({ field_type: 'textarea', config: { maxLength: 500, defaultInsightType: 'idea' } })
    )
    expect(select().value).toBe('idea')
    fireEvent.change(select(), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Field' }))
    expect(onSave.mock.calls[0][0].config).toEqual({ maxLength: 500 })
  })
})
