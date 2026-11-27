import { dayNumber } from '@/lib/dates'

export interface JarvisBackground {
  src: string
  /** German description for screen readers. */
  alt: string
  /** "Photographer / Source", also listed in THIRD_PARTY_NOTICES.md. */
  credit: string
}

export const JARVIS_BACKGROUNDS: JarvisBackground[] = [
  { src: '/jarvis/backgrounds/01.jpg', alt: 'Hintergrund 1', credit: 'siehe THIRD_PARTY_NOTICES.md' },
  { src: '/jarvis/backgrounds/02.jpg', alt: 'Hintergrund 2', credit: 'siehe THIRD_PARTY_NOTICES.md' },
  { src: '/jarvis/backgrounds/03.jpg', alt: 'Hintergrund 3', credit: 'siehe THIRD_PARTY_NOTICES.md' },
  { src: '/jarvis/backgrounds/04.jpg', alt: 'Hintergrund 4', credit: 'siehe THIRD_PARTY_NOTICES.md' },
  { src: '/jarvis/backgrounds/05.jpg', alt: 'Hintergrund 5', credit: 'siehe THIRD_PARTY_NOTICES.md' },
  { src: '/jarvis/backgrounds/06.jpg', alt: 'Hintergrund 6', credit: 'siehe THIRD_PARTY_NOTICES.md' },
  { src: '/jarvis/backgrounds/07.jpg', alt: 'Hintergrund 7', credit: 'siehe THIRD_PARTY_NOTICES.md' },
  { src: '/jarvis/backgrounds/08.jpg', alt: 'Hintergrund 8', credit: 'siehe THIRD_PARTY_NOTICES.md' },
]

/** The same image all day; the next image tomorrow. */
export function backgroundForDate(
  dateKey: string,
  list: JarvisBackground[] = JARVIS_BACKGROUNDS,
): JarvisBackground | null {
  if (list.length === 0) return null
  const index = ((dayNumber(dateKey) % list.length) + list.length) % list.length
  return list[index]
}
