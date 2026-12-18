import type { AudioTagSnapshot, InspectedAudio, MediaInspector } from './ports'

export type SessionScreen = 'start' | 'poster'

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
    readonly status: 'paused'
    readonly positionSeconds: number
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

export class MeloPlayerSession {
  private state: MeloPlayerSessionState = INITIAL_STATE
  private readonly listeners = new Set<() => void>()
  private latestSelection = 0

  constructor(private readonly ports: MeloPlayerSessionPorts) {}

  readonly getSnapshot = (): MeloPlayerSessionState => this.state

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async selectAudioFile(file: File): Promise<void> {
    const selection = ++this.latestSelection
    this.setState({
      screen: 'start',
      loadingFileName: file.name,
      errorMessage: null,
      song: null,
    })

    let inspected: InspectedAudio
    try {
      inspected = await this.ports.mediaInspector.inspect(file)
    } catch {
      if (selection !== this.latestSelection) {
        return
      }

      this.setState({
        screen: 'start',
        loadingFileName: null,
        errorMessage: `无法读取「${file.name}」的音频信息，请选择有效的本地音频文件后重试。`,
        song: null,
      })
      return
    }

    if (selection !== this.latestSelection) {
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
        playback: { status: 'paused', positionSeconds: 0 },
      },
    })
  }

  private setState(next: MeloPlayerSessionState): void {
    this.state = next
    for (const listener of this.listeners) {
      listener()
    }
  }
}
