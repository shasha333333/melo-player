import { COATINGS, LYRIC_STYLES, MODES, SOUNDS, VISUALIZERS } from '../config/modes'
import { ARRANGEMENTS, COLOR_SETS, TEMPERATURES, lockKeys, type Lock } from '../config/mixOptions'
import { decodePreferences, DEFAULT_WAVE, defaultLyricLevels, type Preferences } from './preferences'

const LIBRARY = 'melo.mixes.v1'
const LOCKS = 'melo.shuffle-locks.v1'
export interface NamedMix { name: string; value: Preferences }

export function readLibrary(): NamedMix[] {
  const list: unknown = JSON.parse(localStorage.getItem(LIBRARY) ?? '[]')
  if (!Array.isArray(list)) throw new Error('Invalid mix list')
  const result: NamedMix[] = []
  for (const item of list) {
    if (!item || typeof item.name !== 'string' || !item.name.trim() ||
        !item.value || typeof item.value !== 'object') continue
    result.push({
      name: item.name,
      value: decodePreferences(JSON.stringify({ ...item.value, version: 4 })),
    })
  }
  return result
}

export function writeLibrary(list: NamedMix[]) {
  localStorage.setItem(LIBRARY, JSON.stringify(list))
}

export function readLocks(): Lock[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(LOCKS) ?? 'null')
    if (Array.isArray(raw)) return lockKeys.filter((key) => raw.includes(key))
  } catch { /* Default to preserving playback sound. */ }
  return ['sound']
}

export function saveLocks(locks: Lock[]) {
  localStorage.setItem(LOCKS, JSON.stringify(locks))
}

function pick<T extends string>(items: readonly T[], current: T) {
  const choices = items.filter((item) => item !== current)
  return choices[Math.floor(Math.random() * choices.length)]
}

function different<T extends string>(options: Record<T, string>, current: T) {
  return pick(Object.keys(options) as T[], current)
}

// Generate before updating React state. A locked group includes its intensity.
export function shuffleMix(current: Preferences, locks: readonly Lock[]): Preferences {
  const next = { ...current, strength: { ...current.strength } }
  if (!locks.includes('background')) next.background = pick(MODES.map((m) => m.id), current.background)
  if (!locks.includes('coating')) next.coating = different(COATINGS, current.coating)
  if (!locks.includes('visualizer')) {
    next.visualizer = different(VISUALIZERS, current.visualizer)
    if (next.visualizer === 'wave' && !current.wave.opacity) {
      next.wave = { ...current.wave, opacity: DEFAULT_WAVE.opacity }
    }
  }
  if (!locks.includes('lyrics')) {
    next.lyrics = different(LYRIC_STYLES, current.lyrics)
    next.detail = null
    if (next.lyricLevels) {
      const { lines, entrance, glow, strip } = next.lyricLevels
      next.lyricLevels = {
        ...next.lyricLevels,
        lines: lines || defaultLyricLevels.lines,
        entrance: entrance || defaultLyricLevels.entrance,
        glow: glow || defaultLyricLevels.glow,
        strip: strip || defaultLyricLevels.strip,
      }
    }
  }
  if (!locks.includes('sound')) next.sound = different(SOUNDS, current.sound)
  if (!locks.includes('arrangement')) next.arrangement = different(ARRANGEMENTS, current.arrangement)
  if (!locks.includes('colors')) {
    next.colors = different(COLOR_SETS, current.colors)
    const t = current.temperature
    next.temperature = different(TEMPERATURES, typeof t === 'number' ? (t < 0 ? 'cool' : 'warm') : t)
  }
  if (!locks.includes('finish')) {
    const amount = () => Math.round(Math.random() * 70)
    next.finish = { grain: amount(), leak: amount(), matte: amount(), vignette: 25 + amount() }
  }
  for (const key of ['background', 'coating', 'visualizer', 'lyrics', 'sound'] as const) {
    if (!locks.includes(key) && next.strength[key] === 0) next.strength[key] = 72
  }
  return next
}
