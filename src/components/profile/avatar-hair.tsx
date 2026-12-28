import type { ReactNode } from 'react'
import type { HairStyleId } from '@/lib/avatar-look'

// The avatar's hairstyles, in the 40 x 64 space of AvatarFigure.tsx. The head
// is a circle around (20, 12) with a radius of 7.5 and looks the same from the
// side and from the front, so each style is drawn once. No fills here: the
// figure sets the hair colour on the group around it.

interface HairArt {
  /** Behind the head, over the shoulders. */
  behind?: ReactNode
  /** Over the forehead. */
  front?: ReactNode
  /** Replaces both under a hat: what still shows below the brim. */
  underHat?: ReactNode
  /** Replaces both under a hood, which also covers the sides and the back. */
  underHood?: ReactNode
}

/** Combed back from the forehead; for styles that are tied up. */
const COMBED = (
  <path d="M12.5 11 Q12.2 4.1 20 4.1 Q27.8 4.1 27.5 11 Q25.8 7.2 20 7 Q14.2 7.2 12.5 11 Z" />
)

export const HAIR_ART: Record<HairStyleId, HairArt> = {
  short: {
    front: (
      <path d="M12.6 11.4 Q12.4 4.2 20 4.3 Q27.6 4.2 27.4 11.4 Q26.4 8 22.6 7.6 Q21 9.4 17.6 8.6 Q14.2 8.4 12.6 11.4 Z" />
    ),
  },
  curly: {
    front: (
      <>
        <path d="M13 9.6 Q13 4 20 4 Q27 4 27 9.6 Q23.6 7.4 20 7.8 Q16.4 7.4 13 9.6 Z" />
        <circle cx="12.9" cy="10" r="2.1" />
        <circle cx="14.2" cy="6.5" r="2.6" />
        <circle cx="17.7" cy="4.3" r="2.7" />
        <circle cx="22.3" cy="4.3" r="2.7" />
        <circle cx="25.8" cy="6.5" r="2.6" />
        <circle cx="27.1" cy="10" r="2.1" />
        <circle cx="17.4" cy="7.4" r="1.8" />
        <circle cx="21.4" cy="7.6" r="1.8" />
      </>
    ),
    underHat: (
      <>
        <circle cx="12.6" cy="12" r="1.8" />
        <circle cx="12.9" cy="14.7" r="1.5" />
        <circle cx="27.4" cy="12" r="1.8" />
        <circle cx="27.1" cy="14.7" r="1.5" />
      </>
    ),
  },
  afro: {
    behind: <circle cx="20" cy="9.6" r="9.9" />,
    front: <path d="M12.4 11.8 Q11.8 3.8 20 3.8 Q28.2 3.8 27.6 11.8 Q26.4 7.6 20 7.6 Q13.6 7.6 12.4 11.8 Z" />,
    underHat: (
      <>
        <ellipse cx="11.8" cy="13.4" rx="3.6" ry="4.6" />
        <ellipse cx="28.2" cy="13.4" rx="3.6" ry="4.6" />
      </>
    ),
  },
  bob: {
    behind: (
      <path d="M12 11 Q11.4 3.3 20 3.3 Q28.6 3.3 28 11 Q28.8 14.6 28.8 17 Q28.6 19.6 26 19.4 Q24.6 19.2 24 18 H16 Q15.4 19.2 14 19.4 Q11.4 19.6 11.2 17 Q11.2 14.6 12 11 Z" />
    ),
    front: <path d="M12.3 13 Q11.6 3.9 20 3.9 Q28.4 3.9 27.7 13 Q27.4 8.8 23.6 6.8 Q19.6 10.6 13.8 10.8 Q12.7 11.4 12.3 13 Z" />,
    underHat: <path d="M12.2 9.6 H27.8 Q28.8 14.6 28.8 17 Q28.6 19.6 26 19.4 Q24.6 19.2 24 18 H16 Q15.4 19.2 14 19.4 Q11.4 19.6 11.2 17 Q11.2 14.6 12.2 9.6 Z" />,
  },
  long: {
    behind: (
      <path d="M11.6 11 Q11 3.2 20 3.2 Q29 3.2 28.4 11 Q28.6 20 30.2 27.4 Q27.6 29.4 24.8 28 Q25.4 23 24.4 19 H15.6 Q14.6 23 15.2 28 Q12.4 29.4 9.8 27.4 Q11.4 20 11.6 11 Z" />
    ),
    front: (
      <path d="M12.4 12.6 Q11.8 3.9 20 3.9 Q28.2 3.9 27.6 12.6 Q26.2 7.8 20.6 6.2 Q13.8 7.8 12.4 12.6 Z" />
    ),
    underHat: (
      <path d="M11.8 9.6 H28.2 Q28.6 20 30.2 27.4 Q27.6 29.4 24.8 28 Q25.4 23 24.4 19 H15.6 Q14.6 23 15.2 28 Q12.4 29.4 9.8 27.4 Q11.4 20 11.8 9.6 Z" />
    ),
    underHood: (
      <path d="M12 16 H16.2 Q14.6 23 15.2 28 Q12.4 29.4 9.8 27.4 Q11.4 21 12 16 Z M28 16 H23.8 Q25.4 23 24.8 28 Q27.6 29.4 30.2 27.4 Q28.6 21 28 16 Z" />
    ),
  },
  ponytail: {
    behind: <path d="M15 5.4 Q7.4 3.6 6.8 11.6 Q6.6 17.4 9 21 Q9.6 16 11.6 13 Q13.4 10.4 15 9.4 Z" />,
    front: COMBED,
    underHat: <path d="M13.4 10.2 Q8.4 10 7.8 15.4 Q7.6 20 9.8 23 Q10.2 18.6 13.6 15 Z" />,
  },
  bun: {
    behind: <circle cx="20" cy="1.9" r="3.3" />,
    front: COMBED,
  },
  none: {},
}
