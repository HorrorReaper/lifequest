import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StepFlowShell } from '@/components/ui/step-flow-shell'

afterEach(cleanup)

function renderShell(props: Partial<React.ComponentProps<typeof StepFlowShell>> = {}) {
  const onClose = vi.fn()
  const utils = render(
    <StepFlowShell
      title="Evening Review"
      subtitle="Reflection · +25 XP · Monday, December 14"
      icon="🌙"
      status="Step 2 of 4"
      closeLabel="Close reflection"
      onClose={onClose}
      stepCount={4}
      activeStep={1}
      footer={<button type="button">Next</button>}
      {...props}
    >
      <p>Body content</p>
    </StepFlowShell>
  )
  return { ...utils, onClose }
}

function segments(container: HTMLElement) {
  return Array.from(container.querySelectorAll('[data-testid="step-flow-progress"] > span'))
}

describe('StepFlowShell', () => {
  it('renders title, subtitle, icon, status, body and footer', () => {
    renderShell()
    expect(screen.getByText('Evening Review')).toBeTruthy()
    expect(screen.getByText('Reflection · +25 XP · Monday, December 14')).toBeTruthy()
    expect(screen.getByTestId('step-flow-icon').textContent).toBe('🌙')
    expect(screen.getByText('Step 2 of 4')).toBeTruthy()
    expect(screen.getByText('Body content')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy()
  })

  it('calls onClose from the X button with the given label', () => {
    const { onClose } = renderShell()
    fireEvent.click(screen.getByRole('button', { name: 'Close reflection' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('draws one segment per step and fills up to the active step', () => {
    const { container } = renderShell()
    const bars = segments(container)
    expect(bars).toHaveLength(4)
    expect(bars.map((bar) => bar.getAttribute('data-filled'))).toEqual(['true', 'true', 'false', 'false'])
  })

  it('draws at least one segment for a flow without steps', () => {
    const { container } = renderShell({ stepCount: 0, activeStep: 0 })
    expect(segments(container)).toHaveLength(1)
  })

  it('hides the progress bar with hideProgress', () => {
    const { container } = renderShell({ hideProgress: true })
    expect(container.querySelector('[data-testid="step-flow-progress"]')).toBeNull()
  })

  it('renders no icon tile, subtitle or footer when they are omitted', () => {
    const { container } = renderShell({ icon: undefined, subtitle: undefined, footer: undefined })
    expect(screen.queryByTestId('step-flow-icon')).toBeNull()
    expect(container.querySelector('footer')).toBeNull()
  })

  it('uses a main element normally and a div when embedded', () => {
    const { container, rerender, onClose } = renderShell()
    expect(container.firstElementChild?.tagName).toBe('MAIN')
    rerender(
      <StepFlowShell title="t" closeLabel="c" onClose={onClose} stepCount={1} activeStep={0} embedded>
        <p>x</p>
      </StepFlowShell>
    )
    expect(container.firstElementChild?.tagName).toBe('DIV')
  })
})
