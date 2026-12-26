import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resolveMode, type Theme } from '@/components/providers/theme-provider'
import { DEFAULT_THEME, THEME_COLORS, themeInitScript } from '@/lib/theme'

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

let storage: ReturnType<typeof stubStorage>

beforeEach(() => {
  storage = stubStorage()
})

function stubDevice(prefersDark: boolean) {
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: prefersDark }))
}

/** Runs the script the way the browser does, before React is there. */
function runScript() {
  new Function(themeInitScript())()
}

function classes() {
  return [...document.documentElement.classList]
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.documentElement.className = ''
  document.head.innerHTML = ''
})

describe('themeInitScript', () => {
  it('starts in Trail when nothing was chosen, also on a dark device', () => {
    stubDevice(true)

    runScript()

    expect(DEFAULT_THEME).toBe('trail')
    expect(classes()).toEqual(['trail-mode'])
  })

  it.each(['light', 'dark', 'system', 'white', 'trail'] satisfies Theme[])(
    'keeps a chosen "%s" theme, in step with resolveMode',
    (theme) => {
      stubDevice(true)
      localStorage.setItem('theme', theme)

      runScript()

      const expected = { dark: ['dark'], white: ['white-mode'], trail: ['trail-mode'], light: [] }
      expect(classes()).toEqual(expected[resolveMode(theme)])
    }
  )

  it('ignores a stored value that is no theme', () => {
    stubDevice(false)
    localStorage.setItem('theme', 'neon')

    runScript()

    expect(classes()).toEqual(['trail-mode'])
  })

  it('starts in Trail when storage is blocked', () => {
    stubDevice(false)
    vi.spyOn(storage, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    runScript()

    expect(classes()).toEqual(['trail-mode'])
  })

  it('colours the browser chrome to match', () => {
    stubDevice(false)
    localStorage.setItem('theme', 'dark')
    document.head.innerHTML = '<meta name="theme-color" content="#f4eee1">'

    runScript()

    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      THEME_COLORS.dark
    )
  })
})
