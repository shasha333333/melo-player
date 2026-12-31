import { available, groupKeys } from '../config/runtime'
import { TEMPERATURES, groupLocked, lockKeys, lockDetails, type Lock } from '../config/mixOptions'
import { DEFAULT_WAVE, defaultLyricLevels, editLyrics, finishes, lyricSettings, type Preferences } from './preferences'

const LOCKS = 'melo.shuffle-locks.v1'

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

const powerLocks = {
  background: 'backgroundPower', coating: 'coatingPower', sound: 'soundPower',
  visualizer: 'visualizerPower', lyrics: 'lyricPower',
} as const

function preserveLyrics(current: Preferences, next: Preferences, locks: readonly Lock[]) {
  if (!lockDetails.lyrics.some(key => locks.includes(key))) return next
  const { parts, levels } = lyricSettings(current)
  const patch = {
    ...(locks.includes('lines') && { lines: parts.lines }),
    ...(locks.includes('entrance') && { entrance: parts.entrance }),
    ...(locks.includes('glow') && { glow: parts.glow, highlight: parts.highlight }),
    ...(locks.includes('unit') && { unit: parts.unit }),
    ...(locks.includes('texture') && { texture: parts.texture }),
    ...(locks.includes('strip') && { strip: parts.strip, backdrop: parts.backdrop }),
    ...(locks.includes('driver') && { driver: parts.driver }),
    ...(locks.includes('offsetMs') && { offsetMs: parts.offsetMs }),
  }
  const amounts = locks.includes('lyricPower') ? levels : {
    ...(locks.includes('lines') && { lines: levels.lines }),
    ...(locks.includes('entrance') && { entrance: levels.entrance }),
    ...(locks.includes('glow') && { glow: levels.glow }),
    ...(locks.includes('texture') && { texture: levels.texture }),
    ...(locks.includes('strip') && { strip: levels.strip }),
  }
  const merged = editLyrics(next, patch, amounts)
  if (locks.includes('lyricPower')) {
    merged.strength.lyrics = current.strength.lyrics
    // Preserve legacy intensity without losing the individual levels of a custom mix.
    if (current.lyricLevels) merged.lyricLevels = { ...current.lyricLevels }
    else delete merged.lyricLevels
  }
  return merged
}

// A group lock includes its strengths. Individual locks also preserve zero values.
export function shuffleMix(current: Preferences, locks: readonly Lock[]): Preferences {
  let next = { ...current, strength: { ...current.strength } }
  for (const group of groupKeys) {
    if (groupLocked(locks, group)) continue
    const choices = available(group, true).filter(row => row.id !== current[group])
    if (!choices.length) continue
    const row = choices[Math.floor(Math.random() * choices.length)]
    if (group === 'colors') {
      if (!locks.includes('palette')) next.colors = row.id as Preferences['colors']
      if (!locks.includes('temperature')) {
        const t = current.temperature
        next.temperature = different(TEMPERATURES, typeof t === 'number' ? (t < 0 ? 'cool' : 'warm') : t)
      }
      continue
    }
    Object.assign(next, { [group]: row.id })
    if (group !== 'arrangement' && !locks.includes(powerLocks[group])) {
      next.strength[group] = row.power ?? (current.strength[group] || 72)
    }
    if (group === 'visualizer' && row.id === 'wave' && !locks.includes('waveOpacity')) {
      next.wave = { ...current.wave, opacity: row.power ?? (current.wave.opacity || DEFAULT_WAVE.opacity) }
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
    next = preserveLyrics(current, next, locks)
  }
  if (!groupLocked(locks, 'finish')) {
    next.finish = { ...current.finish }
    for (const key of finishes) {
      if (!locks.includes(key)) next.finish[key] = (key === 'vignette' ? 25 : 0) + Math.round(Math.random() * 70)
    }
  }
  return next
}
