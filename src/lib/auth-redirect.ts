// Control characters (C0 and DEL), whitespace and backslashes.
const UNSAFE_CHARACTERS = /[\u0000-\u001f\u007f\s\\]/
const PROBE_ORIGIN = 'http://lifequest.invalid'

/**
 * Validates a `next` redirect target taken from a URL the user can craft.
 *
 * The auth callback concatenates this onto an origin, so only a same-origin
 * absolute path may pass. A protocol-relative value such as `//evil.com`, or
 * the `/\evil.com` variant that browsers normalize into one, would otherwise
 * turn the callback into an open redirect.
 *
 * URL parsers strip tab, CR and LF and treat a backslash as a slash, so
 * `/<TAB>/evil.com` would resolve to `https://evil.com/` when passed to
 * `router.push` or concatenated onto an origin. Control characters,
 * whitespace and backslashes are therefore rejected anywhere in the value,
 * and the value must still resolve to the same origin.
 *
 * Returns null when the value cannot be used.
 */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value) return null
  if (!value.startsWith('/')) return null
  if (value.startsWith('//')) return null
  if (UNSAFE_CHARACTERS.test(value)) return null

  try {
    if (new URL(value, PROBE_ORIGIN).origin !== PROBE_ORIGIN) return null
  } catch {
    return null
  }

  return value
}

/**
 * Where to send a signed-out visitor after login, for routes that must not
 * fall back to the dashboard. Only the JARVIS kiosk needs this today.
 */
export function loginNextFor(pathname: string): string | null {
  return pathname === '/jarvis' || pathname.startsWith('/jarvis/') ? pathname : null
}
