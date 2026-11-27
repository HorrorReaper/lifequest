import { describe, expect, it } from 'vitest'
import { loginNextFor, safeNextPath } from './auth-redirect'

describe('safeNextPath', () => {
  it('accepts a same-origin absolute path', () => {
    expect(safeNextPath('/reset-password')).toBe('/reset-password')
  })

  it('keeps a query string on an accepted path', () => {
    expect(safeNextPath('/dashboard?quick=task')).toBe('/dashboard?quick=task')
  })

  it('rejects a protocol-relative target', () => {
    expect(safeNextPath('//evil.com')).toBeNull()
  })

  it('rejects the backslash variant browsers normalize to //', () => {
    expect(safeNextPath('/\\evil.com')).toBeNull()
  })

  it('rejects an absolute URL', () => {
    expect(safeNextPath('https://evil.com')).toBeNull()
  })

  it('rejects a relative path that would resolve against the callback route', () => {
    expect(safeNextPath('dashboard')).toBeNull()
  })

  it('returns null for missing values', () => {
    expect(safeNextPath(null)).toBeNull()
    expect(safeNextPath(undefined)).toBeNull()
    expect(safeNextPath('')).toBeNull()
  })
})

describe('safeNextPath hardening', () => {
  it.each([
    ['tab', '/\t/evil.com'],
    ['newline', '/\n/evil.com'],
    ['carriage return', '/\r/evil.com'],
    ['space', '/ /evil.com'],
    ['later backslash', '/foo\\bar'],
  ])('rejects a %s that the URL parser would strip or normalize', (_name, value) => {
    expect(safeNextPath(value)).toBeNull()
  })

  it('still accepts a JARVIS path', () => {
    expect(safeNextPath('/jarvis/focus')).toBe('/jarvis/focus')
  })
})

describe('loginNextFor', () => {
  it('returns JARVIS paths so the kiosk lands back on its screen', () => {
    expect(loginNextFor('/jarvis')).toBe('/jarvis')
    expect(loginNextFor('/jarvis/focus')).toBe('/jarvis/focus')
  })
  it('leaves every other route on the default flow', () => {
    expect(loginNextFor('/dashboard')).toBeNull()
    expect(loginNextFor('/jarvisx')).toBeNull()
  })
})
