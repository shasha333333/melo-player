import type {
  AudioEngine,
  AudioEngineEvent,
  AudioTagSnapshot,
  CoverAnalysis,
  CoverAnalyzer,
  CoverArtwork,
  CoverFileReadResult,
  CoverFileReader,
  AudioFileSource,
  AudioDirectoryLister,
  AudioDirectoryListing,
  InspectedAudio,
  LyricsFileReadResult,
  LyricsFileReader,
  LyricsSidecarStorage,
  MediaInspector,
  ReducedMotionPreference,
  AppearanceStorage,
} from './ports'
import { resolveGhostLine, type GhostLineFrame } from '../motion/ghostLine'
import {
  getLyricsTextProblem,
  MISSING_LYRICS,
  parseLyrics,
  resolveLyricDisplay,
  type LyricDisplay,
  type LyricsState,
} from '../lyrics/lyrics'
import {
  DEFAULT_POSTER_MOTION,
  resolveMotionFrame,
  withMotionLayerEnabled,
  withMotionLevel,
  type MotionLayerId,
  type MotionSliderKey,
  type PosterMotionFrame,
  type PosterMotionSettings,
} from '../motion/posterMotion'
import {
  DEFAULT_POSTER_LAYOUT,
  withLayoutVisibility,
  type LayoutToggleKey,
  type PosterLayoutSettings,
} from '../layout/posterLayout'
import { resolveTheme, type ResolvedTheme, type ThemeStrategy } from '../theme/posterTheme'
import {
  createDirectorySongQueue,
  createSingleSongQueue,
  EMPTY_SONG_QUEUE,
  nextQueueIndexAfterEnd,
  type SongQueueState,
} from '../queue/songQueue'

export type SessionScreen = 'start' | 'poster'
export type PlaybackStatus = 'ready' | 'playing' | 'paused' | 'ended' | 'error'

export interface TrackInfo {
  readonly title: string
  readonly artist?: string
  readonly album?: string
  readonly year?: string
  readonly subtitle?: string
  readonly serial?: string
}

export type TrackInfoField = 'title' | 'artist' | 'album' | 'year' | 'subtitle' | 'serial'

export interface PosterCopy {
  readonly title: string
  readonly artist?: string
  readonly year?: string
  readonly subtitle?: string
  readonly serial?: string
}

export interface PlaybackState {
  readonly status: PlaybackStatus
  readonly positionSeconds: number
  readonly durationSeconds: number
}

export interface LoadedSong {
  readonly fileName: string
  readonly trackInfo: TrackInfo
  readonly poster: PosterCopy
  readonly playback: PlaybackState
  readonly cover: CoverArtwork | null
  /** True when an embedded cover exists but its colours could not be sampled. */
  readonly coverColorUnavailable: boolean
}

export interface MeloPlayerSessionState {
  readonly screen: SessionScreen
  readonly loadingFileName: string | null
  readonly errorMessage: string | null
  readonly song: LoadedSong | null
  readonly queue: SongQueueState
  readonly theme: ResolvedTheme
  readonly motion: PosterMotionSettings
  readonly layout: PosterLayoutSettings
  readonly presets: readonly Preset[]
  readonly workingAppearance: PresetDraft
  readonly associatedPresetId: string | null
  readonly presetNotice: string | null
  readonly presetError: string | null
  readonly energy: number
  readonly reducedMotion: boolean
  readonly motionFrame: PosterMotionFrame
  readonly ghostLineFrame: GhostLineFrame
  readonly lyrics: LyricsState
  readonly lyricDisplay: LyricDisplay
  readonly lyricsError: string | null
  readonly coverError: string | null
}

export interface PresetDraft {
  readonly theme: { readonly strategy: ThemeStrategy }
  readonly layout: PosterLayoutSettings
  readonly motion: PosterMotionSettings
}

export interface Preset extends PresetDraft {
  readonly id: string
  readonly name: string
  readonly builtIn: boolean
}

export interface MeloPlayerSessionPorts {
  readonly mediaInspector: MediaInspector
  readonly audioEngine: AudioEngine
  readonly coverAnalyzer: CoverAnalyzer
  readonly coverFileReader?: CoverFileReader
  readonly reducedMotion: ReducedMotionPreference
  readonly lyricsFileReader: LyricsFileReader
  readonly lyricsSidecar?: LyricsSidecarStorage
  readonly audioDirectory?: AudioDirectoryLister
  readonly appearanceStorage?: AppearanceStorage
}

const INITIAL_THEME = resolveTheme('follow-cover', null)

const BUILTIN_DEFAULT_PRESET: Preset = {
  id: 'builtin-default',
  name: '内置默认',
  builtIn: true,
  theme: { strategy: 'follow-cover' },
  layout: DEFAULT_POSTER_LAYOUT,
  motion: DEFAULT_POSTER_MOTION,
}

function clonePresetDraft(
  themeStrategy: ThemeStrategy,
  layout: PosterLayoutSettings,
  motion: PosterMotionSettings,
): PresetDraft {
  return {
    theme: { strategy: themeStrategy },
    layout: { ...layout },
    motion: {
      windowShadow: { ...motion.windowShadow },
      coverShadowBreath: { ...motion.coverShadowBreath },
      paperGrain: { ...motion.paperGrain },
      embossedSheen: { ...motion.embossedSheen },
    },
  }
}

function presetDraftFromPreset(preset: Preset): PresetDraft {
  return clonePresetDraft(preset.theme.strategy, preset.layout, preset.motion)
}

