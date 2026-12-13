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
const IV_BYTES = 12
const TAG_BYTES = 16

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
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key(), iv, { authTagLength: TAG_BYTES })
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [VERSION, iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join(':')
}

/**
 * Throws when the value was tampered with, truncated, or encrypted with
 * another key. The IV must be 12 bytes and the tag 16: GCM would otherwise
 * accept a shortened tag, which is easier to forge.
 */
export function decryptSecret(stored: string): string {
  const unreadable = () => new Error('Unreadable stored secret.')
  const [version, ivPart, tagPart, data] = stored.split(':')
  if (version !== VERSION || !ivPart || !tagPart || !data) throw unreadable()
  const iv = Buffer.from(ivPart, 'base64')
  const tag = Buffer.from(tagPart, 'base64')
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw unreadable()
  const decipher = createDecipheriv('aes-256-gcm', key(), iv, { authTagLength: TAG_BYTES })
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8')
}
