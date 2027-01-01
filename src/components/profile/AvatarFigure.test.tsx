import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  AvatarFigure,
  AvatarHead,
  AvatarItemArt,
  STARTER_OUTFIT,
} from '@/components/profile/AvatarFigure'
import { AVATAR_ITEM_CATALOG, getDefaultAvatarState } from '@/lib/avatar'
import { HAIR_STYLES, type AvatarLook } from '@/lib/avatar-look'

afterEach(cleanup)

const nothing = getDefaultAvatarState().equippedItems
const worn = (container: HTMLElement) =>
  new Set([...container.querySelectorAll('[data-avatar-item]')].map((node) => node.getAttribute('data-avatar-item')))

describe('AvatarFigure', () => {
  it('draws the hiker with hair and no gear when nothing is equipped', () => {
    const { container } = render(<AvatarFigure equippedItems={nothing} />)

    expect(screen.getByRole('img', { name: 'Your avatar' })).toBeTruthy()
    expect(container.querySelectorAll('[data-avatar-item]')).toHaveLength(0)
    expect(container.querySelector('[data-avatar-hair]')).toBeTruthy()
  })

  it('draws every item in the catalog when worn, and a hat instead of hair', () => {
    for (const item of AVATAR_ITEM_CATALOG) {
      const { container, unmount } = render(
        <AvatarFigure equippedItems={{ ...nothing, [item.slot]: item.id }} />
      )
      expect(worn(container)).toEqual(new Set([item.id]))
      expect(Boolean(container.querySelector('[data-avatar-hair]'))).toBe(item.slot !== 'hat')
      unmount()
    }
  })

  it('draws a whole outfit, and nothing for empty slots', () => {
    const { container } = render(
      <AvatarFigure
        equippedItems={{ hat: 'sun-hat', jacket: 'rain-jacket', backpack: null, boots: 'hiking-boots' }}
      />
    )
    expect(worn(container)).toEqual(new Set(['sun-hat', 'rain-jacket', 'hiking-boots']))
  })

  it('puts a shoe in each leg and a sleeve in each arm, so they move with the limb', () => {
    const { container } = render(
      <AvatarFigure
        equippedItems={{ hat: null, jacket: 'down-jacket', backpack: null, boots: 'hiking-boots' }}
        walking
      />
    )
    const limbs = [...container.querySelectorAll('[data-limb]')]
    expect(limbs).toHaveLength(4)
    const withShoe = limbs.filter((limb) => limb.querySelector('[data-avatar-item="hiking-boots"]'))
    const withSleeve = limbs.filter((limb) => limb.querySelector('[data-avatar-item="down-jacket"]'))
    expect(withShoe).toHaveLength(2)
    expect(withSleeve).toHaveLength(2)
  })

  it('walks only when asked, and can be hidden as decoration', () => {
    const standing = render(<AvatarFigure equippedItems={nothing} />)
    expect(standing.container.querySelector('.trail-walker')).toBeNull()
    expect(standing.container.querySelectorAll('[data-limb]')).toHaveLength(0)
    cleanup()

    const { container } = render(<AvatarFigure equippedItems={STARTER_OUTFIT} walking decorative />)
    const svg = container.querySelector('svg') as SVGElement
    expect(svg.classList.contains('trail-walker')).toBe(true)
    expect(svg.getAttribute('data-slot')).toBe('trail-walker')
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(screen.queryByRole('img', { name: 'Your avatar' })).toBeNull()
    expect(worn(container)).toEqual(new Set(['trail-cap', 'day-pack']))
  })

  it('holds a working pose with arms that tap, and ignores the pose while walking', () => {
    const { container } = render(<AvatarFigure equippedItems={nothing} pose="working" />)
    const svg = container.querySelector('svg') as SVGElement
    expect(svg.getAttribute('data-pose')).toBe('working')
    expect(container.querySelectorAll('[data-typing]')).toHaveLength(2)
    // The eyes look down at the screen.
    expect(container.querySelector('circle[cy="13.4"]')).toBeTruthy()
    cleanup()

    const walking = render(<AvatarFigure equippedItems={nothing} pose="working" walking />)
    expect(walking.container.querySelector('svg')?.getAttribute('data-pose')).toBeNull()
    expect(walking.container.querySelectorAll('[data-typing]')).toHaveLength(0)
    expect(walking.container.querySelectorAll('[data-limb]')).toHaveLength(4)
  })

  it('waves with the near arm raised in the wave pose', () => {
    const { container } = render(<AvatarFigure equippedItems={nothing} pose="wave" />)
    expect(container.querySelector('svg')?.getAttribute('data-pose')).toBe('wave')
    expect(container.querySelectorAll('[data-waving]')).toHaveLength(1)
    expect(container.querySelector('[transform="rotate(-125 19.5 23)"] [data-waving]')).toBeTruthy()
    expect(container.querySelectorAll('[data-typing]')).toHaveLength(0)
  })

  it('faces the viewer with both arms up in the greet pose', () => {
    const { container } = render(<AvatarFigure equippedItems={nothing} pose="greet" />)
    expect(container.querySelector('svg')?.getAttribute('data-pose')).toBe('greet')
    expect(container.querySelector('[data-avatar-facing]')).toBeTruthy()
    const waving = [...container.querySelectorAll('[data-waving]')].map((node) => node.getAttribute('data-waving'))
    expect(waving).toEqual(['left', 'right'])
    expect(container.querySelector('[transform="translate(-6 0) rotate(145 19.5 23)"] [data-waving="left"]')).toBeTruthy()
    expect(container.querySelector('[transform="translate(7 0) rotate(-145 19.5 23)"] [data-waving="right"]')).toBeTruthy()
    // Two legs side by side, a shoe under each.
    expect(container.querySelector('[transform="translate(-3.2 0)"]')).toBeTruthy()
    expect(container.querySelector('[transform="translate(3.2 0)"]')).toBeTruthy()
    expect(container.querySelector('[data-avatar-hair]')).toBeTruthy()
  })

  it('raises only one arm in the hello pose', () => {
    const { container } = render(<AvatarFigure equippedItems={nothing} pose="hello" />)
    expect(container.querySelector('svg')?.getAttribute('data-pose')).toBe('hello')
    expect(container.querySelector('[data-avatar-facing]')).toBeTruthy()
    const waving = [...container.querySelectorAll('[data-waving]')].map((node) => node.getAttribute('data-waving'))
    expect(waving).toEqual(['right'])
    expect(container.querySelector('[transform="translate(-6 0) rotate(12 19.5 23)"]')).toBeTruthy()
  })

  it('draws every item in the catalog in the greet pose, front art where it has some', () => {
    for (const item of AVATAR_ITEM_CATALOG) {
      const { container, unmount } = render(
        <AvatarFigure equippedItems={{ ...nothing, [item.slot]: item.id }} pose="greet" />
      )
      expect(worn(container)).toEqual(new Set([item.id]))
      unmount()
    }

    const { container } = render(
      <AvatarFigure equippedItems={{ ...STARTER_OUTFIT, boots: 'hiking-boots' }} pose="greet" />
    )
    // The cap's brim faces the viewer instead of pointing ahead.
    expect(container.querySelector('[data-avatar-item="trail-cap"] path[d^="M12.2 9.8"]')).toBeTruthy()
    // The pack shows its two shoulder straps over the chest.
    expect(container.querySelectorAll('[data-avatar-item="day-pack"] path')).toHaveLength(2)
    // A boot on each foot.
    expect(container.querySelectorAll('[data-avatar-item="hiking-boots"]')).toHaveLength(2)
  })

  it('walks from the side instead of greeting while walking', () => {
    const { container } = render(<AvatarFigure equippedItems={nothing} pose="greet" walking />)
    expect(container.querySelector('svg')?.getAttribute('data-pose')).toBeNull()
    expect(container.querySelector('[data-avatar-facing]')).toBeNull()
    expect(container.querySelectorAll('[data-limb]')).toHaveLength(4)
  })

  it('jogs leaning forward, and keeps the jog while walking', () => {
    const still = render(<AvatarFigure equippedItems={nothing} pose="jog" />)
    expect(still.container.querySelector('svg')?.getAttribute('data-pose')).toBe('jog')
    expect(still.container.querySelector('[transform="rotate(9 20 60)"]')).toBeTruthy()
    cleanup()

    const { container } = render(<AvatarFigure equippedItems={nothing} pose="jog" walking />)
    const svg = container.querySelector('svg') as SVGElement
    expect(svg.classList.contains('trail-walker')).toBe(true)
    expect(svg.classList.contains('trail-jogger')).toBe(true)
    expect(svg.getAttribute('data-pose')).toBe('jog')
    expect(container.querySelectorAll('[data-limb]')).toHaveLength(4)
    expect(container.querySelector('[transform="rotate(9 20 60)"]')).toBeTruthy()
  })

  it('sits lower with a steaming cup at rest, and only at rest', () => {
    const { container } = render(<AvatarFigure equippedItems={nothing} pose="rest" />)
    expect(container.querySelector('[transform="translate(0 8)"]')).toBeTruthy()
    expect(container.querySelector('[data-avatar-cup] .avatar-steam')).toBeTruthy()
    cleanup()

    for (const pose of ['stride', 'working', 'wave', 'jog'] as const) {
      const other = render(<AvatarFigure equippedItems={nothing} pose={pose} />)
      expect(other.container.querySelector('[data-avatar-cup]')).toBeNull()
      other.unmount()
    }
    const walking = render(<AvatarFigure equippedItems={nothing} pose="rest" walking />)
    expect(walking.container.querySelector('[data-avatar-cup]')).toBeNull()
    expect(walking.container.querySelector('svg')?.classList.contains('trail-jogger')).toBe(false)
  })

  it('draws every hairstyle in the chosen colours, from the side and the front', () => {
    for (const { id } of HAIR_STYLES) {
      for (const pose of ['stride', 'greet'] as const) {
        const { container, unmount } = render(
          <AvatarFigure equippedItems={{ ...nothing, look: { skin: 'dark', hair: id, hairColor: 'blonde' } }} pose={pose} />
        )
        const hair = [...container.querySelectorAll('[data-avatar-hair]')]
        expect(hair.length > 0).toBe(id !== 'none')
        for (const part of hair) expect(part.getAttribute('fill')).toBe('#DDB565')
        // The face and the bare arms.
        expect(container.querySelectorAll('[fill="#8F5D3D"]')).toHaveLength(pose === 'greet' ? 3 : 2)
        unmount()
      }
    }
  })

  it('lets longer hair show under a hat, and only the longest under the hood', () => {
    const under = (hat: string) =>
      HAIR_STYLES.map((style) => style.id).filter((hair) => {
        const look: AvatarLook = { skin: 'light', hair, hairColor: 'brown' }
        const { container, unmount } = render(<AvatarFigure equippedItems={{ ...nothing, hat, look }} />)
        const shows = container.querySelector('[data-avatar-hair]') !== null
        unmount()
        return shows
      })
    expect(under('trail-cap')).toEqual(['curly', 'afro', 'bob', 'long', 'ponytail'])
    expect(under('winter-hood')).toEqual(['long'])
  })

  it('ignores an equipped id that has no art instead of crashing', () => {
    const { container } = render(
      <AvatarFigure equippedItems={{ ...nothing, hat: 'not-a-real-item' }} />
    )
    expect(container.querySelector('[data-testid="avatar-figure"]')).toBeTruthy()
    expect(container.querySelectorAll('[data-avatar-item]')).toHaveLength(0)
    expect(container.querySelector('[data-avatar-hair]')).toBeTruthy()
  })
})

