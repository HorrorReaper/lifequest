import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ThemeProvider } from '@/components/providers/theme-provider'

// This test environment has no working localStorage of its own.
function stubStorage() {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
  }
  vi.stubGlobal('localStorage', storage)
  return storage
}

let onDeviceChange: (() => void) | undefined
let device = { matches: true }

beforeEach(() => {
  stubStorage()
  device = { matches: true }
  onDeviceChange = undefined
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation(() => ({
      get matches() {
        return device.matches
      },
      addEventListener: (_: string, listener: () => void) => {
        onDeviceChange = listener
      },
      removeEventListener: vi.fn(),
    }))
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document.documentElement.className = ''
})

function start() {
  render(
    <ThemeProvider attribute="class" enableSystem>
      <p>app</p>
    </ThemeProvider>
  )
}

function classes() {
  return [...document.documentElement.classList]
}

describe('ThemeProvider without a choice', () => {
  it('uses Trail even on a dark device', () => {
    start()

    expect(classes()).toEqual(['trail-mode'])
  })

  it('stays in Trail when the device appearance changes', () => {
    start()

    device.matches = false
    onDeviceChange?.()

    expect(classes()).toEqual(['trail-mode'])
  })

  it('still follows the device once "system" is chosen', () => {
    localStorage.setItem('theme', 'system')
    start()
    expect(classes()).toEqual(['dark'])

    device.matches = false
    onDeviceChange?.()

    expect(classes()).toEqual([])
  })
})