function samePresetName(left: string, right: string): boolean {
  return left.trim() === right.trim()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function isPresetDraft(value: unknown): value is PresetDraft {
  if (
    !isRecord(value) ||
    !isRecord(value.theme) ||
    !isRecord(value.layout) ||
    !isRecord(value.motion)
  ) {
    return false
  }

  const theme = value.theme
  if (
    theme.strategy !== 'follow-cover' &&
    theme.strategy !== 'light-paper' &&
    theme.strategy !== 'dark-gallery'
  ) {
    return false
  }

  const layout = value.layout
  if (
    typeof layout.showTopMeta !== 'boolean' ||
    typeof layout.showSubtitle !== 'boolean' ||
    typeof layout.showLyrics !== 'boolean' ||
    typeof layout.showGhostLine !== 'boolean'
  ) {
    return false
  }

  const motion = value.motion
  if (
    !isRecord(motion.windowShadow) ||
    !isRecord(motion.coverShadowBreath) ||
    !isRecord(motion.paperGrain) ||
    !isRecord(motion.embossedSheen)
  ) {
    return false
  }
  const windowShadow = motion.windowShadow
  const coverShadowBreath = motion.coverShadowBreath
  const paperGrain = motion.paperGrain
  const embossedSheen = motion.embossedSheen

  return (
    typeof windowShadow.enabled === 'boolean' &&
    isFiniteInRange(windowShadow.opacity, 0.02, 0.26) &&
    typeof windowShadow.cycleSeconds === 'number' &&
    Number.isFinite(windowShadow.cycleSeconds) &&
    windowShadow.cycleSeconds > 0 &&
    typeof coverShadowBreath.enabled === 'boolean' &&
    isFiniteInRange(coverShadowBreath.amplitude, 0.2, 1.8) &&
    typeof coverShadowBreath.cycleSeconds === 'number' &&
    Number.isFinite(coverShadowBreath.cycleSeconds) &&
    coverShadowBreath.cycleSeconds > 0 &&
    typeof paperGrain.enabled === 'boolean' &&
    typeof paperGrain.fps === 'number' &&
    Number.isFinite(paperGrain.fps) &&
    paperGrain.fps > 0 &&
    isFiniteInRange(paperGrain.opacity, 0.01, 0.14) &&
    typeof embossedSheen.enabled === 'boolean' &&
    typeof embossedSheen.periodSeconds === 'number' &&
    Number.isFinite(embossedSheen.periodSeconds) &&
    embossedSheen.periodSeconds > 0 &&
    typeof embossedSheen.durationSeconds === 'number' &&
    Number.isFinite(embossedSheen.durationSeconds) &&
    embossedSheen.durationSeconds > 0 &&
    isFiniteInRange(embossedSheen.opacity, 0, 1)
  )
}

function cloneValidatedDraft(value: PresetDraft): PresetDraft {
  return {
    theme: { strategy: value.theme.strategy },
    layout: { ...value.layout },
    motion: {
      windowShadow: { ...value.motion.windowShadow },
      coverShadowBreath: { ...value.motion.coverShadowBreath },
      paperGrain: { ...value.motion.paperGrain },
      embossedSheen: { ...value.motion.embossedSheen },
    },
  }
}

type MeloPlayerSessionStateInput = Omit<
  MeloPlayerSessionState,
  'motionFrame' | 'ghostLineFrame' | 'lyricDisplay'
>

const INITIAL_STATE_INPUT: MeloPlayerSessionStateInput = {
  screen: 'start',
  loadingFileName: null,
  errorMessage: null,
  song: null,
  queue: EMPTY_SONG_QUEUE,
  theme: INITIAL_THEME,
  motion: DEFAULT_POSTER_MOTION,
  layout: DEFAULT_POSTER_LAYOUT,
  presets: [BUILTIN_DEFAULT_PRESET],
  workingAppearance: clonePresetDraft('follow-cover', DEFAULT_POSTER_LAYOUT, DEFAULT_POSTER_MOTION),
  associatedPresetId: BUILTIN_DEFAULT_PRESET.id,
  presetNotice: null,
  presetError: null,
  energy: 0,
  reducedMotion: false,
  lyrics: MISSING_LYRICS,
  lyricsError: null,
  coverError: null,
}

function resolveSessionState(next: MeloPlayerSessionStateInput): MeloPlayerSessionState {
  const timeSeconds = next.song?.playback.positionSeconds ?? 0
  return {
    ...next,
    motionFrame: resolveMotionFrame(next.motion, {
      timeSeconds,
      energy: next.energy,
      polarity: next.theme.polarity,
      shadowRgb: next.theme.tokens['--shadow-rgb'],
      reducedMotion: next.reducedMotion,
    }),
    ghostLineFrame: resolveGhostLine({
      visible: next.layout.showGhostLine,
      timeSeconds,
      energy: next.energy,
      reducedMotion: next.reducedMotion,
    }),
    lyricDisplay: resolveLyricDisplay(next.lyrics, timeSeconds),
  }
}

function cleanTag(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined
  }

  const normalized = value.trim()
  return normalized.length > 0 ? normalized : undefined
}

function titleFromFileName(fileName: string): string {
  const trimmed = fileName.trim()
  const extensionDot = trimmed.lastIndexOf('.')
  const withoutExtension = extensionDot > 0 ? trimmed.slice(0, extensionDot).trim() : trimmed
  return withoutExtension.length > 0 ? withoutExtension : trimmed
}

function createTrackInfo(fileName: string, tags: AudioTagSnapshot): TrackInfo {
  const title = cleanTag(tags.title) ?? titleFromFileName(fileName)
  const artist = cleanTag(tags.artist)
  const album = cleanTag(tags.album)
  const year = cleanTag(tags.year)

  return {
    title,
    ...(artist === undefined ? {} : { artist }),
    ...(album === undefined ? {} : { album }),
    ...(year === undefined ? {} : { year }),
  }
}

function createPosterCopy(trackInfo: TrackInfo): PosterCopy {
  const artist = cleanTag(trackInfo.artist)
  const year = cleanTag(trackInfo.year)
  const subtitle = cleanTag(trackInfo.subtitle) ?? cleanTag(trackInfo.album)
  const serial = cleanTag(trackInfo.serial)

  return {
    title: trackInfo.title,
    ...(artist === undefined ? {} : { artist }),
    ...(year === undefined ? {} : { year }),
    ...(subtitle === undefined ? {} : { subtitle }),
    ...(serial === undefined ? {} : { serial }),
  }
}

/**
 * Rebuild the editable song text after one field changed. Whitespace-only
 * input is missing text, so optional fields drop out instead of keeping an
 * empty string. A missing title falls back to the filename, never to the
 * original title tag of a song the user has already edited.
 */
function editTrackInfo(
  previous: TrackInfo,
  field: TrackInfoField,
  rawValue: string,
  fileName: string,
): TrackInfo | null {
  const title =
    field === 'title' ? (cleanTag(rawValue) ?? titleFromFileName(fileName)) : previous.title
  const artist = cleanTag(field === 'artist' ? rawValue : previous.artist)
  const album = cleanTag(field === 'album' ? rawValue : previous.album)
  const year = cleanTag(field === 'year' ? rawValue : previous.year)
  const subtitle = cleanTag(field === 'subtitle' ? rawValue : previous.subtitle)
  const serial = cleanTag(field === 'serial' ? rawValue : previous.serial)

  const next: TrackInfo = {
    title,
    ...(artist === undefined ? {} : { artist }),
    ...(album === undefined ? {} : { album }),
    ...(year === undefined ? {} : { year }),
    ...(subtitle === undefined ? {} : { subtitle }),
    ...(serial === undefined ? {} : { serial }),
  }
  const fields: readonly TrackInfoField[] = [
    'title',
    'artist',
    'album',
    'year',
    'subtitle',
    'serial',
  ]
  return fields.some((key) => next[key] !== previous[key]) ? next : null
}

function clampPosition(seconds: number, durationSeconds: number): number {
  if (!Number.isFinite(seconds)) {
    return 0
  }

  return Math.min(Math.max(seconds, 0), durationSeconds)
}

