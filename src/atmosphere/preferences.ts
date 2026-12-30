import { MODES, type Mode } from './modes'

const KEY = 'melo.atmosphere'
const VERSION = 1

export interface Preferences {
  mode: Mode
  percent: number
}
const baseline: Preferences = { mode: 'original', percent: 72 }

export function restorePreferences(): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    const mode = MODES.find((entry) => entry.id === value?.mode)
    if (value?.version !== VERSION || !mode || !Number.isFinite(value.percent)) return baseline
    return { mode: mode.id, percent: Math.max(0, Math.min(100, Math.round(value.percent))) }
  } catch {
    return baseline
  }
}

export function rememberPreferences(value: Preferences) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: VERSION, mode: value.mode, percent: value.percent }))
  } catch {
    // The active selection continues to work in storage-restricted browsing contexts.
  }
}
