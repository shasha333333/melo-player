import type { CoverAnalysis } from '../theme/posterTheme'

export type { CoverAnalysis, RgbColor } from '../theme/posterTheme'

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

export interface OnlineCover {
  readonly url: string
  readonly cover: CoverArtwork
}

export interface CoverMemory {
  load(file: File): Promise<string | CoverArtwork | null>
  write(file: File, value: string | CoverArtwork | null): Promise<void>
}

export interface CoverAnalyzer {
  analyze(cover: CoverArtwork): Promise<CoverAnalysis>
}

export type CoverFileReadResult =
  | { readonly ok: true; readonly cover: CoverArtwork }
  | { readonly ok: false; readonly reason: 'empty' | 'unsupported' }

export interface CoverFileReader {
  read(file: File): Promise<CoverFileReadResult>
}

export interface ReducedMotionPreference {
  prefersReducedMotion(): boolean
  subscribe(listener: () => void): () => void
}

export interface EmbeddedLyrics {
  /** Original lyric text supplied for editing; LRC timestamps live in the text. */
  readonly rawText: string
  /** Whether the source tag declared synchronized lyrics. */
  readonly synchronized: boolean
}

export interface InspectedAudio {
  readonly tags: AudioTagSnapshot
  readonly cover?: CoverArtwork
  readonly lyrics?: EmbeddedLyrics
}

export interface MediaInspector {
  inspect(file: File): Promise<InspectedAudio>
}

export type LyricsFileReadResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: 'unreadable' | 'not-text' }

export interface LyricsFileReader {
  read(file: File): Promise<LyricsFileReadResult>
}

export type AudioFileSource = 'file-picker' | 'directory'

export type AudioDirectoryListing =
  { readonly ok: true; readonly files: readonly File[] } | { readonly ok: false }

export interface AudioDirectoryLister {
  listAudioFiles(): Promise<AudioDirectoryListing>
}

export type LyricsSidecarReadResult =
  | { readonly ok: true; readonly text: string | null }
  | { readonly ok: false; readonly reason: 'permission' | 'unreadable' }

export type LyricsSidecarWriteResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: 'permission' | 'unwritable' }

export interface LyricsSidecarStorage {
  read(audioFileName: string): Promise<LyricsSidecarReadResult>
  write(audioFileName: string, rawText: string): Promise<LyricsSidecarWriteResult>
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
  seek(seconds: number): void
  getCurrentTime(): number
  isEnded(): boolean
  /** Real-time audio energy in 0..1 while playing; 0 when the engine cannot supply it. */
  getEnergy(): number
  subscribe(listener: (event: AudioEngineEvent) => void): () => void
}

export interface AppearanceStorageSnapshot {
  readonly schemaVersion: 1
  readonly presets: ReadonlyArray<unknown>
  readonly workingAppearance: unknown
  readonly associatedPresetId: string | null
}

export type AppearanceStorageLoadResult =
  | { readonly ok: true; readonly snapshot: unknown | null }
  | { readonly ok: false; readonly reason: 'unreadable' }

export type AppearanceStorageWriteResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: 'unwritable' }

export interface AppearanceStorage {
  load(): AppearanceStorageLoadResult
  save(snapshot: AppearanceStorageSnapshot): AppearanceStorageWriteResult
}
