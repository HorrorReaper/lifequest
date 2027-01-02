// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Supabase sends these; the files are pasted into its dashboard by hand. */
const TEMPLATES = [
  { file: 'confirm-signup.html', type: 'email' },
  { file: 'reset-password.html', type: 'recovery' },
  { file: 'magic-link.html', type: 'magiclink' },
]

describe.each(TEMPLATES)('$file', ({ file, type }) => {
  const html = readFileSync(join(process.cwd(), 'supabase/templates', file), 'utf8')
  const address = `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=${type}`

  it('links only to /auth/confirm with its own type', () => {
    const links = [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1])
    expect(links).toEqual([address, address])
  })

  it('also shows the address as text, for when the button does not work', () => {
    expect(html).toContain(`>${address}</a>`)
  })

  it('uses no variable but the site address and the token', () => {
    const variables = new Set(html.match(/\{\{.*?\}\}/g))
    expect([...variables].sort()).toEqual(['{{ .SiteURL }}', '{{ .TokenHash }}'])
  })

  it('loads nothing from elsewhere, because mail apps block it', () => {
    expect(html).not.toMatch(/<img|<link|<script|url\(|@import/i)
  })
})
