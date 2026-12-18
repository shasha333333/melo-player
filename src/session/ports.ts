export interface AudioTagSnapshot {
  readonly title?: string
  readonly artist?: string
  readonly album?: string
  readonly year?: string
}

export interface CoverArtwork {
  readonly data: Uint8Array
  readonly mimeType?: string
}

export interface RgbColor {
  readonly r: number
  readonly g: number
  readonly b: number
}

export interface CoverAnalysis {
  readonly averageRgb: RgbColor
  readonly luminance: number
}

export interface CoverAnalyzer {
  analyze(cover: CoverArtwork): Promise<CoverAnalysis>
}

export interface InspectedAudio {
  readonly tags: AudioTagSnapshot
  readonly cover?: CoverArtwork
}

export interface MediaInspector {
  inspect(file: File): Promise<InspectedAudio>
}

export interface AudioLoadResult {
  readonly durationSeconds: number
}

export type AudioEngineEvent = { readonly type: 'ended' } | { readonly type: 'error' }

export interface AudioEngine {
  load(file: File): Promise<AudioLoadResult>
  unload(): void
  play(): Promise<void>
  pause(): void
  restart(): void
  getCurrentTime(): number
  isEnded(): boolean
  subscribe(listener: (event: AudioEngineEvent) => void): () => void
}
