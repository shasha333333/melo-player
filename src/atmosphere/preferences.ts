import {
  COATINGS, FINISHES, LYRIC_STYLES, MODES, SOUNDS, VISUALIZERS,
  type Coating, type Finish, type LyricStyle, type Mode, type Sound, type Visualizer,
} from './modes'

const KEY = 'melo.atmosphere'
const DEFAULT_PERCENT = 72

export interface Preferences {
  background: Mode
  lyrics: LyricStyle
  sound: Sound
  coating: Coating
  visualizer: Visualizer
  strength: Record<Layer, number>
  finish: Record<Finish, number>
}

const layers = ['background', 'lyrics', 'sound', 'coating', 'visualizer'] as const
export type Layer = typeof layers[number]
export const finishes = Object.keys(FINISHES) as Finish[]

function percent(value: unknown, fallback = DEFAULT_PERCENT) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : fallback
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
    coating: choice(COATINGS, background),
    visualizer: 'original',
    strength: { background: amount, lyrics: amount, sound: amount, coating: amount, visualizer: DEFAULT_PERCENT },
    finish: {
      leak: background === 'film' ? amount : 0,
      matte: background === 'cinema' ? amount : 0,
      grain: background === 'original' ? 0 : Math.round(amount * (background === 'film' ? 1 : 0.54)),
      vignette: background === 'original' ? 45 : Math.round(45 + amount * 0.4),
    },
  }
}

export function matchingPreset(value: Preferences): Mode | 'custom' {
  const expected = preset(value.background)
  const matches = layers.every((layer) =>
    expected[layer] === value[layer] &&
    (value[layer] === 'original' || value.strength[layer] === DEFAULT_PERCENT))
  return matches && finishes.every((key) => value.finish[key] === expected.finish[key])
    ? value.background : 'custom'
}

export function decodePreferences(raw: string | null): Preferences {
  try {
    const value = JSON.parse(raw ?? 'null')
    if (value?.version === 1) return preset(mode(value.mode), percent(value.percent))
    if (value?.version === 2 || value?.version === 3) {
      const background = mode(value.background)
      const amount = percent(value.strength?.background)
      // Older backgrounds owned their lens, grain, light leaks and matte.
      const mix = preset(background, background === 'original' ? 0 : amount)
      if (value.version === 3) {
        mix.coating = choice(COATINGS, value.coating)
        mix.visualizer = choice(VISUALIZERS, value.visualizer)
        mix.strength.coating = percent(value.strength?.coating)
        mix.strength.visualizer = percent(value.strength?.visualizer)
        for (const key of finishes) {
          mix.finish[key] = percent(value.finish?.[key], mix.finish[key])
        }
      } else if (mix.coating === 'original') {
        mix.strength.coating = DEFAULT_PERCENT
      }
      return {
        ...mix,
        lyrics: choice(LYRIC_STYLES, value.lyrics),
        sound: choice(SOUNDS, value.sound),
        strength: {
          ...mix.strength,
          background: amount,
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
    localStorage.setItem(KEY, JSON.stringify({ version: 3, ...value }))
  } catch {
    // In-memory controls remain available in storage-restricted browsers.
  }
}
