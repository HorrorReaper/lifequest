import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SliderInput } from '@/components/journal/slider-input'

afterEach(cleanup)

const thumb = () => screen.getByRole('slider', { name: 'Energy level' })

describe('SliderInput', () => {
  it('shows no number until one is picked, and says so to screen readers', () => {
    const onChange = vi.fn()
    render(<SliderInput label="Energy level" min={1} max={10} value={null} onChange={onChange} />)

    expect(screen.getByText('–')).toBeTruthy()
    expect(thumb().getAttribute('aria-valuetext')).toBe('Not answered yet')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('lets the lowest value be picked', () => {
    const onChange = vi.fn()
    render(<SliderInput label="Energy level" min={1} max={10} value={null} onChange={onChange} />)

    fireEvent.keyDown(thumb(), { key: 'Home' })
    expect(onChange).toHaveBeenLastCalledWith(1)
  })

  it('shows the picked number, the lowest one included', () => {
    render(<SliderInput label="Energy level" min={1} max={10} value={1} onChange={vi.fn()} />)

    expect(screen.getByText('1')).toBeTruthy()
    expect(thumb().getAttribute('aria-valuenow')).toBe('1')
    expect(thumb().getAttribute('aria-valuetext')).not.toBe('Not answered yet')
  })

  it('waits on a real step, which a surrounding form accepts', () => {
    render(<SliderInput label="Energy level" min={1} max={10} value={null} onChange={vi.fn()} />)
    expect((thumb() as HTMLInputElement).checkValidity()).toBe(true)
  })

  it('draws the thumb without having to measure it first', () => {
    const { container } = render(
      <SliderInput label="Energy level" min={1} max={5} value={null} onChange={vi.fn()} />
    )
    const element = container.querySelector<HTMLElement>('[data-slot="slider-thumb"]')!
    expect(element.style.visibility).toBe('')
    expect(element.style.insetInlineStart).toBe('50%')
  })
})
