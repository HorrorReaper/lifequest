import { dayNumber } from '@/lib/dates'

export interface JarvisBackground {
  src: string
  /** German description for screen readers. */
  alt: string
  /** "Photographer / Source", also listed in THIRD_PARTY_NOTICES.md. */
  credit: string
}

export const JARVIS_BACKGROUNDS: JarvisBackground[] = [
  { src: '/images/jarvis/backgrounds/01.jpg', alt: 'Vollmond über der Skyline einer Stadt bei Nacht', credit: 'Thula Na / Unsplash' },
  { src: '/images/jarvis/backgrounds/02.jpg', alt: 'Beleuchtete Wolkenkratzer bei Nacht', credit: 'Matthias Cooper / Unsplash' },
  { src: '/images/jarvis/backgrounds/03.jpg', alt: 'Futuristische Stadt bei Nacht mit Neonlichtern', credit: 'Nat / Unsplash' },
  { src: '/images/jarvis/backgrounds/04.jpg', alt: 'Schneebedeckter Berg unter Sternenhimmel', credit: 'Benjamin Voros / Unsplash' },
  { src: '/images/jarvis/backgrounds/05.jpg', alt: 'Silhouette eines Berggipfels bei Nacht', credit: 'Phil Botha / Unsplash' },
  { src: '/images/jarvis/backgrounds/06.jpg', alt: 'Nordlichter über einem schneebedeckten Berg', credit: 'Lightscape / Unsplash' },
  { src: '/images/jarvis/backgrounds/07.jpg', alt: 'Grünes Polarlicht über einem ruhigen See', credit: 'Niklas Jonasson / Unsplash' },
  { src: '/images/jarvis/backgrounds/08.jpg', alt: 'Gebirgszüge unter violettem Abendhimmel', credit: 'Štefan Štefančík / Unsplash' },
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
