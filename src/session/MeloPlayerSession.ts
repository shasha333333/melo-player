import type {
  AudioEngine,
  AudioEngineEvent,
  AudioTagSnapshot,
  InspectedAudio,
  MediaInspector,
} from './ports'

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

export interface LoadedSong {
  readonly fileName: string
  readonly trackInfo: TrackInfo
  readonly poster: PosterCopy
  readonly playback: {
    readonly status: PlaybackStatus
    readonly positionSeconds: number
    readonly durationSeconds: number
  }
}

export interface MeloPlayerSessionState {
  readonly screen: SessionScreen
  readonly loadingFileName: string | null
  readonly errorMessage: string | null
  readonly song: LoadedSong | null
}

export interface MeloPlayerSessionPorts {
  readonly mediaInspector: MediaInspector
  readonly audioEngine: AudioEngine
}

const INITIAL_STATE: MeloPlayerSessionState = {
  screen: 'start',
  loadingFileName: null,
  errorMessage: null,
  song: null,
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

export class MeloPlayerSession {
  private state: MeloPlayerSessionState = INITIAL_STATE
  private readonly listeners = new Set<() => void>()
  private latestSelection = 0
  private playbackCommand = 0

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
    ++this.playbackCommand
    this.setState({
      screen: 'start',
      loadingFileName: file.name,
      errorMessage: null,
      song: null,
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

    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      this.ports.audioEngine.unload()
      this.showSelectionError(file.name)
      return
    }

    const trackInfo = createTrackInfo(file.name, inspected.tags)
    this.setState({
      screen: 'poster',
      loadingFileName: null,
      errorMessage: null,
      song: {
        fileName: file.name,
        trackInfo,
        poster: createPosterCopy(trackInfo),
        playback: { status: 'ready', positionSeconds: 0, durationSeconds },
      },
    })
  }

  async play(): Promise<void> {
    const song = this.state.song
    if (this.state.screen !== 'poster' || song === null || song.playback.status === 'playing') {
      return
    }

    const selection = this.latestSelection
    const command = ++this.playbackCommand
    if (song.playback.status === 'ended') {
      this.ports.audioEngine.restart()
    }

    try {
      await this.ports.audioEngine.play()
    } catch {
      if (command !== this.playbackCommand || selection !== this.latestSelection) {
        return
      }

      const currentSong = this.state.song
      if (this.state.screen !== 'poster' || currentSong === null) {
        return
      }

      const positionSeconds = clampPosition(
        this.ports.audioEngine.getCurrentTime(),
        currentSong.playback.durationSeconds,
      )
      this.setState({
        ...this.state,
        errorMessage: `无法播放「${currentSong.fileName}」。请检查音频输出设备或重新选择文件后重试。`,
        song: {
          ...currentSong,
          playback: { ...currentSong.playback, status: 'error', positionSeconds },
        },
      })
      return
    }

    if (command !== this.playbackCommand || selection !== this.latestSelection) {
      return
    }

    const currentSong = this.state.song
    if (this.state.screen !== 'poster' || currentSong === null) {
      return
    }

    const positionSeconds = clampPosition(
      this.ports.audioEngine.getCurrentTime(),
      currentSong.playback.durationSeconds,
    )
    this.setState({
      ...this.state,
      errorMessage: null,
      song: {
        ...currentSong,
        playback: { ...currentSong.playback, status: 'playing', positionSeconds },
      },
    })
  }

  pause(): void {
    const song = this.state.song
    if (this.state.screen !== 'poster' || song === null || song.playback.status !== 'playing') {
      return
    }

    ++this.playbackCommand
    this.ports.audioEngine.pause()
    const positionSeconds = clampPosition(
      this.ports.audioEngine.getCurrentTime(),
      song.playback.durationSeconds,
    )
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
    if (this.state.screen !== 'poster' || song === null || song.playback.status !== 'playing') {
      return
    }

    if (event.type === 'ended') {
      ++this.playbackCommand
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

    ++this.playbackCommand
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

  private showSelectionError(fileName: string): void {
    this.setState({
      screen: 'start',
      loadingFileName: null,
      errorMessage: `无法读取「${fileName}」的音频信息，请选择有效的本地音频文件后重试。`,
      song: null,
    })
  }

  private setState(next: MeloPlayerSessionState): void {
    this.state = next
    for (const listener of this.listeners) {
      listener()
    }
  }
}
