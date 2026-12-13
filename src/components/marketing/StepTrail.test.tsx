import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { StepTrail } from './StepTrail'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const steps = ['write', 'complete', 'level-up'].map((id) => ({
  id,
  copy: <p>{id}</p>,
  preview: <button>Try {id}</button>,
}))

// jsdom does not lay out the cards. Supply the two layouts in track coordinates.
function layout(stacked: boolean) {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(320)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const row = this.closest('[id]')
    const index = steps.findIndex((step) => step.id === row?.id)
    const preview = this.firstElementChild?.tagName === 'BUTTON'
    const left = !stacked && index !== 1 && preview ? 400 : 0
    const top = index < 0 ? 0 : index * 500 + (stacked && preview ? 120 : 0)
    return new DOMRect(left, top, 320, 300)
  })
}

it('alternates between the bottom of each card and the top of the next', () => {
  layout(false)
  const { container } = render(<StepTrail variant="trail" steps={steps} />)
  const paths = container.querySelectorAll('path[stroke-dasharray]')
  expect(paths).toHaveLength(2)
  expect(paths[0].getAttribute('d')).toMatch(/^M 560 300 C .*, 160 500$/)
  expect(paths[1].getAttribute('d')).toMatch(/^M 160 800 C .*, 560 1000$/)
})

it('keeps the narrow-screen path between the card and the next step’s text', () => {
  layout(true)
  const { container } = render(<StepTrail variant="trail" steps={steps} />)
  const paths = container.querySelectorAll('path[stroke-dasharray]')
  expect(paths).toHaveLength(2)
  expect(paths[0].getAttribute('d')).toMatch(/^M 160 425 C .*, 160 492$/)
  expect(paths[1].getAttribute('d')).toMatch(/^M 160 925 C .*, 160 992$/)
})
