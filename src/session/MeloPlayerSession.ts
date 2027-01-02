import { config, lyricSources, type LyricSource } from '../config/runtime'
import type { LyricCandidate, SearchMode } from '../media/searchLyrics'
import { readLyricMemory, rememberLyricLink, rememberLyricOffset } from '../storage/lyricMemory'
import type { Preferences } from '../atmosphere/preferences'
import type {
  AudioEngine,
  AudioEngineEvent,
  CoverAnalysis,
  CoverAnalyzer,
  CoverArtwork,
  CoverFileReadResult,
  CoverFileReader,
  CoverMemory,
  OnlineCover,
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
import { resolveArtwork, type CoverStorage, type DisplayArtwork } from './songArtwork'
import { resolveGhostLine, type GhostLineFrame } from '../motion/ghostLine'
import {
  EMPTY_LYRIC_DISPLAY,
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
import {
  createPosterCopy,
  createTrackInfo,
  editTrackInfo,
  type PosterCopy,
  type TrackInfo,
  type TrackInfoField,
} from './trackInfo'
import {
  BUILTIN_DEFAULT_PRESET,
  applyAppearance,
  clonePresetDraft,
  copyDraft,
  restoreAppearance,
  presetNameProblem,
  serializeAppearance,
  type Preset,
  type PresetDraft,
} from './appearance'

export type { Preset, PresetDraft } from './appearance'
export type { PosterCopy, TrackInfo, TrackInfoField } from './trackInfo'

export type SessionScreen = 'start' | 'poster'
export type PlaybackStatus = 'ready' | 'playing' | 'paused' | 'ended' | 'error'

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
  readonly trackSaveFailed?: boolean
  readonly cover: CoverArtwork | null
  readonly coverAnalysis?: CoverAnalysis | null
  readonly coverLink?: string | null
  readonly coverStorage?: CoverStorage
  /** True when an embedded cover exists but its colours could not be sampled. */
  readonly coverColorUnavailable: boolean
}

export interface LyricTools {
  readonly source: string
  readonly offsetMs: number
  readonly hasLink: boolean
  readonly results: readonly LyricCandidate[]
  readonly preview: LyricCandidate | null
  readonly searching: SearchMode | null
}

const idleSearch = { results: [], preview: null, searching: null } as const
const initialLyricTools: LyricTools = { ...idleSearch, source: '', offsetMs: 0, hasLink: false }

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
  readonly lyricTools: LyricTools
  readonly lyricDisplay: LyricDisplay
  readonly lyricsError: string | null
  readonly coverError: string | null
}

export interface MeloPlayerSessionPorts {
  readonly alignment?: import('../lyrics/alignment/contracts').AlignmentSessionPort
  readonly mediaInspector: MediaInspector
  readonly audioEngine: AudioEngine
  readonly coverAnalyzer: CoverAnalyzer
  readonly coverFileReader?: CoverFileReader
  readonly trackMemory?: {
    load(file: File): TrackInfo | null
    save(file: File, info: TrackInfo): void
  }
  readonly coverMemory?: CoverMemory
  readonly searchLyrics?: typeof import('../media/searchLyrics').searchLyrics
  readonly searchCover?: (track: TrackInfo, signal: AbortSignal, saved: string | null) => AsyncIterable<OnlineCover>
  readonly reducedMotion: ReducedMotionPreference
  readonly lyricsFileReader: LyricsFileReader
  readonly lyricsSidecar?: LyricsSidecarStorage
  readonly audioDirectory?: AudioDirectoryLister
  readonly appearanceStorage?: AppearanceStorage
}

const INITIAL_THEME = resolveTheme('follow-cover', null)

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
  lyricTools: initialLyricTools,
  lyricsError: null,
  coverError: null,
}

