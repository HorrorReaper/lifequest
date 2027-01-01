import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installLocalStorageStub } from '../../test/local-storage-stub'

const starts: number[] = []
const resume = vi.fn(() => Promise.resolve())

class FakeAudioContext {
  currentTime = 2
  destination = {}
  resume = resume
  createOscillator() {
    const node = {
      frequency: { value: 0 },
      connect: (next: unknown) => next,
      start: (at: number) => starts.push(at),
      stop: () => undefined,
    }
    return node
  }
  createGain() {
    const node = {
      gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined },
      connect: (next: unknown) => next,
    }
    return node
  }
}

async function load() {
  vi.resetModules()
  return import('./check-sound')
}

describe('check sounds', () => {
  beforeEach(() => {
    starts.length = 0
    installLocalStorageStub()
    vi.stubGlobal('AudioContext', FakeAudioContext)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('plays two notes for a tick and four for a finished day, each with its overtone', async () => {
    const { playTickSound, playFinishSound } = await load()
    playTickSound()
    expect(starts).toHaveLength(4)
    starts.length = 0
    playFinishSound()
    expect(starts).toHaveLength(8)
  })

  it('stays silent once switched off and plays again once switched on', async () => {
    const { playTickSound, setCheckSounds, checkSoundsOn } = await load()
    expect(checkSoundsOn()).toBe(true)
    setCheckSounds(false)
    expect(checkSoundsOn()).toBe(false)
    playTickSound()
    expect(starts).toHaveLength(0)
    setCheckSounds(true)
    playTickSound()
    expect(starts).toHaveLength(4)
  })

  it('does nothing where the browser has no Web Audio', async () => {
    vi.stubGlobal('AudioContext', undefined)
    const { playTickSound } = await load()
    expect(() => playTickSound()).not.toThrow()
  })

  it('swallows an audio failure', async () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new Error('no device')
        }
      }
    )
    const { playTickSound } = await load()
    expect(() => playTickSound()).not.toThrow()
  })
})
