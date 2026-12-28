import { describe, expect, it } from 'vitest'
import { DEFAULT_LOOK, parseAvatarLook, sameLook } from '@/lib/avatar-look'

describe('parseAvatarLook', () => {
  it('reads a stored look', () => {
    const look = { skin: 'deep', hair: 'bun', hairColor: 'grey' }
    expect(parseAvatarLook(look)).toEqual(look)
  })

  it('falls back part by part for what is missing or unknown', () => {
    for (const value of [undefined, null, 'afro', 3, {}]) expect(parseAvatarLook(value)).toEqual(DEFAULT_LOOK)
    expect(parseAvatarLook({ skin: 'tan', hair: 'mohawk', hairColor: 7 })).toEqual({ ...DEFAULT_LOOK, skin: 'tan' })
  })
})

describe('sameLook', () => {
  it('compares every part', () => {
    expect(sameLook(DEFAULT_LOOK, { ...DEFAULT_LOOK })).toBe(true)
    expect(sameLook(DEFAULT_LOOK, { ...DEFAULT_LOOK, hairColor: 'red' })).toBe(false)
  })
})
