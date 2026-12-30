import {
  useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useState,
  type CSSProperties,
} from 'react'
import type { LoadedSong } from '../session/MeloPlayerSession'
import type { Polarity } from '../theme/posterTheme'
import type { AtmosphereAudio } from './AtmosphereAudio'
import { MODES, type Mode, type Scene } from './modes'
import { paletteFor } from './painting'
import { useDeferredPreference } from '../storage/useDeferredPreference'
import { rememberPreferences, restorePreferences } from './preferences'
import { registry } from './registry'
import type { ModeModule } from './studio'
import './atmosphere.css'

export interface AtmosphereControls {
  sound: 'linked' | 'bypassed' | null
  loading: boolean
  error: string | null
  mode: Mode
  percent: number
  select: (mode: Mode) => void
  randomize: () => void
  setPercent: (value: number) => void
}

interface MountedMode {
  id: Scene
  definition: ModeModule
}

export function useAtmosphere(
  song: LoadedSong,
  polarity: Polarity,
  audio: AtmosphereAudio,
  locked: boolean,
  typingSelector: string,
) {
  const [preferences, update] = useState(restorePreferences)
  const { mode, percent } = preferences
  const [mounted, setMounted] = useState<MountedMode | null>(null)
  const [cue, setCue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const amount = percent / 100
  const requested = mode === 'original' || percent === 0 ? null : mode
  // Keep the last print visible until the next module is available. 0 bypasses synchronously.
  const active = requested ? mounted : null
  const definition = active?.definition
  const palette = useMemo(() => {
    const source = paletteFor(song.coverAnalysis, polarity, song.fileName)
    return definition?.mapPalette(source) ?? source
  }, [definition, song.coverAnalysis, polarity, song.fileName])

  const select = useCallback((mode: Mode) => {
    setError(null)
    update((current) => current.mode === mode ? current : { ...current, mode })
  }, [])
  const setPercent = useCallback((percent: number) => {
    if (!Number.isFinite(percent)) return
    const next = Math.max(0, Math.min(100, Math.round(percent)))
    update((current) => current.percent === next ? current : { ...current, percent: next })
  }, [])
  const randomMode = useCallback(() => {
    const choices = MODES.filter((entry) => entry.id !== 'original' && entry.id !== mode)
    return choices[Math.floor(Math.random() * choices.length)]
  }, [mode])

  useDeferredPreference(preferences, rememberPreferences, mode)

  // Invalidate a pending import during commit, before a late promise can replace a newer choice.
  useLayoutEffect(() => {
    if (!requested) {
      if (mounted) setMounted(null)
      return
    }
    if (mounted?.id === requested) return
    let live = true
    void registry[requested]().then((definition) => {
      if (live) setMounted({ id: requested, definition })
    }, () => {
      if (!live) return
      select('original')
      const message = '模式未能载入，已恢复原版。'
      setError(message)
      setCue(message)
    })
    return () => { live = false }
  }, [requested, mounted, select])

  const [soundAvailable, setSoundAvailable] = useState(true)
  const effect = requested === active?.id ? definition?.createSound ?? null : null
  const prepare = !!definition?.prepareSound
  const status = song.playback.status
  useLayoutEffect(() => {
    const connected = audio.setSound(effect, amount, status === 'playing', prepare)
    setSoundAvailable(connected)
  }, [audio, effect, amount, status, prepare, song.fileName])
  useLayoutEffect(() => () => { audio.setSound(null, 0) }, [audio])

  useEffect(() => {
    if (!cue) return
    const timer = window.setTimeout(() => setCue(''), 1450)
    return () => window.clearTimeout(timer)
  }, [cue])

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (locked || event.defaultPrevented || event.isComposing || event.repeat ||
        event.ctrlKey || event.altKey || event.metaKey) return
    const key = event.key.toLowerCase()
    if (key !== 'm' && key !== 'n' && key !== '0') return
    if (event.target instanceof Element && event.target.closest(typingSelector)) return
    if (event.shiftKey && key !== 'm') return
    event.preventDefault()
    const index = MODES.findIndex((option) => option.id === mode)
    const step = event.shiftKey ? -1 : 1
    const choice = key === '0' ? MODES[0] : key === 'n' ? randomMode() :
      MODES[(index + step + MODES.length) % MODES.length]
    select(choice.id)
    setCue(choice.id !== 'original' && percent === 0 ? choice.name + ' · 0%' : choice.name)
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  const style = useMemo(() => active ? {
    '--atmo-mix': amount,
    '--atmo-main': palette.main,
    '--atmo-accent': palette.accent,
    '--atmo-shade': palette.shade,
    '--atmo-light': palette.light,
    '--atmo-ink': palette.ink,
    '--atmo-ground': palette.ground,
  } as CSSProperties : undefined, [active, amount, palette])

  const controls = useMemo<AtmosphereControls>(() => ({
    mode, percent, select, setPercent, error,
    loading: requested !== null && requested !== active?.id,
    sound: effect ? (soundAvailable ? 'linked' : 'bypassed') : null,
    randomize: () => select(randomMode().id),
  }), [mode, percent, select, setPercent, randomMode, soundAvailable, effect, error, requested, active?.id])
  return { active, style, palette, controls, cue, amount }
}