function isValidDuration(seconds: number): boolean {
  return Number.isFinite(seconds) && seconds > 0
}

interface ResolvedSongFile {
  readonly trackInfo: TrackInfo
  readonly cover: CoverArtwork | null
  readonly coverAnalysis: CoverAnalysis | null
  readonly coverColorUnavailable: boolean
  readonly durationSeconds: number
  readonly lyrics: LyricsState
}

type ResolveSongFileResult =
  | { readonly kind: 'resolved'; readonly value: ResolvedSongFile }
  | { readonly kind: 'stale' }
  | { readonly kind: 'inspection-failed' }
  | { readonly kind: 'audio-failed' }

export class MeloPlayerSession {
  private state: MeloPlayerSessionState
  private readonly listeners = new Set<() => void>()
  private latestSelection = 0
  private playbackEpoch = 0
  private lyricsEpoch = 0
  private coverEpoch = 0
  private lyricsSidecarWriteQueue: Promise<void> = Promise.resolve()
  private audioFileSource: AudioFileSource = 'file-picker'
  private sourceFile: File | null = null
  private currentCoverTone: CoverAnalysis | null = null
  private queueFiles: readonly File[] = []
  private pendingQueueAutoplay = false
  private recordingActive = false

  constructor(private readonly ports: MeloPlayerSessionPorts) {
    let initialInput: MeloPlayerSessionStateInput = {
      ...INITIAL_STATE_INPUT,
      reducedMotion: this.ports.reducedMotion.prefersReducedMotion(),
    }
    if (this.ports.appearanceStorage !== undefined) {
      const loaded = this.restoreAppearanceStorage(initialInput)
      initialInput = loaded.initialInput
      if (loaded.message !== null) {
        initialInput = {
          ...initialInput,
          presetNotice: null,
          presetError: loaded.message,
        }
      }
    }
    this.state = resolveSessionState(initialInput)
    this.ports.audioEngine.subscribe((event) => {
      this.handleAudioEngineEvent(event)
    })
    this.ports.reducedMotion.subscribe(() => {
      this.refreshReducedMotion()
    })
  }

  readonly getSnapshot = (): MeloPlayerSessionState => this.state

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async selectAudioFile(file: File, source: AudioFileSource = 'file-picker'): Promise<void> {
    const selection = ++this.latestSelection
    this.audioFileSource = source
    ++this.playbackEpoch
    ++this.lyricsEpoch
    ++this.coverEpoch
    this.sourceFile = null
    this.currentCoverTone = null
    this.queueFiles = []
    this.pendingQueueAutoplay = false
    this.setState({
      ...this.state,
      screen: 'start',
      loadingFileName: file.name,
      errorMessage: null,
      song: null,
      queue: EMPTY_SONG_QUEUE,
      theme: resolveTheme(this.state.theme.strategy, null),
      motion: this.state.motion,
      layout: this.state.layout,
      energy: 0,
      reducedMotion: this.state.reducedMotion,
      lyrics: MISSING_LYRICS,
      lyricsError: null,
      coverError: null,
    })
    this.ports.audioEngine.unload()

    const resolved = await this.resolveSongFile(file, selection, source)
    if (resolved.kind === 'stale') {
      return
    }
    if (resolved.kind !== 'resolved') {
      if (resolved.kind === 'audio-failed') {
        this.ports.audioEngine.unload()
      }
      this.showSelectionError(file.name)
      return
    }

    const value = resolved.value
    let queue = createSingleSongQueue(file.name)
    let queueFiles: readonly File[] = [file]
    if (source === 'directory' && this.ports.audioDirectory !== undefined) {
      let listing: AudioDirectoryListing
      try {
        listing = await this.ports.audioDirectory.listAudioFiles()
      } catch {
        listing = { ok: false }
      }
      if (selection !== this.latestSelection) {
        return
      }
      if (listing.ok) {
        const currentIndex = listing.files.findIndex((candidate) => candidate.name === file.name)
        if (currentIndex >= 0) {
          queue = createDirectorySongQueue(
            listing.files.map((candidate) => candidate.name),
            currentIndex,
          )
          queueFiles = listing.files
        } else {
          queue = createSingleSongQueue(file.name, '音乐文件夹已变化，仅显示当前歌曲。')
        }
      } else {
        queue = createSingleSongQueue(file.name, '无法读取音乐文件夹，仅显示当前歌曲。')
      }
    }
    if (selection !== this.latestSelection) {
      return
    }

    this.queueFiles = queueFiles
    this.sourceFile = file
    this.currentCoverTone = value.coverAnalysis
    this.setState({
      ...this.state,
      screen: 'poster',
      loadingFileName: null,
      errorMessage: null,
      theme: resolveTheme(this.state.theme.strategy, value.coverAnalysis),
      motion: this.state.motion,
      layout: this.state.layout,
      energy: 0,
      reducedMotion: this.state.reducedMotion,
      lyrics: value.lyrics,
      lyricsError: null,
      queue,
      song: {
        fileName: file.name,
        trackInfo: value.trackInfo,
        poster: createPosterCopy(value.trackInfo),
        playback: { status: 'ready', positionSeconds: 0, durationSeconds: value.durationSeconds },
        cover: value.cover,
        coverColorUnavailable: value.coverColorUnavailable,
      },
    })
  }

