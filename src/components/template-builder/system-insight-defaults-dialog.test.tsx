import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  SystemInsightDefaultsDialog,
  type InsightDefaultField,
} from '@/components/template-builder/system-insight-defaults-dialog'

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn(), back: vi.fn() }) }))

const fetchMock = vi.fn()

const fields: InsightDefaultField[] = [
  { id: 'f-best', label: 'Best moment of the week', defaultInsightType: null },
  { id: 'f-struggle', label: 'Biggest struggle this week', defaultInsightType: 'problem' },
]

function renderDialog(list: InsightDefaultField[] = fields) {
  render(<SystemInsightDefaultsDialog templateId="tpl-sys" templateName="Weekly Review" fields={list} />)
  fireEvent.click(screen.getByRole('button', { name: 'Insight defaults' }))
}

function selectFor(label: string) {
  return screen.getByRole('combobox', { name: label }) as HTMLSelectElement
}

beforeEach(() => {
  refresh.mockReset()
  fetchMock.mockReset().mockResolvedValue(Response.json({ fields: [] }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('SystemInsightDefaultsDialog', () => {
  it('lists each text field with its current default', async () => {
    renderDialog()
    expect(await screen.findByRole('heading', { name: 'Insight defaults' })).toBeTruthy()
    expect(screen.getByText('New entries of Weekly Review start with these marks.')).toBeTruthy()
    expect(selectFor('Best moment of the week').value).toBe('')
    expect(selectFor('Biggest struggle this week').value).toBe('problem')
  })

  it('says so when the journal has no text fields, without a save button', async () => {
    renderDialog([])
    expect(await screen.findByText('This journal has no text fields.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })

  it('sends only the changed fields, then closes and refreshes', async () => {
    renderDialog()
    fireEvent.change(selectFor('Best moment of the week'), { target: { value: 'win' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })

    expect(fetchMock).toHaveBeenCalledWith('/api/admin/templates/tpl-sys/insight-defaults', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] }),
    })
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Insight defaults' })).toBeNull())
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('closes without a request when nothing changed', async () => {
    renderDialog()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })
    expect(fetchMock).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Insight defaults' })).toBeNull())
  })

  it('keeps the dialog open with the chosen values and shows the error', async () => {
    fetchMock.mockResolvedValue(Response.json({ error: 'Insight defaults could not be saved.' }, { status: 500 }))
    renderDialog()
    fireEvent.change(selectFor('Biggest struggle this week'), { target: { value: '' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })

    expect((await screen.findByRole('alert')).textContent).toBe('Insight defaults could not be saved.')
    expect(selectFor('Biggest struggle this week').value).toBe('')
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy()
    expect(refresh).not.toHaveBeenCalled()
  })
})
