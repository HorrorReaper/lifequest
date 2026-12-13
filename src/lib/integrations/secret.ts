import 'server-only'

import { decryptSecret } from './crypto'
import { integrationJson } from './http'

/**
 * The connection's decrypted secret. When it cannot be decrypted (the key
 * changed, or the value was altered), the connection is marked broken with
 * `message`, so its card offers Reconnect, and the response is a 409 with
 * the message. `label` prefixes the log line, which never includes the secret.
 */
export async function readStoredSecret(
  connection: { userId: string; secretCiphertext: string },
  markBroken: (userId: string, message: string) => Promise<void>,
  message: string,
  label: string
): Promise<{ secret: string; response?: never } | { secret?: never; response: Response }> {
  try {
    return { secret: decryptSecret(connection.secretCiphertext) }
  } catch {
    try {
      await markBroken(connection.userId, message)
    } catch (error) {
      console.error(`${label}: could not mark the connection broken`, error instanceof Error ? error.message : 'unknown error')
    }
    return { response: integrationJson({ error: message }, 409) }
  }
}
