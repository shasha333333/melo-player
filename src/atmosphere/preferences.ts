import { LYRIC_STYLES, MODES, SOUNDS, type LyricStyle, type Mode, type Sound } from './modes'

const KEY = 'melo.atmosphere'
const DEFAULT_PERCENT = 72

export interface Preferences {
  background: Mode
  lyrics: LyricStyle
  sound: Sound
  strength: { background: number; lyrics: number; sound: number }
}

export type Layer = keyof Preferences['strength']

function percent(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : DEFAULT_PERCENT
}

function mode(value: unknown): Mode {
  return MODES.find((entry) => entry.id === value)?.id ?? 'original'
}

function choice<T extends string>(choices: Record<T, string>, value: unknown): T {
  return (typeof value === 'string' && Object.hasOwn(choices, value) ? value : 'original') as T
}

export function preset(background: Mode, amount = DEFAULT_PERCENT): Preferences {
  return {
    background,
    lyrics: choice(LYRIC_STYLES, background),
    sound: choice(SOUNDS, background),
    strength: { background: amount, lyrics: amount, sound: amount },
  }
}

export function matchingPreset(value: Preferences): Mode | 'custom' {
  const expected = preset(value.background)
  const matches = (['background', 'lyrics', 'sound'] as const).every((layer) =>
    expected[layer] === value[layer] &&
    (value[layer] === 'original' || value.strength[layer] === DEFAULT_PERCENT))
  return matches ? value.background : 'custom'
}

export function decodePreferences(raw: string | null): Preferences {
  try {
    const value = JSON.parse(raw ?? 'null')
    if (value?.version === 1) return preset(mode(value.mode), percent(value.percent))
    if (value?.version === 2) {
      return {
        background: mode(value.background),
        lyrics: choice(LYRIC_STYLES, value.lyrics),
        sound: choice(SOUNDS, value.sound),
        strength: {
          background: percent(value.strength?.background),
          lyrics: percent(value.strength?.lyrics),
          sound: percent(value.strength?.sound),
        },
      }
    }
  } catch { /* Ignore malformed browser data. */ }
  return preset('original')
}

export function restorePreferences(): Preferences {
  try {
    return decodePreferences(localStorage.getItem(KEY))
  } catch {
    return preset('original')
  }
}

export function rememberPreferences(value: Preferences) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: 2, ...value }))
  } catch {
    // In-memory controls remain available in storage-restricted browsers.
  }
}
