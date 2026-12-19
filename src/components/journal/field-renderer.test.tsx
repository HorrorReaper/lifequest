import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FieldRenderer } from '@/components/journal/field-renderer'
import type { FieldValue, TemplateField } from '@/lib/types'

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))

afterEach(cleanup)

const field = {
  id: 'field-win',
  template_id: 'tpl-1',
  field_type: 'textarea',
  label: 'What was your biggest win today?',
  description: 'One sentence is enough.',
  placeholder: null,
  is_required: true,
  sort_order: 0,
  config: {},
  created_at: '2026-10-01T08:00:00Z',
} as TemplateField

const empty: FieldValue = {
  field_id: 'field-win',
  value_text: null,
  value_number: null,
  value_boolean: null,
  value_json: null,
}

describe('FieldRenderer label placement', () => {
  it('shows label, star and description inline by default', () => {
    render(<FieldRenderer field={field} value={empty} onChange={() => {}} />)
    expect(screen.getByText('What was your biggest win today?')).toBeTruthy()
    expect(screen.getByText('*')).toBeTruthy()
    expect(screen.getByText('One sentence is enough.')).toBeTruthy()
  })

  it('leaves label, star and description out when placed externally', () => {
    render(<FieldRenderer field={field} value={empty} onChange={() => {}} labelPlacement="external" />)
    expect(screen.queryByText('What was your biggest win today?')).toBeNull()
    expect(screen.queryByText('*')).toBeNull()
    expect(screen.queryByText('One sentence is enough.')).toBeNull()
  })

  it('keeps the input named by the label when placed externally', () => {
    render(<FieldRenderer field={field} value={empty} onChange={() => {}} labelPlacement="external" />)
    expect(screen.getByRole('textbox', { name: 'What was your biggest win today?' })).toBeTruthy()
  })
})