function resolveSessionState(next: MeloPlayerSessionStateInput): MeloPlayerSessionState {
  const timeSeconds = next.song?.playback.positionSeconds ?? 0
  const lyricTime = timeSeconds - next.lyricTools.offsetMs / 1000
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
    lyricDisplay: lyricTime < 0 ? EMPTY_LYRIC_DISPLAY :
      resolveLyricDisplay(next.lyricTools.preview?.lyrics ?? next.lyrics, lyricTime),
  }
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
  readonly embeddedCover: CoverArtwork | null
  readonly artwork: DisplayArtwork
  readonly durationSeconds: number
  readonly embedded: LyricsState
  readonly sidecar: LyricsState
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
  private originalLyrics: LyricsState = MISSING_LYRICS
  private originalSource = ''
  private lyricsSearch: AbortController | undefined
  private coverSearch: AbortController | undefined
  private coverEpoch = 0
  private coverWriteEpoch = 0
  private lyricsSidecarWriteQueue: Promise<void> = Promise.resolve()
  private audioFileSource: AudioFileSource = 'file-picker'
  private sourceFile: File | null = null
  private embeddedCover: CoverArtwork | null = null
  private get currentCoverTone(): CoverAnalysis | null {
    return this.state.song?.coverAnalysis ?? null
  }
  private queueFiles: readonly File[] = []
  private pendingQueueAutoplay = false
  private recordingActive = false

  constructor(private readonly ports: MeloPlayerSessionPorts) {
    let initialInput: MeloPlayerSessionStateInput = {
      ...INITIAL_STATE_INPUT,
      reducedMotion: this.ports.reducedMotion.prefersReducedMotion(),
    }
    if (this.ports.appearanceStorage !== undefined) {
      const { appearance, message } = restoreAppearance(this.ports.appearanceStorage.load())
      if (appearance) {
        initialInput = {
          ...initialInput,
          ...appearance,
          ...applyAppearance(appearance.workingAppearance, null),
        }
      }
      initialInput = { ...initialInput, presetError: message }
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
    this.beginLyricsOperation()
    this.beginCoverOperation()
    this.sourceFile = null
    this.embeddedCover = null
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
      lyricTools: initialLyricTools,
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
    this.commitSong(file, value, queue, 'ready')
  }

  private commitSong(
    file: File,
    value: ResolvedSongFile,
    queue: SongQueueState,
    status: 'ready' | 'paused',
  ): void {
    this.sourceFile = file
    this.embeddedCover = value.embeddedCover
    const rules = config.lyricsSearch
    const memory = readLyricMemory(file)
    const sources: LyricSource[] = memory.pinned && memory.url
      ? ['saved', ...rules.sources.filter(source => source !== 'saved')] : rules.sources
    const local = sources.find(source =>
      (source === 'sidecar' || source === 'embedded') && value[source].kind === 'timed')
    this.originalLyrics = local === 'sidecar' ? value.sidecar : value.embedded
    this.originalSource = this.originalLyrics.kind === 'missing' ? '' : lyricSources[local ?? 'embedded']
    const beforeLocal = local ? sources.slice(0, sources.indexOf(local)) : sources
    this.setState({
      ...this.state,
      screen: 'poster',
      loadingFileName: null,
      errorMessage: null,
      theme: resolveTheme(this.state.theme.strategy, value.artwork.coverAnalysis),
      energy: 0,
      lyrics: this.originalLyrics,
      lyricTools: {
        ...initialLyricTools, source: this.originalSource, hasLink: !!memory.url,
        offsetMs: rules.rememberOffset ? memory.offsetMs : 0,
      },
      lyricsError: null,
      coverError: null,
      queue,
      song: {
        fileName: file.name,
        trackInfo: value.trackInfo,
        poster: createPosterCopy(value.trackInfo),
        playback: { status, positionSeconds: 0, durationSeconds: value.durationSeconds },
        ...value.artwork,
      },
    })
    if (value.artwork.coverLink || value.artwork.coverStorage !== 'saved') {
      void this.findCover(value.trackInfo, value.artwork.coverLink)
    }
    if (rules.auto && this.ports.searchLyrics) {
      const lookups = beforeLocal.filter(source => source === 'online' || (source === 'saved' && memory.url))
      if (lookups.length) void this.findLyrics('auto', lookups.map(source => source === 'saved' ? memory.url : null))
    }
  }

  private beginLyricsOperation() {
    this.lyricsSearch?.abort()
    this.lyricsSearch = undefined
    const tools = this.state.lyricTools
    if (tools.searching || tools.results.length || tools.preview) {
      this.setState({ ...this.state, lyricTools: { ...tools, ...idleSearch } })
    }
    return ++this.lyricsEpoch
  }

  private setLyricTools(patch: Partial<LyricTools>) {
    this.setState({ ...this.state, lyricTools: { ...this.state.lyricTools, ...patch } })
  }

  async searchOnlineLyrics(mode: 'refresh' | 'enhanced'): Promise<void> {
    if (!this.canEditLyrics() || this.recordingActive || this.state.queue.loadingIndex !== null) return
    this.beginLyricsOperation()
    this.clearLyricsError()
    if ((mode === 'enhanced' || config.lyricsSearch.order === 'enhanced') &&
        config.lyricsSearch.includeArtist && !this.state.song?.trackInfo.artist?.trim()) {
      this.showLyricsError('请先填写艺术家或关闭「搜索时加上歌手」。')
      return
    }
    await this.findLyrics(mode)
  }

  private async findLyrics(mode: SearchMode, attempts: (string | null)[] = [null], manual = false) {
    const song = this.state.song
    const search = this.ports.searchLyrics
    if (!this.sourceFile || !song || !search || this.recordingActive) return
    const controller = new AbortController()
    this.lyricsSearch = controller
    this.setLyricTools({ searching: mode })
    try {
      for (const link of attempts) {
        let results: LyricCandidate[]
        try {
          results = await search(song.trackInfo, controller.signal, mode, song.playback.durationSeconds, link ?? undefined)
        } catch {
          if (controller.signal.aborted || this.recordingActive) return
          if (manual) this.showLyricsError('无法读取同步歌词，请检查直链、时间戳和跨域权限。')
          else if (mode !== 'auto') this.showLyricsError('歌词搜索失败，请检查网络后重试。当前歌词未更改。')
          continue
        }
        if (controller.signal.aborted || this.recordingActive || !this.canEditLyrics()) return
        if (!results.length) continue
        if (mode !== 'auto') this.setLyricTools({ results })
        else this.applyOnlineLyric(results[0], manual, !!link && !manual)
        return
      }
      if (mode !== 'auto' && !this.state.lyricsError) this.showLyricsError('未找到匹配的同步歌词，已保留当前歌词。')
    } finally {
      if (this.lyricsSearch === controller) {
        this.lyricsSearch = undefined
        this.setLyricTools({ searching: null })
      }
    }
  }

  private applyOnlineLyric(item: LyricCandidate, chosen: boolean, fromSaved: boolean) {
    this.commitLyrics(item.lyrics, fromSaved ? '已保存直链' : item.source)
    if (!this.sourceFile || fromSaved || !config.lyricsSearch.remember) return
    try {
      rememberLyricLink(this.sourceFile, item.url, chosen)
      this.setLyricTools({ hasLink: true })
    } catch { this.showLyricsError('歌词已应用，但无法保存直链。') }
  }

  chooseLyric(action: 'preview' | 'apply' | 'cancel' | 'restore' | 'forget', item?: LyricCandidate) {
    if (!this.canEditLyrics() || this.recordingActive || this.state.queue.loadingIndex !== null) return
    if (action === 'preview' || action === 'apply') {
      if (!item || !this.state.lyricTools.results.includes(item)) return
      if (action === 'preview') {
        this.setLyricTools({ preview: this.state.lyricTools.preview === item ? null : item })
      } else {
        this.beginLyricsOperation()
        this.applyOnlineLyric(item, true, false)
      }
      return
    }
    this.beginLyricsOperation()
    this.clearLyricsError()
    if (action === 'cancel' || !this.sourceFile) return
    if (action === 'restore') {
      this.setState({
        ...this.state, lyrics: this.originalLyrics,
        lyricTools: { ...this.state.lyricTools, source: this.originalSource },
      })
    }
    try {
      rememberLyricLink(this.sourceFile, null, false)
      this.setLyricTools({ hasLink: false })
    } catch { this.showLyricsError('无法清除保存的歌词直链。') }
  }

  setLyricOffset(value: number) {
    if (!this.sourceFile || !this.canEditLyrics() || this.recordingActive ||
        this.state.queue.loadingIndex !== null || !Number.isFinite(value)) return
    const offsetMs = Math.max(-10000, Math.min(10000, Math.round(value)))
    this.setLyricTools({ offsetMs })
    if (config.lyricsSearch.rememberOffset || !offsetMs) {
      try { rememberLyricOffset(this.sourceFile, offsetMs) }
      catch { this.showLyricsError('本次偏移已应用，但无法保存到本机。') }
    }
  }

  private beginCoverOperation(): number {
    this.coverSearch?.abort()
    this.coverSearch = undefined
    return ++this.coverEpoch
  }

  private async findCover(track: TrackInfo, saved: string | null): Promise<void> {
    if (!this.ports.searchCover || !this.canEditCover()) return
    const controller = new AbortController()
    this.coverSearch = controller
    const { signal } = controller
    try {
      for await (const result of this.ports.searchCover(track, signal, saved)) {
        if (signal.aborted || !this.canEditCover()) return
        let coverAnalysis: CoverAnalysis
        try { coverAnalysis = await this.ports.coverAnalyzer.analyze(result.cover) }
        catch { continue }
        if (signal.aborted || !this.canEditCover()) return
        await this.commitArtwork({
          cover: result.cover,
          coverLink: result.url,
          coverAnalysis,
          coverColorUnavailable: false,
          coverStorage: saved === result.url ? 'saved' : null,
        })
        return
      }
    } catch {
      // A failed lookup or invalid image leaves the current artwork intact.
    } finally {
      if (this.coverSearch === controller) this.coverSearch = undefined
    }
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
        this.beginLyricsOperation()
        this.beginCoverOperation()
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
    this.beginLyricsOperation()
    this.beginCoverOperation()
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

    this.commitSong(
      file,
      resolved.value,
      { ...this.state.queue, currentIndex: index, loadingIndex: null },
      'paused',
    )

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
    if (active && (this.lyricsSearch || this.state.lyricTools.results.length)) this.beginLyricsOperation()
  }

  private async resolveSongFile(
    file: File,
    selection: number,
    source: AudioFileSource,
  ): Promise<ResolveSongFileResult> {
    let inspected: InspectedAudio
    const remembered = this.ports.coverMemory?.load(file).catch(() => null)
    try {
      inspected = await this.ports.mediaInspector.inspect(file)
    } catch {
      return selection === this.latestSelection ? { kind: 'inspection-failed' } : { kind: 'stale' }
    }

    if (selection !== this.latestSelection) {
      return { kind: 'stale' }
    }

    const embeddedCover = inspected.cover ?? null
    const memory = remembered ? await remembered : null
    if (selection !== this.latestSelection) return { kind: 'stale' }
    const artwork = memory && typeof memory !== 'string'
      ? { ...await resolveArtwork(this.ports.coverAnalyzer, memory, null), coverStorage: 'saved' as const }
      : await resolveArtwork(this.ports.coverAnalyzer, embeddedCover, typeof memory === 'string' ? memory : null)
    if (selection !== this.latestSelection) return { kind: 'stale' }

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

    const embedded = parseLyrics(inspected.lyrics?.rawText)
    let sidecar: LyricsState = MISSING_LYRICS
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
          sidecar = sidecarLyrics
        }
      }
    }

    return {
      kind: 'resolved',
      value: {
        trackInfo: this.ports.trackMemory?.load(file) ?? createTrackInfo(file.name, inspected.tags),
        embeddedCover,
        artwork,
        durationSeconds,
        embedded,
        sidecar,
      },
    }
  }

  private canEditCover(): boolean {
    return this.state.screen === 'poster' && this.state.song !== null &&
      this.state.queue.loadingIndex === null && !this.recordingActive
  }

  stopAutomaticCoverSearch(): void {
    this.coverSearch?.abort()
    this.coverSearch = undefined
  }

  async replaceCover(file: File, link?: string, signal?: AbortSignal): Promise<boolean> {
    if (!this.canEditCover() || signal?.aborted) return false
    const selection = this.latestSelection
    const operation = this.beginCoverOperation()
    const current = () => selection === this.latestSelection && operation === this.coverEpoch &&
      !signal?.aborted && this.canEditCover()
    this.setState({ ...this.state, coverError: null })

    const reader = this.ports.coverFileReader
    if (reader === undefined) {
      this.showCoverError('当前无法读取封面图片，原封面未更改。')
      return false
    }

    let result: CoverFileReadResult
    try {
      result = await reader.read(file)
    } catch {
      if (current()) {
        this.showCoverError(`无法读取图片文件「${file.name}」，当前封面未更改。请重新选择图片。`)
      }
      return false
    }

    if (!current()) return false
    if (!result.ok) {
      const message =
        result.reason === 'empty'
          ? `图片文件「${file.name}」为空，当前封面未更改。请选择有效的 PNG、JPEG 或 WebP 图片。`
          : `图片文件「${file.name}」格式不受支持，当前封面未更改。请选择 PNG、JPEG 或 WebP 图片。`
      this.showCoverError(message)
      return false
    }

    let analysis: CoverAnalysis
    try {
      analysis = await this.ports.coverAnalyzer.analyze(result.cover)
    } catch {
      if (current()) {
        this.showCoverError(
          `图片文件「${file.name}」无法解码或取色，当前封面未更改。请选择有效的 PNG、JPEG 或 WebP 图片。`,
        )
      }
      return false
    }

    if (!current()) return false
    await this.commitArtwork({
      cover: result.cover,
      coverAnalysis: analysis,
      coverColorUnavailable: false,
      coverLink: link ?? null,
      coverStorage: 'saving',
    })
    return current()
  }

  async restoreEmbeddedCover(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted || !this.canEditCover() || !this.state.song?.coverStorage) return
    const operation = this.beginCoverOperation()
    const artwork = await resolveArtwork(this.ports.coverAnalyzer, this.embeddedCover, null)
    if (operation !== this.coverEpoch || signal?.aborted || !this.canEditCover()) return
    await this.commitArtwork(artwork)
  }

  clearCoverError(): void {
    if (this.state.coverError) this.setState({ ...this.state, coverError: null })
  }

  async retryCoverStorage(): Promise<void> {
    const { song } = this.state
    const source = this.sourceFile
    if (!this.canEditCover() || !source || !song) return
    if (song.coverStorage !== 'save-error' && song.coverStorage !== 'clear-error') return
    const coverStorage = song.coverStorage === 'save-error' ? 'saving' : 'clearing'
    this.setState({ ...this.state, song: { ...song, coverStorage } })
    await this.storeArtwork(source, song.cover, coverStorage === 'saving' ? song.coverLink ?? song.cover : null)
  }

  private async commitArtwork(artwork: DisplayArtwork): Promise<void> {
    const song = this.state.song
    const source = this.sourceFile
    if (!song || !source) return
    const coverStorage = artwork.coverStorage ?? (artwork.coverLink ? 'saving' : 'clearing')
    this.setState({
      ...this.state,
      song: { ...song, ...artwork, coverStorage },
      theme: this.state.theme.strategy === 'follow-cover'
        ? resolveTheme('follow-cover', artwork.coverAnalysis)
        : this.state.theme,
      coverError: null,
    })
    if (coverStorage === 'saving' || coverStorage === 'clearing') {
      await this.storeArtwork(source, artwork.cover, coverStorage === 'saving' ? artwork.coverLink ?? artwork.cover : null)
    }
  }

  private async storeArtwork(source: File, cover: CoverArtwork | null, value: string | CoverArtwork | null) {
    // A newer download can fail before it replaces the displayed image. Only
    // another committed write supersedes the storage result for this artwork.
    const write = ++this.coverWriteEpoch
    let coverStorage: CoverStorage
    try {
      if (!this.ports.coverMemory) throw new Error('Cover storage unavailable')
      await this.ports.coverMemory.write(source, value)
      coverStorage = value ? 'saved' : null
    } catch {
      coverStorage = value ? 'save-error' : 'clear-error'
    }
    const { song } = this.state
    if (write !== this.coverWriteEpoch || this.sourceFile !== source || !song || song.cover !== cover) return
    this.setState({ ...this.state, song: { ...song, coverStorage } })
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

    let trackSaveFailed = false
    try {
      if (this.sourceFile) this.ports.trackMemory?.save(this.sourceFile, trackInfo)
    } catch { trackSaveFailed = true }
    this.setState({
      ...this.state,
      song: { ...song, trackSaveFailed, trackInfo, poster: createPosterCopy(trackInfo) },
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

    this.beginLyricsOperation()
    if (/^https?:\/\/\S+$/i.test(rawText.trim()) && this.ports.searchLyrics) {
      void this.findLyrics('auto', [rawText.trim()], true)
      return
    }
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
    const epoch = this.beginLyricsOperation()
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

    this.commitLyrics(parseLyrics(result.text), '本地上传')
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

    const draft = copyDraft(preset)
    this.setState({
      ...this.state,
      ...applyAppearance(draft, this.currentCoverTone),
      associatedPresetId: preset.id,
      presetNotice: `已应用预设「${preset.name}」。`,
      presetError: null,
    })
  }

  savePreset(mix?: Preferences): void {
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
      ...copyDraft(this.state.workingAppearance),
      ...(mix && { mix }),
    }
    this.setState({
      ...this.state,
      presets: this.state.presets.map((preset) => (preset.id === associated.id ? updated : preset)),
      presetNotice: `已保存预设「${associated.name}」。`,
      presetError: null,
    })
  }

  savePresetAs(rawName: string, mix?: Preferences): void {
    const name = rawName.trim()
    const presetError = presetNameProblem(this.state.presets, name)
    if (presetError) {
      this.setState({ ...this.state, presetNotice: null, presetError })
      return
    }

    const preset: Preset = {
      id: `user-preset-${Date.now()}-${this.state.presets.length}`,
      name,
      builtIn: false,
      ...copyDraft(this.state.workingAppearance),
      ...(mix && { mix }),
    }
    this.setState({
      ...this.state,
      presets: [...this.state.presets, preset],
      associatedPresetId: preset.id,
      presetNotice: `已另存为预设「${name}」。`,
      presetError: null,
    })
  }

  renamePreset(presetId: string, rawName: string): boolean {
    const preset = this.state.presets.find((item) => item.id === presetId)
    if (preset === undefined) {
      this.setState({
        ...this.state,
        presetNotice: null,
        presetError: '预设不存在，未重命名。',
      })
      return false
    }
    if (preset.builtIn) {
      this.setState({
        ...this.state,
        presetNotice: null,
        presetError: '内置预设不能重命名。',
      })
      return false
    }

    const name = rawName.trim()
    const presetError = presetNameProblem(this.state.presets, name, presetId)
    if (presetError) {
      this.setState({ ...this.state, presetNotice: null, presetError })
      return false
    }

    this.setState({
      ...this.state,
      presets: this.state.presets.map((item) => (item.id === presetId ? { ...item, name } : item)),
      presetNotice: `已将预设重命名为「${name}」。`,
      presetError: null,
    })
    return true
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
    const draft = copyDraft(BUILTIN_DEFAULT_PRESET)
    this.setState({
      ...this.state,
      ...applyAppearance(draft, this.currentCoverTone),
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
    this.ports.alignment?.position(targetSeconds * 1000, true)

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
      lyricTools: initialLyricTools,
      lyricsError: null,
    })
  }

  private canEditLyrics(): boolean {
    return this.state.screen === 'poster' && this.state.song !== null
  }

  private commitLyrics(lyrics: LyricsState, source = '手动编辑'): void {
    if (lyrics.kind === 'missing') {
      this.showLyricsError('没有可读的歌词内容，当前歌词未更改。请检查歌词文本后重试。')
      return
    }

    this.setState({
      ...this.state,
      lyrics,
      lyricTools: { ...this.state.lyricTools, ...idleSearch, source },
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

  private persistAppearance(): void {
    const storage = this.ports.appearanceStorage
    if (storage === undefined) {
      return
    }
    const result = storage.save(serializeAppearance(this.state))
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
    const previous = this.state
    const appearanceChanged =
      next.presets !== this.state.presets ||
      next.workingAppearance !== this.state.workingAppearance ||
      next.associatedPresetId !== this.state.associatedPresetId
    this.state = resolveSessionState(next)
    const alignment = this.ports.alignment
    if (alignment) {
      const playback = next.song?.playback
      if (previous.lyrics !== next.lyrics || previous.lyricTools.offsetMs !== next.lyricTools.offsetMs ||
        previous.queue.loadingIndex !== next.queue.loadingIndex || previous.screen !== next.screen ||
        previous.song?.playback.durationSeconds !== playback?.durationSeconds) {
        alignment.select(this.sourceFile && playback && next.queue.loadingIndex === null &&
          next.screen === 'poster' && next.lyrics.kind === 'timed' ? {
            file: this.sourceFile, lyrics: next.lyrics, offsetMs: next.lyricTools.offsetMs,
            durationMs: Math.floor(playback.durationSeconds * 1000),
          } : null)
      }
      if (playback) alignment.position(playback.positionSeconds * 1000)
    }
    if (appearanceChanged) {
      this.persistAppearance()
    }
    for (const listener of this.listeners) {
      listener()
    }
  }
}