  async selectQueueEntry(index: number): Promise<void> {
    const song = this.state.song
    if (
      this.state.screen !== 'poster' ||
      song === null ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.state.queue.entries.length
    ) {
      return
    }

    const queue = this.state.queue
    if (index === queue.currentIndex) {
      if (queue.loadingIndex !== null) {
        ++this.latestSelection
        ++this.playbackEpoch
        ++this.lyricsEpoch
        ++this.coverEpoch
        this.pendingQueueAutoplay = false
        this.setState({
          ...this.state,
          errorMessage: null,
          queue: { ...queue, loadingIndex: null },
        })
        return
      }
      if (song.playback.status !== 'error') {
        return
      }
    }

    const file = this.queueFiles[index]
    if (file === undefined) {
      return
    }

    const shouldAutoplay = this.pendingQueueAutoplay || song.playback.status === 'playing'
    this.pendingQueueAutoplay = shouldAutoplay
    let pausedSong = song
    if (song.playback.status === 'playing') {
      this.ports.audioEngine.pause()
      const positionSeconds = clampPosition(
        this.ports.audioEngine.getCurrentTime(),
        song.playback.durationSeconds,
      )
      pausedSong = {
        ...song,
        playback: { ...song.playback, status: 'paused', positionSeconds },
      }
    } else if (shouldAutoplay) {
      this.ports.audioEngine.pause()
    }

    const selection = ++this.latestSelection
    ++this.playbackEpoch
    ++this.lyricsEpoch
    ++this.coverEpoch
    this.setState({
      ...this.state,
      errorMessage: null,
      queue: { ...this.state.queue, loadingIndex: index },
      song: pausedSong,
    })

    const resolved = await this.resolveSongFile(file, selection, this.audioFileSource)
    if (resolved.kind === 'stale') {
      return
    }
    if (resolved.kind !== 'resolved') {
      if (resolved.kind === 'audio-failed') {
        this.ports.audioEngine.unload()
      }
      this.pendingQueueAutoplay = false
      this.setState({
        ...this.state,
        errorMessage: `无法读取「${file.name}」的音频信息，请选择有效的本地音频文件后重试。`,
        queue: { ...this.state.queue, loadingIndex: null },
      })
      return
    }

    this.sourceFile = file
    this.currentCoverTone = resolved.value.coverAnalysis
    this.setState({
      ...this.state,
      errorMessage: null,
      theme: resolveTheme(this.state.theme.strategy, resolved.value.coverAnalysis),
      motion: this.state.motion,
      layout: this.state.layout,
      energy: 0,
      reducedMotion: this.state.reducedMotion,
      lyrics: resolved.value.lyrics,
      lyricsError: null,
      coverError: null,
      queue: { ...this.state.queue, currentIndex: index, loadingIndex: null },
      song: {
        fileName: file.name,
        trackInfo: resolved.value.trackInfo,
        poster: createPosterCopy(resolved.value.trackInfo),
        playback: {
          status: 'paused',
          positionSeconds: 0,
          durationSeconds: resolved.value.durationSeconds,
        },
        cover: resolved.value.cover,
        coverColorUnavailable: resolved.value.coverColorUnavailable,
      },
    })

    if (!shouldAutoplay) {
      return
    }

    await this.play()
    if (selection === this.latestSelection) {
      this.pendingQueueAutoplay = false
    }
  }

  setRecordingActive(active: boolean): void {
    this.recordingActive = active
  }

  private async resolveSongFile(
    file: File,
    selection: number,
    source: AudioFileSource,
  ): Promise<ResolveSongFileResult> {
    let inspected: InspectedAudio
    try {
      inspected = await this.ports.mediaInspector.inspect(file)
    } catch {
      return selection === this.latestSelection ? { kind: 'inspection-failed' } : { kind: 'stale' }
    }

    if (selection !== this.latestSelection) {
      return { kind: 'stale' }
    }

    const cover = inspected.cover ?? null
    let coverAnalysis: CoverAnalysis | null = null
    let coverColorUnavailable = false
    if (cover !== null) {
      try {
        coverAnalysis = await this.ports.coverAnalyzer.analyze(cover)
      } catch {
        coverAnalysis = null
        coverColorUnavailable = true
      }

      if (selection !== this.latestSelection) {
        return { kind: 'stale' }
      }
    }

    let durationSeconds: number
    try {
      durationSeconds = (await this.ports.audioEngine.load(file)).durationSeconds
    } catch {
      return selection === this.latestSelection ? { kind: 'audio-failed' } : { kind: 'stale' }
    }

    if (selection !== this.latestSelection) {
      return { kind: 'stale' }
    }

    if (!isValidDuration(durationSeconds)) {
      return { kind: 'audio-failed' }
    }

    let lyrics = parseLyrics(inspected.lyrics?.rawText)
    if (source === 'directory' && this.ports.lyricsSidecar !== undefined) {
      let sidecarResult: Awaited<ReturnType<LyricsSidecarStorage['read']>>
      try {
        sidecarResult = await this.ports.lyricsSidecar.read(file.name)
      } catch {
        sidecarResult = { ok: false, reason: 'unreadable' }
      }

      if (selection !== this.latestSelection) {
        return { kind: 'stale' }
      }

      if (sidecarResult.ok && sidecarResult.text !== null) {
        const sidecarLyrics = parseLyrics(sidecarResult.text)
        if (sidecarLyrics.kind === 'timed') {
          lyrics = sidecarLyrics
        }
      }
    }

    return {
      kind: 'resolved',
      value: {
        trackInfo: createTrackInfo(file.name, inspected.tags),
        cover,
        coverAnalysis,
        coverColorUnavailable,
        durationSeconds,
        lyrics,
      },
    }
  }

  async replaceCover(file: File): Promise<void> {
    if (!this.canEditLyrics()) {
      return
    }

    const selection = this.latestSelection
    const operation = ++this.coverEpoch
    this.setState({ ...this.state, coverError: null })

    const reader = this.ports.coverFileReader
    if (reader === undefined) {
      this.showCoverError('当前无法读取封面图片，原封面未更改。')
      return
    }

    let result: CoverFileReadResult
    try {
      result = await reader.read(file)
    } catch {
      if (selection === this.latestSelection && operation === this.coverEpoch) {
        this.showCoverError(`无法读取图片文件「${file.name}」，当前封面未更改。请重新选择图片。`)
      }
      return
    }

    if (selection !== this.latestSelection || operation !== this.coverEpoch) {
      return
    }
    if (!result.ok) {
      const message =
        result.reason === 'empty'
          ? `图片文件「${file.name}」为空，当前封面未更改。请选择有效的 PNG、JPEG 或 WebP 图片。`
          : `图片文件「${file.name}」格式不受支持，当前封面未更改。请选择 PNG、JPEG 或 WebP 图片。`
      this.showCoverError(message)
      return
    }

    let analysis: CoverAnalysis
    try {
      analysis = await this.ports.coverAnalyzer.analyze(result.cover)
    } catch {
      if (selection === this.latestSelection && operation === this.coverEpoch) {
        this.showCoverError(
          `图片文件「${file.name}」无法解码或取色，当前封面未更改。请选择有效的 PNG、JPEG 或 WebP 图片。`,
        )
      }
      return
    }

    if (
      selection !== this.latestSelection ||
      operation !== this.coverEpoch ||
      !this.canEditLyrics()
    ) {
      return
    }

    const song = this.state.song
    if (song === null) {
      return
    }

    this.currentCoverTone = analysis
    this.setState({
      ...this.state,
      song: {
        ...song,
        cover: result.cover,
        coverColorUnavailable: false,
      },
      theme:
        this.state.theme.strategy === 'follow-cover'
          ? resolveTheme('follow-cover', analysis)
          : this.state.theme,
      coverError: null,
    })
  }

  setThemeStrategy(strategy: ThemeStrategy): void {
    this.setState({
      ...this.state,
      theme: resolveTheme(strategy, this.currentCoverTone),
      workingAppearance: clonePresetDraft(strategy, this.state.layout, this.state.motion),
      presetNotice: null,
      presetError: null,
    })
  }

