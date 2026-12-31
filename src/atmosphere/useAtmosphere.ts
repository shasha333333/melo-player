import { applyItem, available, config, reconcileMix, type Group, type Item } from '../config/runtime'
import { shortcutAction } from '../config/shortcuts'
import { FONT_STACKS, WEIGHTS } from './lyricFont'
import {
  useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useState, useSyncExternalStore,
  type CSSProperties,
} from 'react'
import type { LoadedSong } from '../session/MeloPlayerSession'
import type { Polarity } from '../theme/posterTheme'
import type { AtmosphereAudio } from './AtmosphereAudio'
import { backgroundName, type Finish, type Mode } from '../config/modes'
import { colorSet } from './colorSet'
import { readLocks, saveLocks, shuffleMix } from './mixLibrary'
import { allGroupsLocked, type Lock, type LyricParts } from '../config/mixOptions'
import { paletteFor } from './painting'
import { useDeferredPreference } from '../storage/useDeferredPreference'
import { editLyrics, lyricSettings, type LyricLevels, preset, rememberPreferences, restorePreferences, type Layer, type Option, type Preferences } from './preferences'
import { coatingRegistry, lyricRegistry, registry, soundRegistry, visualizerRegistry } from './registry'
import './atmosphere.css'

export interface AtmosphereControls {
  preferences: Preferences
  loading: boolean
  hasCover: boolean
  bypassed: boolean
  error: string | null
  applyPreset: (mode: Mode) => void
  applyMix: (value: Preferences) => void
  setLyrics: (patch: Partial<LyricParts>, levels?: Partial<LyricLevels>) => void
  locks: Lock[]
  toggleLock: (key: Lock) => void
  resetLocks: () => void
  shuffle: () => void
  select: <K extends Option>(layer: K, id: Preferences[K]) => void
  randomize: () => void
  setPercent: (layer: Layer | Finish, value: number) => void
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
  preview: { group: Group; row: Item } | null,
) {
  const [saved, update] = useState(() => reconcileMix(restorePreferences()))
  const [appliedConfig, setAppliedConfig] = useState(config)
  if (config !== appliedConfig) {
    setAppliedConfig(config)
    update(reconcileMix(saved))
  }
  const preferences = useMemo(() => preview ? applyItem(saved, preview.group, preview.row, true) : saved,
    [preview, saved])
  const { background, sound, strength, coating, visualizer, finish } = preferences
  const [locks, setLocks] = useState(readLocks)
  const [cue, setCue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const amount = strength.background / 100
  const soundAmount = strength.sound / 100
  useDeferredPreference(saved, rememberPreferences, [saved.background, saved.lyrics, saved.sound, saved.coating, saved.visualizer].join('/'))

  const applyMix = useCallback((value: Preferences) => {
    setError(null)
    update(reconcileMix(value))
  }, [])
  const applyPreset = useCallback((id: Mode) => applyMix(preset(id)), [applyMix])
  const changeLocks = useCallback((next: Lock[]) => {
    setLocks(next)
    try {
      saveLocks(next)
      setError(null)
    } catch {
      setError('无法保存随机锁定，本次仍有效。')
    }
  }, [])
  const toggleLock = useCallback((key: Lock) => {
    changeLocks(locks.includes(key) ? locks.filter((item) => item !== key) : [...locks, key])
  }, [changeLocks, locks])
  const resetLocks = useCallback(() => changeLocks(['sound']), [changeLocks])
  const shuffle = useCallback(() => {
    applyMix(shuffleMix(preferences, locks))
  }, [applyMix, preferences, locks])
  const setLyrics = useCallback((patch: Partial<LyricParts>, levels?: Partial<LyricLevels>) => {
    setError(null)
    update((current) => editLyrics(current, patch, levels))
  }, [])
  const select = useCallback(<K extends Option>(layer: K, id: Preferences[K]) => {
    setError(null)
    update((current) => reconcileMix({ ...current, [layer]: id }))
  }, [])
  const setPercent = useCallback((layer: Layer | Finish, value: number) => {
    if (!Number.isFinite(value)) return
    const next = Math.max(0, Math.min(100, Math.round(value)))
    update((current) => {
      const group = Object.hasOwn(current.finish, layer) ? 'finish' : 'strength'
      return { ...current, [group]: { ...current[group], [layer]: next } }
    })
  }, [])
  const randomize = useCallback(() => {
    if (locks.includes('background')) return background
    const choices = available('background', true).filter(row => row.id !== 'original' && row.id !== background)
    if (!choices.length) return background
    const choice = choices[Math.floor(Math.random() * choices.length)]
    const next = applyItem(preferences, 'background', choice)
    if (locks.includes('backgroundPower')) next.strength = preferences.strength
    applyMix(next)
    return choice.id
  }, [background, locks, applyMix, preferences])

  function failed(layer: Exclude<Layer, 'lyrics'>, message: string) {
    if (!preview) update((current) => ({ ...current, [layer]: 'original' }))
    setError(message)
    setCue(message)
  }

  function failedLyrics(patch: Partial<LyricParts>, message: string) {
    if (!preview) update((current) => editLyrics(current, patch))
    setError(message)
    setCue(message)
  }

  const scene = useLayer(registry, background === 'original' || !amount ? null : background,
    () => failed('background', '背景加载失败，已恢复原版背景。'), true)
  const { parts: chosen, levels } = useMemo(() => lyricSettings(preferences), [preferences])
  const parts: LyricParts = {
    ...chosen,
    texture: levels.texture > 0 ? chosen.texture : 'original',
    lines: !levels.lines && (chosen.lines === 'spring' || chosen.lines === 'orbit') ? 'original' : chosen.lines,
    entrance: levels.entrance ? chosen.entrance : 'still',
    glow: chosen.glow && levels.glow > 0,
    strip: chosen.strip && levels.strip > 0,
  }
  const spring = useLayer(lyricRegistry,
    parts.lines === 'spring' || parts.entrance === 'spring' ? 'spring' : null,
    () => failedLyrics({
      ...(parts.lines === 'spring' && { lines: 'original' }),
      ...(parts.entrance === 'spring' && { entrance: 'original' }),
    }, '景深或弹簧效果加载失败，已恢复对应默认项。'))
  const orbit = useLayer(lyricRegistry, parts.lines === 'orbit' ? 'orbit' : null,
    () => failedLyrics({ lines: 'original' }, '封面环绕加载失败，已恢复经典双行。'))
  const fade = useLayer(lyricRegistry, parts.entrance === 'cinema' ? 'cinema' : null,
    () => failedLyrics({ entrance: 'original' }, '淡入淡出加载失败，已恢复轻移。'))
  const glow = useLayer(lyricRegistry, parts.glow ? 'bloom' : null,
    () => failedLyrics({ glow: false }, '歌词高亮加载失败，已关闭高亮。'))
  const audioLayer = useLayer(soundRegistry, sound === 'original' || !soundAmount ? null : sound,
    () => failed('sound', '听感加载失败，已恢复原声。'))

  const lens = useLayer(coatingRegistry,
    coating === 'original' || !strength.coating || !song.cover ? null : coating,
    () => failed('coating', '封面效果加载失败，已恢复原图。'))
  const font = preferences.lyricFont
  const visualizerOpacity = visualizer === 'wave' ? preferences.wave.opacity : strength.visualizer
  const instrument = useLayer(visualizerRegistry,
    visualizer === 'original' || !visualizerOpacity ? null : visualizer,
    () => failed('visualizer', '可视化加载失败，已关闭仪表。'))
  const active = scene.active
  const definition = active?.definition
  const palette = useMemo(() => {
    const source = paletteFor(song.coverAnalysis, polarity, song.fileName)
    return colorSet(definition?.mapPalette(source) ?? source, preferences.colors, preferences.temperature)
  }, [definition, song.coverAnalysis, polarity, song.fileName, preferences.colors, preferences.temperature])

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
    const action = shortcutAction(event)
    if (action !== 'shuffle' && action !== 'nextBackground' && action !== 'previousBackground' &&
        action !== 'randomBackground' && action !== 'resetMix') return
    const checkbox = event.target instanceof HTMLInputElement && event.target.type === 'checkbox'
    if (checkbox ? event.code === 'Space' : event.target instanceof Element && event.target.closest(typingSelector)) return
    event.preventDefault()
    if (action === 'shuffle') {
      if (allGroupsLocked(locks)) setCue('已锁定全部项目')
      else {
        shuffle()
        setCue('已随机应用')
      }
      return
    }
    if (action === 'resetMix') {
      applyPreset('original')
      setCue('已还原全部视听设置')
      return
    }
    if (action === 'randomBackground' && locks.includes('background')) {
      setCue('背景已锁定，随机时保持不变')
      return
    }
    const rows = available('background')
    const index = rows.findIndex(row => row.id === background && row.power === strength.background)
    const start = index < 0 ? rows.findIndex(row => row.id === background && !row.power) : index
    const step = action === 'previousBackground' ? -1 : 1
    const row = rows[((start < 0 && step < 0 ? 0 : start) + step + rows.length) % rows.length]
    const id = action === 'randomBackground' ? randomize() : row.id
    if (action !== 'randomBackground') applyMix(applyItem(preferences, 'background', row))
    setCue((rows.find(item => item.id === id)?.name ?? backgroundName(background)) + (id !== 'original' && !amount ? ' · 0%' : ''))
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  const customColor = preferences.colors !== 'original' || preferences.temperature !== 'original'
  const style = useMemo(() => ({
    ...(customColor && {
      '--bg-center': palette.ground,
      '--bg-edge': `color-mix(in srgb, ${palette.ground} 83%, ${palette.main})`,
      '--ink-primary': palette.ink,
      '--ink-lyric': palette.ink,
      '--ink-secondary': `color-mix(in srgb, ${palette.ink} 78%, ${palette.ground})`,
      '--ink-lyric-prev': `color-mix(in srgb, ${palette.ink} 58%, transparent)`,
    }),
    '--coating-mix': strength.coating / 100,
    '--visualizer-mix': visualizerOpacity / 100,
    '--cover-depth': finish.coverDepth / 100,
    '--grain-mix': finish.grain / 100,
    '--vignette-mix': finish.vignette / 100,
    '--leak-mix': finish.leak / 100,
    '--matte-mix': finish.matte / 100,
    '--atmo-mix': amount,
    '--lyric-font': FONT_STACKS[font.family],
    '--lyric-weight': WEIGHTS[font.weight],
    '--lyric-scale': font.size / 100,
    '--lyric-spacing': `${font.spacing / 100}em`,
    '--lyric-lines': levels.lines / 100,
    '--lyric-entrance': levels.entrance / 100,
    '--lyric-glow': levels.glow / 100,
    '--lyric-highlight': preferences.highlightColor ?? undefined,
    '--lyric-strip': levels.strip + '%',
    '--lyric-texture': levels.texture / 100,
    '--atmo-main': palette.main,
    '--atmo-accent': palette.accent,
    '--atmo-shade': palette.shade,
    '--atmo-light': palette.light,
    '--atmo-ink': palette.ink,
    '--atmo-ground': palette.ground,
  }) as CSSProperties, [amount, strength, finish, palette, customColor, levels, visualizerOpacity, font, preferences.highlightColor])

  const loading = scene.loading || audioLayer.loading || lens.loading || instrument.loading ||
    spring.loading || orbit.loading || fade.loading || glow.loading
  const bypassed = !!effect && soundBypassed
  const hasCover = !!song.cover
  const controls = useMemo<AtmosphereControls>(() => ({
    preferences, hasCover, applyPreset, applyMix, setLyrics, locks, toggleLock, resetLocks, shuffle,
    select, setPercent, randomize, error, loading, bypassed,
  }), [preferences, hasCover, applyPreset, applyMix, setLyrics, locks, toggleLock, resetLocks, shuffle,
    select, setPercent, randomize, error, loading, bypassed])
  const effects = {
    waveSettings: visualizer === 'wave' ? preferences.wave : undefined,
    coating: lens.active?.definition ?? null,
    // A full-size VU background already draws this exact pair of meters.
    visualizer: instrument.active?.id === active?.id ? null : instrument.active?.definition ?? null,
  }
  return {
    active, style, palette, controls, cue, amount, effects, parts, entranceAmount: levels.entrance / 100,
    HeroVerse: orbit.active?.definition.HeroVerse,
    NeighbourVerse: parts.lines === 'spring' ? spring.active?.definition.NeighbourVerse : undefined,
    Entrance: parts.entrance === 'spring'
      ? spring.active?.definition.InlineVerse : fade.active?.definition.InlineVerse,
    Highlight: glow.active?.definition.InlineVerse,
    visualizer: instrument.active?.id, finish,
  }
}
