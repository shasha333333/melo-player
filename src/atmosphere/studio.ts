import type { ComponentType, ReactNode } from 'react'
import type { LyricDisplay, LyricsState } from '../lyrics/lyrics'
import type { LyricParts } from '../config/mixOptions'
import type { WaveSettings } from './preferences'
import type { Brush, Palette } from './painting'

export interface Signals {
  bass: number
  mid: number
  high: number
  level: number
  left: number
  right: number
  pan: number
  phase: number
  wave: Float32Array | null
}

export interface Frame extends Signals {
  /** Seconds on the media timeline. A discontinuity resets any integrator. */
  t: number
  dt: number
  progress: number
  jump: boolean
  playing: boolean
  synthetic: boolean
  impact: number
  chorus: number
  beat: number
  strength: number
  lyricIndex: number
  lyricAge: number
  lyricProgress: number
}

export interface Studio {
  ctx: Brush
  p: Palette
  /** Backing pixels per 1600×900 design unit, already applied to ctx. */
  scale: number
  low: boolean
  still: boolean
  cover: HTMLImageElement | null
  coverHost: HTMLElement | null
  title: string
}

export interface Renderer {
  draw(frame: Frame): void
  dispose(): void
}

export interface InlineStamp {
  offset: number
  age: number
}

export interface VerseProps {
  spans?: readonly import('../lyrics/alignment/contracts').Span[]
  entranceAmount?: number
  highlightTiming?: Pick<LyricParts, 'unit' | 'driver' | 'offsetMs'>
  stamps?: readonly InlineStamp[]
  display: LyricDisplay
  lyrics: LyricsState
  seconds: number
  duration: number
  reducedMotion: boolean
}

export interface SoundPath {
  dry: number
  /** A seek must discard the old convolution history or cue a free-running buffer. */
  resetOnSeek?: boolean
  dispose(): void
}

/** Buffers are immutable after generation. Their lifetime is the selected sound preset. */
export type SoundBuffer = (name: string, generate: () => AudioBuffer) => AudioBuffer

export type SoundFactory = (
  ctx: AudioContext, input: AudioNode, output: GainNode, positionSeconds: number,
  buffer?: SoundBuffer,
) => SoundPath

export interface ModeModule {
  /** Modes opt into extra inputs. The host never branches on an individual mode name. */
  readonly resources?: {
    readonly cover?: boolean
    readonly title?: boolean
    readonly stereo?: boolean
    readonly fps?: number
  }
  readonly defaults: Readonly<Record<string, number>>
  mapPalette(input: Palette): Palette
  create(studio: Studio): Renderer
}

export interface SoundModule {
  createSound: SoundFactory
  /** Only effects that are silent with a silent input may be prepared before playback. */
  readonly prepareSound?: boolean
}

export interface LyricModule {
  HeroVerse?: ComponentType<VerseProps>
  InlineVerse?: ComponentType<VerseProps & { children?: ReactNode }>
  NeighbourVerse?: ComponentType<VerseProps>
}

export interface EffectRenderer extends Renderer {
  setWaveSettings?(settings: WaveSettings): void
}

export interface EffectModule {
  createEffect(studio: Studio): EffectRenderer | null
  readonly resources?: { readonly stereo?: boolean }
}