  /**
   * Edit one song text field. Blank or whitespace-only input is missing text:
   * optional fields disappear instead of rendering empty or sentinel values.
   * Manual edits stay on the current song only and are never recomputed from
   * the original tags by appearance or playback updates.
   */
  setTrackInfoField(field: TrackInfoField, rawValue: string): void {
    const song = this.state.song
    if (this.state.screen !== 'poster' || song === null) {
      return
    }

    const trackInfo = editTrackInfo(song.trackInfo, field, rawValue, song.fileName)
    if (trackInfo === null) {
      return
    }

    this.setState({
      ...this.state,
      song: { ...song, trackInfo, poster: createPosterCopy(trackInfo) },
    })
  }

  setMotionLayerEnabled(layer: MotionLayerId, enabled: boolean): void {
    if (this.state.motion[layer].enabled === enabled) {
      return
    }

    const motion = withMotionLayerEnabled(this.state.motion, layer, enabled)
    this.setState({
      ...this.state,
      motion,
      workingAppearance: clonePresetDraft(this.state.theme.strategy, this.state.layout, motion),
      presetNotice: null,
      presetError: null,
    })
  }

  setWindowShadowOpacity(opacity: number): void {
    this.setMotionLevel('windowShadowOpacity', opacity)
  }

  setCoverShadowBreathAmplitude(amplitude: number): void {
    this.setMotionLevel('coverShadowBreathAmplitude', amplitude)
  }

  setPaperGrainOpacity(opacity: number): void {
    this.setMotionLevel('paperGrainOpacity', opacity)
  }

  setLayoutVisibility(key: LayoutToggleKey, visible: boolean): void {
    const layout = withLayoutVisibility(this.state.layout, key, visible)
    if (layout === this.state.layout) {
      return
    }

    this.setState({
      ...this.state,
      layout,
      workingAppearance: clonePresetDraft(this.state.theme.strategy, layout, this.state.motion),
      presetNotice: null,
      presetError: null,
    })
  }

  /**
   * Replace the current lyrics with edited raw text. The previous lyrics,
   * song and playback state stay unchanged when the text is blank or has no
   * readable lyric content.
   */
  applyLyricsText(rawText: string): void {
    if (!this.canEditLyrics()) {
      return
    }

    ++this.lyricsEpoch
    const problem = getLyricsTextProblem(rawText)
    if (problem === 'empty') {
      this.showLyricsError('歌词文本为空，当前歌词未更改。请输入带上时间戳的歌词或纯文本歌词。')
      return
    }
    if (problem === 'no-readable-content') {
      this.showLyricsError(
        '没有可读的歌词内容，当前歌词未更改。请保留歌词文字，或加入 [mm:ss.xx] 时间戳。',
      )
      return
    }

    const lyrics = parseLyrics(rawText)
    this.commitLyrics(lyrics)
    const song = this.state.song
    if (lyrics.kind === 'timed' && this.audioFileSource === 'directory' && song !== null) {
      this.queueLyricsSidecarWrite(song.fileName, lyrics.rawText)
    }
  }

  /**
   * Read and atomically replace the lyrics from a user-selected text file.
   * A superseded read never commits over newer lyrics or a newly selected song.
   */
  async replaceLyricsFile(file: File): Promise<void> {
    if (!this.canEditLyrics()) {
      return
    }

    const selection = this.latestSelection
    const epoch = ++this.lyricsEpoch
    let result: LyricsFileReadResult
    try {
      result = await this.ports.lyricsFileReader.read(file)
    } catch {
      result = { ok: false, reason: 'unreadable' }
    }
    if (selection !== this.latestSelection || epoch !== this.lyricsEpoch || !this.canEditLyrics()) {
      return
    }

    if (!result.ok) {
      this.showLyricsError(
        result.reason === 'unreadable'
          ? `无法读取歌词文件「${file.name}」，当前歌词未更改。请重新选择文件。`
          : `无法使用歌词文件「${file.name}」：文件不是有效的文本歌词，当前歌词未更改。请选择 UTF-8 或带 BOM 的 UTF-16 歌词文件。`,
      )
      return
    }

    const problem = getLyricsTextProblem(result.text)
    if (problem !== null) {
      this.showLyricsError(
        problem === 'empty'
          ? `歌词文件「${file.name}」是空的，当前歌词未更改。请选择包含歌词文本的文件。`
          : `歌词文件「${file.name}」没有可读的歌词内容，当前歌词未更改。请检查文件后重试。`,
      )
      return
    }

    this.commitLyrics(parseLyrics(result.text))
  }

  clearLyricsError(): void {
    if (this.state.lyricsError === null) {
      return
    }

    this.setState({ ...this.state, lyricsError: null })
  }

  applyPreset(presetId: string): void {
    const preset = this.state.presets.find((item) => item.id === presetId)
    if (preset === undefined) {
      this.setState({
        ...this.state,
        presetNotice: null,
        presetError: '预设不存在，当前外观未更改。',
      })
      return
    }

    const draft = presetDraftFromPreset(preset)
    this.setState({
      ...this.state,
      theme: resolveTheme(draft.theme.strategy, this.currentCoverTone),
      layout: { ...draft.layout },
      motion: {
        windowShadow: { ...draft.motion.windowShadow },
        coverShadowBreath: { ...draft.motion.coverShadowBreath },
        paperGrain: { ...draft.motion.paperGrain },
        embossedSheen: { ...draft.motion.embossedSheen },
      },
      workingAppearance: draft,
      associatedPresetId: preset.id,
      presetNotice: `已应用预设「${preset.name}」。`,
      presetError: null,
    })
  }

  savePreset(): void {
    const associated = this.state.presets.find(
      (preset) => preset.id === this.state.associatedPresetId,
    )
    if (associated === undefined) {
      this.setState({
        ...this.state,
        presetNotice: null,
        presetError: '请先使用「另存为」为当前外观创建一个命名预设。',
      })
      return
    }
    if (associated.builtIn) {
      this.setState({
        ...this.state,
        presetNotice: null,
        presetError: '内置默认只读，不能覆盖。请使用「另存为」创建命名预设。',
      })
      return
    }

    const updated: Preset = {
      ...associated,
      ...this.state.workingAppearance,
      layout: { ...this.state.workingAppearance.layout },
      motion: {
        windowShadow: { ...this.state.workingAppearance.motion.windowShadow },
        coverShadowBreath: { ...this.state.workingAppearance.motion.coverShadowBreath },
        paperGrain: { ...this.state.workingAppearance.motion.paperGrain },
        embossedSheen: { ...this.state.workingAppearance.motion.embossedSheen },
      },
    }
    this.setState({
      ...this.state,
      presets: this.state.presets.map((preset) => (preset.id === associated.id ? updated : preset)),
      presetNotice: `已保存预设「${associated.name}」。`,
      presetError: null,
    })
  }

