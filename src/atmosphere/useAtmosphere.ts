import {
  useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useState, useSyncExternalStore,
  type CSSProperties,
} from 'react'
import type { LoadedSong } from '../session/MeloPlayerSession'
import type { Polarity } from '../theme/posterTheme'
import type { AtmosphereAudio } from './AtmosphereAudio'
import { backgroundName, MODES, type Mode } from './modes'
import { paletteFor } from './painting'
import { useDeferredPreference } from '../storage/useDeferredPreference'
import { preset, rememberPreferences, restorePreferences, type Layer, type Preferences } from './preferences'
import { lyricRegistry, registry, soundRegistry } from './registry'
import './atmosphere.css'

export interface AtmosphereControls {
  preferences: Preferences
  loading: boolean
  bypassed: boolean
  error: string | null
  applyPreset: (mode: Mode) => void
  select: <K extends Layer>(layer: K, id: Preferences[K]) => void
  randomize: () => void
  setPercent: (layer: Layer, value: number) => void
}

// Only the background keeps its last frame during import. Sound and lyrics
// bypass immediately, including when an old import completes out of order.
function useLayer<Id extends string, Definition>(
  modules: Record<Id, () => Promise<Definition>>,
  requested: Id | null,
  onFailure: () => void,
  retainPrevious = false,
) {
  const [loaded, setLoaded] = useState<{ id: Id; definition: Definition } | null>(null)
  const fail = useEffectEvent(onFailure)
  if (!requested && loaded) setLoaded(null)
  useLayoutEffect(() => {
    if (!requested || loaded?.id === requested) return
    let live = true
    void modules[requested]().then((definition) => {
      if (live) setLoaded({ id: requested, definition })
    }, () => {
      if (live) fail()
    })
    return () => { live = false }
  }, [modules, requested, loaded])
  const loading = requested !== null && loaded?.id !== requested
  return { active: requested && (!loading || retainPrevious) ? loaded : null, loading }
}

export function useAtmosphere(
  song: LoadedSong,
  polarity: Polarity,
  audio: AtmosphereAudio,
  locked: boolean,
  typingSelector: string,
) {
  const [preferences, update] = useState(restorePreferences)
  const { background, lyrics, sound, strength } = preferences
  const [cue, setCue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const amount = strength.background / 100
  const soundAmount = strength.sound / 100
  useDeferredPreference(preferences, rememberPreferences, [background, lyrics, sound].join('/'))

  const applyPreset = useCallback((id: Mode) => {
    setError(null)
    update(preset(id))
  }, [])
  const select = useCallback(<K extends Layer>(layer: K, id: Preferences[K]) => {
    setError(null)
    update((current) => current[layer] === id ? current : { ...current, [layer]: id })
  }, [])
  const setPercent = useCallback((layer: Layer, value: number) => {
    if (!Number.isFinite(value)) return
    const next = Math.max(0, Math.min(100, Math.round(value)))
    update((current) => current.strength[layer] === next ? current : {
      ...current, strength: { ...current.strength, [layer]: next },
    })
  }, [])
  const randomize = useCallback(() => {
    const choices = MODES.filter((entry) => entry.id !== 'original' && entry.id !== background)
    const choice = choices[Math.floor(Math.random() * choices.length)]
    select('background', choice.id)
    return choice.id
  }, [background, select])

  function failed(layer: Layer, message: string) {
    update((current) => ({ ...current, [layer]: 'original' }))
    setError(message)
    setCue(message)
  }
  const scene = useLayer(registry, background === 'original' || !amount ? null : background,
    () => failed('background', '背景加载失败，已恢复原版背景。'), true)
  const verse = useLayer(lyricRegistry, lyrics === 'original' || !strength.lyrics ? null : lyrics,
    () => failed('lyrics', '歌词样式加载失败，已恢复原版歌词。'))
  const audioLayer = useLayer(soundRegistry, sound === 'original' || !soundAmount ? null : sound,
    () => failed('sound', '听感加载失败，已恢复原声。'))

  const active = scene.active
  const definition = active?.definition
  const palette = useMemo(() => {
    const source = paletteFor(song.coverAnalysis, polarity, song.fileName)
    return definition?.mapPalette(source) ?? source
  }, [definition, song.coverAnalysis, polarity, song.fileName])

  const soundBypassed = useSyncExternalStore(audio.subscribe, audio.isBypassed)
  const effect = audioLayer.active?.definition.createSound ?? null
  const prepare = !!audioLayer.active?.definition.prepareSound
  const status = song.playback.status
  useLayoutEffect(() => {
    audio.setSound(effect, soundAmount, status === 'playing', prepare)
  }, [audio, effect, soundAmount, status, prepare, song.fileName])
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
    if (key === '0') {
      applyPreset('original')
      setCue('已恢复原版画面、歌词和原声')
      return
    }
    const index = MODES.findIndex((option) => option.id === background)
    const step = event.shiftKey ? -1 : 1
    const id = key === 'n' ? randomize() : MODES[(index + step + MODES.length) % MODES.length].id
    if (key !== 'n') select('background', id)
    setCue(backgroundName(id) + (id !== 'original' && !amount ? ' · 0%' : ''))
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  const style = useMemo(() => active || verse.active ? {
    '--atmo-mix': amount,
    '--lyric-mix': strength.lyrics / 100,
    '--atmo-main': palette.main,
    '--atmo-accent': palette.accent,
    '--atmo-shade': palette.shade,
    '--atmo-light': palette.light,
    '--atmo-ink': palette.ink,
    '--atmo-ground': palette.ground,
  } as CSSProperties : undefined, [active, verse.active, amount, strength.lyrics, palette])

  const loading = scene.loading || verse.loading || audioLayer.loading
  const bypassed = !!effect && soundBypassed
  const controls = useMemo<AtmosphereControls>(() => ({
    preferences, applyPreset, select, setPercent, randomize, error, loading, bypassed,
  }), [preferences, applyPreset, select, setPercent, randomize, error, loading, bypassed])
  return { active, verse: verse.active, style, palette, controls, cue, amount }
}
