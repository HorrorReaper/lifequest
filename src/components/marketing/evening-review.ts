import type { TemplateField } from '@/lib/types'

// Public snapshot of the system template. No template or account lookup on a marketing page.
export const EVENING_XP = 25
type ExampleField = Pick<TemplateField, 'id' | 'label' | 'field_type'> &
  Partial<Pick<TemplateField, 'config' | 'is_required'>>
const questions: ExampleField[] = [
  { id: 'win', label: 'What was my biggest win today?', field_type: 'textarea', is_required: true },
  { id: 'challenge', label: 'What challenge did I face?', field_type: 'textarea' },
  { id: 'learning', label: 'What did I learn today?', field_type: 'textarea' },
  { id: 'focus', label: 'Tomorrow I will focus on…', field_type: 'text', is_required: true },
  {
    id: 'rating',
    label: 'Rate your day',
    field_type: 'rating',
    is_required: true,
    config: { max: 5 },
  },
  {
    id: 'energy',
    label: 'Evening energy level',
    field_type: 'slider',
    config: { min: 1, max: 10 },
  },
]

export const eveningFields: TemplateField[] = questions.map((field, sort_order) => ({
  template_id: 'evening-review',
  description: null,
  placeholder: null,
  created_at: '',
  sort_order,
  is_required: false,
  ...field,
  config: field.config ?? {},
}))