describe('AvatarItemArt', () => {
  it('renders art for every item in the catalog, worn by a faint hiker', () => {
    for (const item of AVATAR_ITEM_CATALOG) {
      const { container, unmount } = render(<AvatarItemArt item={item} />)
      expect(container.querySelector(`[data-avatar-item-preview="${item.id}"]`)).toBeTruthy()
      expect(worn(container)).toEqual(new Set([item.id]))
      expect(container.querySelector('[opacity="0.25"]')).toBeTruthy()
      unmount()
    }
  })

  it('falls back to the catalog emoji for an item without art', () => {
    render(
      <AvatarItemArt
        item={{ id: 'unknown-item', slot: 'hat', name: 'Unknown', emoji: '🎩', cost: 1, xpRequired: 0 }}
      />
    )
    expect(screen.getByText('🎩')).toBeTruthy()
  })
})

describe('AvatarHead', () => {
  it('shows the head with the hat that is worn and nothing else', () => {
    const { container } = render(
      <AvatarHead
        equippedItems={{ hat: 'sun-hat', jacket: 'rain-jacket', backpack: 'day-pack', boots: 'trail-shoes' }}
      />
    )
    expect(container.querySelector('[data-testid="avatar-head"]')).toBeTruthy()
    expect(worn(container)).toEqual(new Set(['sun-hat']))
    expect(container.querySelector('[data-avatar-hair]')).toBeNull()
  })

  it('shows hair and no body without a hat', () => {
    const { container } = render(<AvatarHead equippedItems={nothing} />)
    expect(container.querySelector('[data-avatar-hair]')).toBeTruthy()
    // Only the face: the head, cheeks and eyes. No shirt or limbs.
    expect(container.querySelectorAll('rect')).toHaveLength(0)
  })
})