  savePresetAs(rawName: string): void {
    const name = rawName.trim()
    if (name.length === 0) {
      this.setState({
        ...this.state,
        presetNotice: null,
        presetError: '预设名称不能为空。',
      })
      return
    }
    if (this.state.presets.some((preset) => samePresetName(preset.name, name))) {
      this.setState({
        ...this.state,
        presetNotice: null,
        presetError: `预设名称「${name}」已存在，请换一个名称。`,
      })
      return
    }

    const preset: Preset = {
      id: `user-preset-${Date.now()}-${this.state.presets.length}`,
      name,
      builtIn: false,
      theme: { ...this.state.workingAppearance.theme },
      layout: { ...this.state.workingAppearance.layout },
      motion: {
        windowShadow: { ...this.state.workingAppearance.motion.windowShadow },
        coverShadowBreath: { ...this.state.workingAppearance.motion.coverShadowBreath },
        paperGrain: { ...this.state.workingAppearance.motion.paperGrain },
        embossedSheen: { ...this.state.workingAppearance.motion.embossedSheen },
      },
    }
    this.setState({
      ...this.state,
      presets: [...this.state.presets, preset],
      associatedPresetId: preset.id,
      presetNotice: `已另存为预设「${name}」。`,
      presetError: null,
    })
  }

  renamePreset(presetId: string, rawName: string): void {
    const preset = this.state.presets.find((item) => item.id === presetId)
    if (preset === undefined) {
      this.setState({
        ...this.state,
        presetNotice: null,
        presetError: '预设不存在，未重命名。',
      })
      return
    }
    if (preset.builtIn) {
      this.setState({
        ...this.state,
        presetNotice: null,
        presetError: '内置预设不能重命名。',
      })
      return
    }

    const name = rawName.trim()
    if (name.length === 0) {
      this.setState({
        ...this.state,
        presetNotice: null,
        presetError: '预设名称不能为空。',
      })
      return
    }
    if (
      this.state.presets.some((item) => item.id !== presetId && samePresetName(item.name, name))
    ) {
      this.setState({
        ...this.state,
        presetNotice: null,
        presetError: `预设名称「${name}」已存在，请换一个名称。`,
      })
      return
    }

    this.setState({
      ...this.state,
      presets: this.state.presets.map((item) => (item.id === presetId ? { ...item, name } : item)),
      presetNotice: `已将预设重命名为「${name}」。`,
      presetError: null,
    })
  }

  deletePreset(presetId: string): void {
    const preset = this.state.presets.find((item) => item.id === presetId)
    if (preset === undefined) {
      this.setState({
        ...this.state,
        presetNotice: null,
        presetError: '预设不存在，未删除。',
      })
      return
    }
    if (preset.builtIn) {
      this.setState({
        ...this.state,
        presetNotice: null,
        presetError: '内置预设不能删除。',
      })
      return
    }

    this.setState({
      ...this.state,
      presets: this.state.presets.filter((item) => item.id !== presetId),
      associatedPresetId:
        this.state.associatedPresetId === presetId ? null : this.state.associatedPresetId,
      presetNotice: `已删除预设「${preset.name}」，当前工作外观保持不变。`,
      presetError: null,
    })
  }

  restoreDefaultAppearance(): void {
    const draft = presetDraftFromPreset(BUILTIN_DEFAULT_PRESET)
    this.setState({
      ...this.state,
      theme: resolveTheme(draft.theme.strategy, this.currentCoverTone),
      layout: { ...draft.layout },
      motion: {
        windowShadow: { ...draft.motion.windowShadow },
        coverShadowBreath: { ...draft.motion.coverShadowBreath },
        paperGrain: { ...draft.motion.paperGrain },
        embossedSheen: { ...draft.motion.embossedSheen },
      },
      workingAppearance: draft,
      associatedPresetId: BUILTIN_DEFAULT_PRESET.id,
      presetNotice: '已恢复内置默认外观。',
      presetError: null,
    })
  }

  clearPresetMessage(): void {
    if (this.state.presetNotice === null && this.state.presetError === null) {
      return
    }
    this.setState({ ...this.state, presetNotice: null, presetError: null })
  }

  createPreset(name: string): void {
    this.savePresetAs(name)
  }

  savePresetAsName(name: string): void {
    this.savePresetAs(name)
  }

  applyNamedPreset(presetId: string): void {
    this.applyPreset(presetId)
  }

  renameUserPreset(presetId: string, name: string): void {
    this.renamePreset(presetId, name)
  }

  deleteUserPreset(presetId: string): void {
    this.deletePreset(presetId)
  }

  resetDefaultAppearance(): void {
    this.restoreDefaultAppearance()
  }

  async play(): Promise<void> {
    await this.startPlayback(false)
  }

  async replay(): Promise<void> {
    await this.startPlayback(true)
  }

  private async startPlayback(restartFromStart: boolean): Promise<void> {
    const song = this.state.song
    if (
      this.state.screen !== 'poster' ||
      song === null ||
      (!restartFromStart && song.playback.status === 'playing')
    ) {
      return
    }

    const selection = this.latestSelection
    const epoch = ++this.playbackEpoch
    let durationSeconds = song.playback.durationSeconds

    if (song.playback.status === 'error') {
      if (this.sourceFile === null) {
        return
      }

      try {
        durationSeconds = (await this.ports.audioEngine.load(this.sourceFile)).durationSeconds
      } catch {
        this.failPlayback(
          epoch,
          selection,
          `仍无法播放「${song.fileName}」。请重新选择音频文件后重试。`,
          durationSeconds,
        )
        return
      }

      if (epoch !== this.playbackEpoch || selection !== this.latestSelection) {
        return
      }

      if (!isValidDuration(durationSeconds)) {
        this.failPlayback(
          epoch,
          selection,
          `仍无法播放「${song.fileName}」。请重新选择音频文件后重试。`,
          durationSeconds,
        )
        return
      }
    } else if (restartFromStart || song.playback.status === 'ended') {
      this.ports.audioEngine.restart()
    }

    try {
      await this.ports.audioEngine.play()
    } catch {
      this.failPlayback(
        epoch,
        selection,
        `无法播放「${song.fileName}」。请检查音频输出设备或重新选择文件后重试。`,
        durationSeconds,
      )
      return
    }

    if (epoch !== this.playbackEpoch || selection !== this.latestSelection) {
      return
    }

    const currentSong = this.state.song
    if (this.state.screen !== 'poster' || currentSong === null) {
      return
    }

    const positionSeconds = clampPosition(this.ports.audioEngine.getCurrentTime(), durationSeconds)
    this.setState({
      ...this.state,
      energy: !restartFromStart && song.playback.status === 'paused' ? this.state.energy : 0,
      errorMessage: null,
      song: {
        ...currentSong,
        playback: {
          ...currentSong.playback,
          status: 'playing',
          positionSeconds,
          durationSeconds,
        },
      },
    })
  }

