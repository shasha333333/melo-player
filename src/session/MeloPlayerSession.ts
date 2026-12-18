import type {
  AudioEngine,
  AudioEngineEvent,
  AudioTagSnapshot,
  CoverAnalysis,
  CoverAnalyzer,
  CoverArtwork,
  InspectedAudio,
  MediaInspector,
} from './ports'
import { resolveTheme, type ResolvedTheme, type ThemeStrategy } from '../theme/posterTheme'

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
  readonly theme: ResolvedTheme
}

export interface MeloPlayerSessionPorts {
  readonly mediaInspector: MediaInspector
  readonly audioEngine: AudioEngine
  readonly coverAnalyzer: CoverAnalyzer
}

const INITIAL_STATE: MeloPlayerSessionState = {
  screen: 'start',
  loadingFileName: null,
  errorMessage: null,
  song: null,
  theme: resolveTheme('follow-cover', null),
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

function clampPosition(seconds: number, durationSeconds: number): number {
  if (!Number.isFinite(seconds)) {
    return 0
  }

  return Math.min(Math.max(seconds, 0), durationSeconds)
}

function isValidDuration(seconds: number): boolean {
  return Number.isFinite(seconds) && seconds > 0
}

export class MeloPlayerSession {
  private state: MeloPlayerSessionState = INITIAL_STATE
  private readonly listeners = new Set<() => void>()
  private latestSelection = 0
  private playbackEpoch = 0
  private sourceFile: File | null = null
  private currentCoverTone: CoverAnalysis | null = null

  constructor(private readonly ports: MeloPlayerSessionPorts) {
    this.ports.audioEngine.subscribe((event) => {
      this.handleAudioEngineEvent(event)
    })
  }

  readonly getSnapshot = (): MeloPlayerSessionState => this.state

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async selectAudioFile(file: File): Promise<void> {
    const selection = ++this.latestSelection
    ++this.playbackEpoch
    this.sourceFile = null
    this.currentCoverTone = null
    this.setState({
      screen: 'start',
      loadingFileName: file.name,
      errorMessage: null,
      song: null,
      theme: resolveTheme(this.state.theme.strategy, null),
    })
    this.ports.audioEngine.unload()

    let inspected: InspectedAudio
    try {
      inspected = await this.ports.mediaInspector.inspect(file)
    } catch {
      if (selection !== this.latestSelection) {
        return
      }

      this.showSelectionError(file.name)
      return
    }

    if (selection !== this.latestSelection) {
      return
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
        return
      }
    }

    let durationSeconds: number
    try {
      durationSeconds = (await this.ports.audioEngine.load(file)).durationSeconds
    } catch {
      if (selection !== this.latestSelection) {
        return
      }

      this.ports.audioEngine.unload()
      this.showSelectionError(file.name)
      return
    }

    if (selection !== this.latestSelection) {
      return
    }

    if (!isValidDuration(durationSeconds)) {
      this.ports.audioEngine.unload()
      this.showSelectionError(file.name)
      return
    }

    this.sourceFile = file
    this.currentCoverTone = coverAnalysis
    const trackInfo = createTrackInfo(file.name, inspected.tags)
    this.setState({
      screen: 'poster',
      loadingFileName: null,
      errorMessage: null,
      theme: resolveTheme(this.state.theme.strategy, coverAnalysis),
      song: {
        fileName: file.name,
        trackInfo,
        poster: createPosterCopy(trackInfo),
        playback: { status: 'ready', positionSeconds: 0, durationSeconds },
        cover,
        coverColorUnavailable,
      },
    })
  }

  setThemeStrategy(strategy: ThemeStrategy): void {
    this.setState({
      ...this.state,
      theme: resolveTheme(strategy, this.currentCoverTone),
    })
  }

  async play(): Promise<void> {
    const song = this.state.song
    if (this.state.screen !== 'poster' || song === null || song.playback.status === 'playing') {
      return
    }

    const selection = this.latestSelection
    const epoch = ++this.playbackEpoch
    let durationSeconds = song.playback.durationSeconds

    if (song.playback.status === 'ended') {
      this.ports.audioEngine.restart()
    } else if (song.playback.status === 'error') {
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
      this.setState({
        ...this.state,
        song: {
          ...song,
          playback: {
            ...song.playback,
            status: 'ended',
            positionSeconds: song.playback.durationSeconds,
          },
        },
      })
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

  samplePlaybackClock(): void {
    const song = this.state.song
    if (this.state.screen !== 'poster' || song === null || song.playback.status !== 'playing') {
      return
    }

    if (this.ports.audioEngine.isEnded()) {
      ++this.playbackEpoch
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
      return
    }

    const positionSeconds = clampPosition(
      this.ports.audioEngine.getCurrentTime(),
      song.playback.durationSeconds,
    )
    if (positionSeconds === song.playback.positionSeconds) {
      return
    }

    this.setState({
      ...this.state,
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
      screen: 'start',
      loadingFileName: null,
      errorMessage: `无法读取「${fileName}」的音频信息，请选择有效的本地音频文件后重试。`,
      song: null,
      theme: this.state.theme,
    })
  }

  private setState(next: MeloPlayerSessionState): void {
    this.state = next
    for (const listener of this.listeners) {
      listener()
    }
  }
}
