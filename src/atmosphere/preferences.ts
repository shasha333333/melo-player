import { FONT_FAMILIES, FONT_WEIGHTS } from '../config/options'
import { DEFAULT_FONT, isDefaultFont, type LyricFont } from './lyricFont'
import {
  COATINGS, FINISHES, LYRIC_STYLES, MODES, SOUNDS, VISUALIZERS,
  type Coating, type Finish, type LyricStyle, type Mode, type Sound, type Visualizer,
} from '../config/modes'

import {
  ARRANGEMENTS, COLOR_SETS, TEMPERATURES, ENTRANCES, LINE_LAYOUTS,
  CAPTION_STYLES, HIGHLIGHTS, HIGHLIGHT_UNITS, TEXTURES, TIME_DRIVERS,
  lyricSelection, lyricStyles, type LyricParts,
} from '../config/mixOptions'

const KEY = 'melo.atmosphere'
const DEFAULT_PERCENT = 72

export type LyricLevels = Record<'lines' | 'entrance' | 'glow' | 'strip' | 'texture', number>

export interface WaveSettings {
  amplitude: number
  smoothing: number
  opacity: number
  autoGain: boolean
}

export const DEFAULT_WAVE: Readonly<WaveSettings> = {
  amplitude: 40, smoothing: 75, opacity: 60, autoGain: true,
}

export interface Preferences {
  background: Mode
  lyrics: LyricStyle
  detail: LyricParts | null
  lyricLevels?: LyricLevels
  arrangement: keyof typeof ARRANGEMENTS
  colors: keyof typeof COLOR_SETS
  temperature: keyof typeof TEMPERATURES | number
  sound: Sound
  coating: Coating
  visualizer: Visualizer
  highlightColor: string | null
  lyricFont: LyricFont
  wave: WaveSettings
  strength: Record<Layer, number>
  finish: Record<Finish, number>
}

const layers = ['background', 'lyrics', 'sound', 'coating', 'visualizer'] as const
export type Layer = typeof layers[number]
export type Option = Exclude<Layer, 'lyrics'> | 'arrangement' | 'colors' | 'temperature'
export const finishes = Object.keys(FINISHES) as Finish[]

function percent(value: unknown, fallback = DEFAULT_PERCENT) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : fallback
}

// Older presets use a single amount. Expand it only when editing the individual controls.
function legacyLevels(amount: number): LyricLevels {
  return { lines: amount, entrance: amount, glow: amount, strip: Math.round(79 + 0.17 * amount), texture: 45 }
}

export const defaultLyricLevels = legacyLevels(DEFAULT_PERCENT)

export function lyricSettings(value: Preferences) {
  const amount = value.strength.lyrics
  const parts = amount || value.lyricLevels ? value.detail ?? lyricStyles[value.lyrics] : lyricStyles.original
  const levels = value.lyricLevels ?? legacyLevels(amount || DEFAULT_PERCENT)
  return { parts, levels }
}

export function editLyrics(value: Preferences, patch: Partial<LyricParts>, amounts: Partial<LyricLevels> = {}) {
  const { parts, levels } = lyricSettings(value)
  const next = { ...levels, ...amounts }
  const result: Preferences = {
    ...value,
    ...lyricSelection({ ...parts, ...patch }),
    strength: { ...value.strength, lyrics: DEFAULT_PERCENT },
  }
  if ((Object.keys(next) as (keyof LyricLevels)[]).every((key) => next[key] === defaultLyricLevels[key])) {
    delete result.lyricLevels
  } else {
    result.lyricLevels = next
  }
  return result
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
    detail: null,
    arrangement: 'original',
    colors: 'original',
    temperature: 'original',
    sound: choice(SOUNDS, background),
    coating: choice(COATINGS, background),
    visualizer: 'original',
    highlightColor: null,
    lyricFont: { ...DEFAULT_FONT },
    wave: { ...DEFAULT_WAVE },
    strength: { background: amount, lyrics: amount, sound: amount, coating: amount, visualizer: DEFAULT_PERCENT },
    finish: {
      leak: background === 'film' ? amount : 0,
      matte: background === 'cinema' ? amount : 0,
      grain: background === 'original' ? 0 : Math.round(amount * (background === 'film' ? 1 : 0.54)),
      coverDepth: 40,
      vignette: background === 'original' ? 45 : Math.round(45 + amount * 0.4),
    },
  }
}