  pause(): void {
    const song = this.state.song
    if (this.state.screen !== 'poster' || song === null || song.playback.status !== 'playing') {
      return
    }

    ++this.playbackEpoch
    this.ports.audioEngine.pause()
    const positionSeconds = clampPosition(
      this.ports.audioEngine.getCurrentTime(),
      song.playback.durationSeconds,
    )

    if (this.ports.audioEngine.isEnded()) {
      this.settleNaturalEnd(song)
      return
    }

    this.setState({
      ...this.state,
      song: {
        ...song,
        playback: { ...song.playback, status: 'paused', positionSeconds },
      },
    })
  }

  seekTo(seconds: number): void {
    const song = this.state.song
    if (this.state.screen !== 'poster' || song === null) {
      return
    }

    const { durationSeconds, status } = song.playback
    const targetSeconds = clampPosition(seconds, durationSeconds)
    this.ports.audioEngine.seek(targetSeconds)

    let nextStatus: PlaybackStatus
    if (targetSeconds >= durationSeconds) {
      nextStatus = 'ended'
    } else if (status === 'playing') {
      nextStatus = 'playing'
    } else if (status === 'ready' && targetSeconds === 0) {
      nextStatus = 'ready'
    } else {
      nextStatus = 'paused'
    }

    this.setState({
      ...this.state,
      errorMessage: status === 'error' ? null : this.state.errorMessage,
      song: {
        ...song,
        playback: { ...song.playback, status: nextStatus, positionSeconds: targetSeconds },
      },
    })
  }

  samplePlaybackClock(): void {
    const song = this.state.song
    if (this.state.screen !== 'poster' || song === null || song.playback.status !== 'playing') {
      return
    }

    if (this.ports.audioEngine.isEnded()) {
      ++this.playbackEpoch
      this.settleNaturalEnd(song)
      return
    }

    const positionSeconds = clampPosition(
      this.ports.audioEngine.getCurrentTime(),
      song.playback.durationSeconds,
    )
    const sampledEnergy = this.ports.audioEngine.getEnergy()
    const energy = Number.isFinite(sampledEnergy) ? Math.min(1, Math.max(0, sampledEnergy)) : 0
    if (positionSeconds === song.playback.positionSeconds && energy === this.state.energy) {
      return
    }

    this.setState({
      ...this.state,
      energy,
      song: {
        ...song,
        playback: { ...song.playback, positionSeconds },
      },
    })
  }

  private handleAudioEngineEvent(event: AudioEngineEvent): void {
    const song = this.state.song
    if (this.state.screen !== 'poster' || song === null) {
      return
    }

    if (event.type === 'ended') {
      if (song.playback.status !== 'playing') {
        return
      }

      ++this.playbackEpoch
      this.settleNaturalEnd(song)
      return
    }

    if (song.playback.status === 'ended' || song.playback.status === 'error') {
      return
    }

    ++this.playbackEpoch
    this.ports.audioEngine.pause()
    const positionSeconds = clampPosition(
      this.ports.audioEngine.getCurrentTime(),
      song.playback.durationSeconds,
    )
    this.setState({
      ...this.state,
      errorMessage: `播放「${song.fileName}」时发生错误。请点击重试播放。`,
      song: {
        ...song,
        playback: { ...song.playback, status: 'error', positionSeconds },
      },
    })
  }

  private settleNaturalEnd(song: LoadedSong): void {
    const nextIndex = this.recordingActive
      ? null
      : nextQueueIndexAfterEnd(
          this.state.queue.mode,
          this.state.queue.currentIndex,
          this.state.queue.entries.length,
        )
    this.pendingQueueAutoplay = nextIndex !== null
    this.setState({
      ...this.state,
      errorMessage: null,
      song: {
        ...song,
        playback: {
          ...song.playback,
          status: 'ended',
          positionSeconds: song.playback.durationSeconds,
        },
      },
    })
    if (nextIndex !== null) {
      void this.selectQueueEntry(nextIndex)
    }
  }

  private failPlayback(
    epoch: number,
    selection: number,
    message: string,
    durationSeconds?: number,
  ): void {
    if (epoch !== this.playbackEpoch || selection !== this.latestSelection) {
      return
    }

    const song = this.state.song
    if (this.state.screen !== 'poster' || song === null) {
      return
    }

    const duration = durationSeconds ?? song.playback.durationSeconds
    const positionSeconds = clampPosition(this.ports.audioEngine.getCurrentTime(), duration)
    this.setState({
      ...this.state,
      errorMessage: message,
      song: {
        ...song,
        playback: {
          ...song.playback,
          status: 'error',
          positionSeconds,
          durationSeconds: duration,
        },
      },
    })
  }

  private showSelectionError(fileName: string): void {
    this.setState({
      ...this.state,
      screen: 'start',
      loadingFileName: null,
      errorMessage: `无法读取「${fileName}」的音频信息，请选择有效的本地音频文件后重试。`,
      song: null,
      queue: EMPTY_SONG_QUEUE,
      theme: this.state.theme,
      motion: this.state.motion,
      layout: this.state.layout,
      energy: this.state.energy,
      reducedMotion: this.state.reducedMotion,
      lyrics: MISSING_LYRICS,
      lyricsError: null,
    })
  }

  private canEditLyrics(): boolean {
    return this.state.screen === 'poster' && this.state.song !== null
  }

  private commitLyrics(lyrics: LyricsState): void {
    if (lyrics.kind === 'missing') {
      this.showLyricsError('没有可读的歌词内容，当前歌词未更改。请检查歌词文本后重试。')
      return
    }

    this.setState({
      ...this.state,
      lyrics,
      lyricsError: null,
    })
  }

  private queueLyricsSidecarWrite(audioFileName: string, rawText: string): void {
    const storage = this.ports.lyricsSidecar
    if (storage === undefined) {
      return
    }

    const selection = this.latestSelection
    const epoch = this.lyricsEpoch
    this.lyricsSidecarWriteQueue = this.lyricsSidecarWriteQueue.then(async () => {
      let result: Awaited<ReturnType<LyricsSidecarStorage['write']>>
      try {
        result = await storage.write(audioFileName, rawText)
      } catch {
        result = { ok: false, reason: 'unwritable' }
      }

      if (
        selection !== this.latestSelection ||
        !this.canEditLyrics() ||
        this.audioFileSource !== 'directory'
      ) {
        return
      }

      if (!result.ok) {
        if (epoch !== this.lyricsEpoch && this.state.lyrics.kind === 'timed') {
          return
        }

        const saveContext =
          epoch === this.lyricsEpoch ? '歌词已应用，但' : '此前应用的有效时间戳歌词未能保存：'
        this.showLyricsError(
          result.reason === 'permission'
            ? `${saveContext}音乐目录授权已失效，未保存同目录 LRC。请刷新页面并在启动页重新授权后再次应用。`
            : `${saveContext}同目录 LRC 保存失败。请检查目录权限和存储空间后重试。`,
        )
      }
    })
  }

