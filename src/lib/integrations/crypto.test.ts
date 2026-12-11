// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  IntegrationsNotConfiguredError,
  decryptSecret,
  encryptSecret,
  integrationsConfigured,
} from './crypto'

describe('integration secret encryption', () => {
  beforeEach(() => vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', randomBytes(32).toString('base64')))
  afterEach(() => vi.unstubAllEnvs())

  it('round-trips a secret', () => {
    const stored = encryptSecret('ntn_secret_value')
    expect(stored.startsWith('v1:')).toBe(true)
    expect(stored).not.toContain('ntn_secret_value')
    expect(decryptSecret(stored)).toBe('ntn_secret_value')
  })

  it('uses a new IV every time', () => {
    expect(encryptSecret('same')).not.toBe(encryptSecret('same'))
  })

  it('rejects a tampered value', () => {
    const [version, iv, tag, data] = encryptSecret('ntn_secret_value').split(':')
    const flipped = Buffer.from(data, 'base64')
    flipped[0] ^= 1
    expect(() => decryptSecret([version, iv, tag, flipped.toString('base64')].join(':'))).toThrow()
  })

  it('rejects a tampered tag', () => {
    const [version, iv, tag, data] = encryptSecret('ntn_secret_value').split(':')
    const flipped = Buffer.from(tag, 'base64')
    flipped[0] ^= 1
    expect(() => decryptSecret([version, iv, flipped.toString('base64'), data].join(':'))).toThrow()
  })

  it('rejects a truncated tag before trying to decrypt', () => {
    const [version, iv, tag, data] = encryptSecret('ntn_secret_value').split(':')
    const short = Buffer.from(tag, 'base64').subarray(0, 4).toString('base64')
    expect(() => decryptSecret([version, iv, short, data].join(':'))).toThrow('Unreadable stored secret.')
  })

  it('rejects an IV that is not 12 bytes', () => {
    const [version, , tag, data] = encryptSecret('ntn_secret_value').split(':')
    const iv = randomBytes(16).toString('base64')
    expect(() => decryptSecret([version, iv, tag, data].join(':'))).toThrow('Unreadable stored secret.')
  })

  it('rejects a value encrypted with another key', () => {
    const stored = encryptSecret('ntn_secret_value')
    vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', randomBytes(32).toString('base64'))
    expect(() => decryptSecret(stored)).toThrow()
  })

  it('is not configured without a 32-byte key', () => {
    vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', '')
    expect(integrationsConfigured()).toBe(false)
    expect(() => encryptSecret('x')).toThrow(IntegrationsNotConfiguredError)
    vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', randomBytes(16).toString('base64'))
    expect(integrationsConfigured()).toBe(false)
  })
})