export function matchingPreset(value: Preferences): Mode | 'custom' {
  if (value.highlightColor || !isDefaultFont(value.lyricFont) || value.detail || value.lyricLevels || value.arrangement !== 'original' ||
      value.colors !== 'original' || value.temperature !== 'original') return 'custom'
  const expected = preset(value.background)
  const matches = layers.every((layer) =>
    expected[layer] === value[layer] &&
    (value[layer] === 'original' || value.strength[layer] === DEFAULT_PERCENT))
  return matches && finishes.every((key) => value.finish[key] === expected.finish[key])
    ? value.background : 'custom'
}

function fontNumber(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value))) : fallback
}

export function decodePreferences(raw: string | null): Preferences {
  try {
    const value = JSON.parse(raw ?? 'null')
    if (value?.version === 1) return preset(mode(value.mode), percent(value.percent))
    if (value?.version === 2 || value?.version === 3 || value?.version === 4) {
      const background = mode(value.background)
      const amount = percent(value.strength?.background)
      // Older backgrounds owned their lens, grain, light leaks and matte.
      const mix = preset(background, background === 'original' ? 0 : amount)
      mix.lyrics = choice(LYRIC_STYLES, value.lyrics)
      if (value.version === 4) {
        mix.arrangement = choice(ARRANGEMENTS, value.arrangement)
        mix.colors = choice(COLOR_SETS, value.colors)
        mix.temperature = typeof value.temperature === 'number' && Number.isFinite(value.temperature)
          ? Math.max(-100, Math.min(100, Math.round(value.temperature))) || 'original'
          : choice(TEMPERATURES, value.temperature)
        if (typeof value.highlightColor === 'string' && /^#[0-9a-f]{6}$/i.test(value.highlightColor)) {
          mix.highlightColor = value.highlightColor.toLowerCase()
        }
        const levels = value.lyricLevels
        if (levels && typeof levels === 'object' && !Array.isArray(levels)) {
          mix.lyricLevels = {
            lines: percent(levels.lines),
            entrance: percent(levels.entrance),
            glow: percent(levels.glow),
            strip: percent(levels.strip, defaultLyricLevels.strip),
            texture: percent(levels.texture, defaultLyricLevels.texture),
          }
        }
        const detail = value.detail
        if (detail && typeof detail === 'object') {
          Object.assign(mix, lyricSelection({
            lines: choice(LINE_LAYOUTS, detail.lines),
            entrance: choice(ENTRANCES, detail.entrance),
            glow: detail.glow === true,
            highlight: choice(HIGHLIGHTS, detail.highlight),
            unit: choice(HIGHLIGHT_UNITS, detail.unit),
            texture: choice(TEXTURES, detail.texture),
            strip: detail.strip === true,
            backdrop: choice(CAPTION_STYLES, detail.backdrop),
            driver: choice(TIME_DRIVERS, detail.driver),
            offsetMs: Number.isFinite(detail.offsetMs)
              ? Math.max(-500, Math.min(500, Math.round(detail.offsetMs))) : 0,
          }))
        }
      }
      if (value.version >= 3) {
        mix.coating = choice(COATINGS, value.coating)
        mix.visualizer = choice(VISUALIZERS, value.visualizer)
        mix.strength.coating = percent(value.strength?.coating)
        mix.strength.visualizer = percent(value.strength?.visualizer)
        const font = value.lyricFont
        if (font && typeof font === 'object') {
          mix.lyricFont = {
            family: choice(FONT_FAMILIES, font.family),
            weight: choice(FONT_WEIGHTS, font.weight),
            size: fontNumber(font.size, 75, 150, DEFAULT_FONT.size),
            spacing: fontNumber(font.spacing, -5, 20, DEFAULT_FONT.spacing),
          }
        }
        const wave = value.wave
        if (wave && typeof wave === 'object') {
          mix.wave = {
            amplitude: percent(wave.amplitude, DEFAULT_WAVE.amplitude),
            smoothing: percent(wave.smoothing, DEFAULT_WAVE.smoothing),
            opacity: percent(wave.opacity, DEFAULT_WAVE.opacity),
            autoGain: typeof wave.autoGain === 'boolean' ? wave.autoGain : DEFAULT_WAVE.autoGain,
          }
        } else if (mix.visualizer === 'wave' && mix.strength.visualizer !== DEFAULT_PERCENT) {
          // Older versions used the shared visualizer strength for waveform opacity.
          mix.wave.opacity = mix.strength.visualizer
        }
        for (const key of finishes) {
          mix.finish[key] = percent(value.finish?.[key], mix.finish[key])
        }
      } else if (mix.coating === 'original') {
        mix.strength.coating = DEFAULT_PERCENT
      }
      return {
        ...mix,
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
    localStorage.setItem(KEY, JSON.stringify({ version: 4, ...value }))
  } catch {
    // In-memory controls remain available in storage-restricted browsers.
  }
}