  private showLyricsError(message: string): void {
    this.setState({ ...this.state, lyricsError: message })
  }

  private showCoverError(message: string): void {
    this.setState({ ...this.state, coverError: message })
  }

  private setMotionLevel(key: MotionSliderKey, value: number): void {
    const motion = withMotionLevel(this.state.motion, key, value)
    if (motion === this.state.motion) {
      return
    }

    this.setState({
      ...this.state,
      motion,
      workingAppearance: clonePresetDraft(this.state.theme.strategy, this.state.layout, motion),
      presetNotice: null,
      presetError: null,
    })
  }

  private refreshReducedMotion(): void {
    const reducedMotion = this.ports.reducedMotion.prefersReducedMotion()
    if (reducedMotion === this.state.reducedMotion) {
      return
    }

    this.setState({ ...this.state, reducedMotion })
  }

  private restoreAppearanceStorage(initialInput: MeloPlayerSessionStateInput): {
    initialInput: MeloPlayerSessionStateInput
    message: string | null
  } {
    const storage = this.ports.appearanceStorage
    if (storage === undefined) {
      return { initialInput, message: null }
    }

    const loaded = storage.load()
    if (!loaded.ok) {
      return {
        initialInput,
        message: '无法读取本机预设数据，已继续使用内置默认外观。',
      }
    }
    if (loaded.snapshot === null) {
      return { initialInput, message: null }
    }
    if (!isRecord(loaded.snapshot) || loaded.snapshot.schemaVersion !== 1) {
      return {
        initialInput,
        message: '本地预设数据格式无效，已恢复内置默认外观。',
      }
    }

    const validPresets: Preset[] = []
    const presetIds = new Set<string>()
    const presetNames = new Set<string>()
    let ignoredPresetCount = 0
    if (Array.isArray(loaded.snapshot.presets)) {
      for (const candidate of loaded.snapshot.presets) {
        if (
          !isRecord(candidate) ||
          candidate.builtIn !== false ||
          typeof candidate.id !== 'string' ||
          candidate.id.trim().length === 0 ||
          typeof candidate.name !== 'string' ||
          candidate.name.trim().length === 0 ||
          !isPresetDraft(candidate)
        ) {
          ++ignoredPresetCount
          continue
        }
        if (presetIds.has(candidate.id) || presetNames.has(candidate.name.trim())) {
          ++ignoredPresetCount
          continue
        }
        presetIds.add(candidate.id)
        presetNames.add(candidate.name.trim())
        validPresets.push({
          id: candidate.id,
          name: candidate.name.trim(),
          builtIn: false,
          ...cloneValidatedDraft(candidate),
        })
      }
    } else {
      ignoredPresetCount = 1
    }

    const draft = isPresetDraft(loaded.snapshot.workingAppearance)
      ? cloneValidatedDraft(loaded.snapshot.workingAppearance)
      : presetDraftFromPreset(BUILTIN_DEFAULT_PRESET)
    const workingInvalid = !isPresetDraft(loaded.snapshot.workingAppearance)
    const associatedCandidate =
      typeof loaded.snapshot.associatedPresetId === 'string'
        ? loaded.snapshot.associatedPresetId
        : null
    const associatedPresetId =
      associatedCandidate === BUILTIN_DEFAULT_PRESET.id
        ? BUILTIN_DEFAULT_PRESET.id
        : validPresets.some((preset) => preset.id === associatedCandidate)
          ? associatedCandidate
          : null

    const restoredTheme = resolveTheme(draft.theme.strategy, null)
    const restoredInput: MeloPlayerSessionStateInput = {
      ...initialInput,
      theme: restoredTheme,
      layout: { ...draft.layout },
      motion: {
        windowShadow: { ...draft.motion.windowShadow },
        coverShadowBreath: { ...draft.motion.coverShadowBreath },
        paperGrain: { ...draft.motion.paperGrain },
        embossedSheen: { ...draft.motion.embossedSheen },
      },
      presets: [BUILTIN_DEFAULT_PRESET, ...validPresets],
      workingAppearance: draft,
      associatedPresetId,
    }

    if (workingInvalid || ignoredPresetCount > 0) {
      const message = workingInvalid
        ? ignoredPresetCount > 0
          ? '部分本地预设无效，已跳过；无效工作外观已恢复内置默认。'
          : '无效工作外观已恢复内置默认，有效预设已保留。'
        : `已跳过 ${ignoredPresetCount} 个无效本地预设，其余预设已保留。`
      return { initialInput: restoredInput, message }
    }
    return { initialInput: restoredInput, message: null }
  }

  private persistAppearance(): void {
    const storage = this.ports.appearanceStorage
    if (storage === undefined) {
      return
    }
    const result = storage.save({
      schemaVersion: 1,
      presets: this.state.presets
        .filter((preset) => !preset.builtIn)
        .map((preset) => ({
          id: preset.id,
          name: preset.name,
          builtIn: false,
          theme: { ...preset.theme },
          layout: { ...preset.layout },
          motion: {
            windowShadow: { ...preset.motion.windowShadow },
            coverShadowBreath: { ...preset.motion.coverShadowBreath },
            paperGrain: { ...preset.motion.paperGrain },
            embossedSheen: { ...preset.motion.embossedSheen },
          },
        })),
      workingAppearance: {
        theme: { ...this.state.workingAppearance.theme },
        layout: { ...this.state.workingAppearance.layout },
        motion: {
          windowShadow: { ...this.state.workingAppearance.motion.windowShadow },
          coverShadowBreath: {
            ...this.state.workingAppearance.motion.coverShadowBreath,
          },
          paperGrain: { ...this.state.workingAppearance.motion.paperGrain },
          embossedSheen: { ...this.state.workingAppearance.motion.embossedSheen },
        },
      },
      associatedPresetId: this.state.associatedPresetId,
    })
    if (!result.ok) {
      this.state = resolveSessionState({
        ...this.state,
        presetNotice: null,
        presetError: '本机存储不可写，当前改动仍已应用，但刷新后可能无法恢复。',
      })
      for (const listener of this.listeners) {
        listener()
      }
    }
  }

  private setState(next: MeloPlayerSessionStateInput): void {
    const appearanceChanged =
      next.presets !== this.state.presets ||
      next.workingAppearance !== this.state.workingAppearance ||
      next.associatedPresetId !== this.state.associatedPresetId
    this.state = resolveSessionState(next)
    if (appearanceChanged) {
      this.persistAppearance()
    }
    for (const listener of this.listeners) {
      listener()
    }
  }
}
