import { available, groupKeys } from '../config/runtime'
import { TEMPERATURES, lockKeys, type Lock } from '../config/mixOptions'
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
  for (const group of groupKeys) {
    if (locks.includes(group)) continue
    const choices = available(group, true).filter(row => row.id !== current[group])
    if (!choices.length) continue
    const row = choices[Math.floor(Math.random() * choices.length)]
    Object.assign(next, { [group]: row.id })
    if (group !== 'colors' && group !== 'arrangement') {
      next.strength[group] = row.power ?? (current.strength[group] || 72)
    }
    if (group === 'visualizer' && row.id === 'wave') {
      next.wave = { ...current.wave, opacity: row.power ?? (current.wave.opacity || DEFAULT_WAVE.opacity) }
    }
    if (group === 'colors') {
      const t = current.temperature
      next.temperature = different(TEMPERATURES, typeof t === 'number' ? (t < 0 ? 'cool' : 'warm') : t)
    }
    if (group !== 'lyrics') continue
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
  if (!locks.includes('finish')) {
    const amount = () => Math.round(Math.random() * 70)
    next.finish = { grain: amount(), leak: amount(), matte: amount(), vignette: 25 + amount() }
  }
  return next
}
