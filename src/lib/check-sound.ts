'use client'

import { useSyncExternalStore } from 'react'

// The sounds of ticking something off: a short wooden knock for one item and
// a four-note run when the day is finished. Synthesised with Web Audio, so
// there is no file to load. On unless switched off in the settings; the choice
// is kept per device, like the theme, because a phone in a meeting and a
// laptop at home want different answers.

const STORAGE_KEY = 'lifequest:check-sounds'

interface Note {
  frequency: number
  /** Seconds after the sound starts. */
  at: number
  length: number
  volume: number
}

/** How far above the fundamental a struck bar rings; what makes it wood. */
const OVERTONE = 3.9

const TICK: Note[] = [
  { frequency: 523, at: 0, length: 0.16, volume: 0.3 },
  { frequency: 784, at: 0.085, length: 0.24, volume: 0.3 },
]

/** C, E, G and the C above, the last one left to ring. */
const FINISH: Note[] = [0, 4, 7, 12].map((semitones, index) => ({
  frequency: 523 * 2 ** (semitones / 12),
  at: index === 3 ? 0.42 : index * 0.13,
  length: index === 3 ? 0.51 : 0.24,
  volume: 0.27,
}))

let context: AudioContext | null = null

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined' || typeof window.AudioContext === 'undefined') return null
  if (!context) {
    context = new window.AudioContext()
    // Where the browser knows audio sessions (Safari): play alongside the
    // user's music instead of stopping it, and obey the silent switch.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    if (session) session.type = 'ambient'
  }
  return context
}

function strike(audio: AudioContext, start: number, frequency: number, volume: number, length: number) {
  const oscillator = audio.createOscillator()
  const gain = audio.createGain()
  oscillator.frequency.value = frequency
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.006)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
  oscillator.connect(gain).connect(audio.destination)
  oscillator.start(start)
  oscillator.stop(start + length + 0.03)
}

function play(notes: Note[]) {
  if (!checkSoundsOn()) return
  try {
    const audio = audioContext()
    if (!audio) return
    // Browsers start the context only for a tap; every sound here follows one.
    void audio.resume().catch(() => undefined)
    const start = audio.currentTime + 0.01
    for (const { frequency, at, length, volume } of notes) {
      strike(audio, start + at, frequency, volume, length)
      strike(audio, start + at, frequency * OVERTONE, volume * 0.22, length * 0.35)
    }
  } catch {
    // A sound is never worth an error in the middle of a check-off.
  }
}

/** One item ticked off. Call it from the tap itself. */
export function playTickSound() {
  play(TICK)
}

/** Everything for the day is done. */
export function playFinishSound() {
  play(FINISH)
}

export function checkSoundsOn(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setCheckSounds(on: boolean) {
  try {
    if (on) window.localStorage.removeItem(STORAGE_KEY)
    else window.localStorage.setItem(STORAGE_KEY, 'off')
  } catch {
    // Storage can be unavailable in hardened/private browser contexts.
  }
  // The native "storage" event only reaches other tabs.
  window.dispatchEvent(new Event('storage'))
}

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange)
  return () => window.removeEventListener('storage', onChange)
}

/** Whether the sounds are on, for the settings switch. */
export function useCheckSounds(): boolean {
  return useSyncExternalStore(subscribe, checkSoundsOn, () => true)
}
