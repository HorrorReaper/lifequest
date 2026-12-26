import type { Mode } from '@/components/providers/theme-provider'

/** What a device shows until someone picks a theme in the settings. */
export const DEFAULT_THEME = 'trail'

/** The page background of each mode, for the browser and installed-app chrome. */
export const THEME_COLORS: Record<Mode, string> = {
  trail: '#f4eee1',
  white: '#fcfbf8',
  light: '#ffffff',
  dark: '#020817',
}

/**
 * The script the root layout runs before the first paint, so a page does not
 * show up white and then change colour once React has loaded.
 *
 * It repeats `resolveMode` and `applyMode` of the theme provider in plain
 * JavaScript; `theme.test.ts` keeps the two in step.
 */
export function themeInitScript(): string {
  return `(function () {
  var stored = null
  try { stored = localStorage.getItem('theme') } catch (e) {}
  var theme = ['light', 'dark', 'system', 'white', 'trail'].indexOf(stored) > -1 ? stored : '${DEFAULT_THEME}'
  if (theme === 'system') {
    theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  var classes = document.documentElement.classList
  if (theme === 'trail') classes.add('trail-mode')
  if (theme === 'white') classes.add('white-mode')
  if (theme === 'dark') classes.add('dark')
  var meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', ${JSON.stringify(THEME_COLORS)}[theme])
})()`
}
