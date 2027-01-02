import { describe, expect, it, vi } from 'vitest'

import { metadata as layout } from './layout'
import { metadata as home } from './page'
import { metadata as privacy } from './privacy/page'
import { metadata as terms } from './terms/page'

vi.mock('next/font/google', () => ({
  Fraunces: () => ({ className: 'fraunces', variable: 'display' }),
  Inter: () => ({ className: 'inter', variable: 'sans' }),
}))

describe('Canonical addresses', () => {
  it('names one address for each public page outside blog and prompts', () => {
    expect(home.alternates?.canonical).toBe('https://uselifequest.com/')
    expect(privacy.alternates?.canonical).toBe('https://uselifequest.com/privacy')
    expect(terms.alternates?.canonical).toBe('https://uselifequest.com/terms')
  })

  it('sets none in the root layout, where every other page would inherit it', () => {
    expect(layout.alternates).toBeUndefined()
  })
})
