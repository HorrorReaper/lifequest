import 'server-only'

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

export const INTEGRATIONS_NOT_CONFIGURED = 'Integrations are not configured on this server.'

export class IntegrationsNotConfiguredError extends Error {
  constructor() {
    super(INTEGRATIONS_NOT_CONFIGURED)
    this.name = 'IntegrationsNotConfiguredError'
  }
}

const VERSION = 'v1'

function key(): Buffer {
  const raw = process.env.INTEGRATIONS_ENCRYPTION_KEY ?? ''
  const buffer = Buffer.from(raw, 'base64')
  if (buffer.length !== 32) throw new IntegrationsNotConfiguredError()
  return buffer
}

/** True when INTEGRATIONS_ENCRYPTION_KEY holds 32 bytes of base64. */
export function integrationsConfigured(): boolean {
  try {
    key()
    return true
  } catch {
    return false
  }
}

/** AES-256-GCM with a random 12-byte IV: `v1:<iv>:<tag>:<ciphertext>`, base64 parts. */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [VERSION, iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join(':')
}

/** Throws when the value was tampered with or encrypted with another key. */
export function decryptSecret(stored: string): string {
  const [version, iv, tag, data] = stored.split(':')
  if (version !== VERSION || !iv || !tag || !data) throw new Error('Unreadable stored secret.')
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'))
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8')
}
