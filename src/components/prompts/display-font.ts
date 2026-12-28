import { Fraunces } from 'next/font/google'

const fraunces = Fraunces({ subsets: ['latin'], weight: ['600'], variable: '--prompt-display' })

/**
 * The headline font of the prompt library: Fraunces under the Trail theme (and
 * on the public pages, which always wear it), the app's own font elsewhere.
 */
export const promptDisplay = `${fraunces.variable} font-semibold tracking-tight trail-mode:[font-family:var(--prompt-display),Georgia,serif]`
