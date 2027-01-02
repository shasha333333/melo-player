import type { LyricsState } from '../lyrics'

export interface AlignmentSource {
  file: File
  lyrics: Extract<LyricsState, { kind: 'timed' }>
  durationMs: number
  offsetMs: number
}

export interface AlignmentSessionPort {
  select(source: AlignmentSource | null): void
  position(ms: number, seek?: boolean): void
}

/** Half-open UTF-16 offsets in source text. Times are relative to the submitted clip. */
export interface Span {
  readonly estimated?: boolean
  readonly from: number
  readonly to: number
  readonly startMs: number
  readonly endMs: number
}

export interface LineWindow {
  timeMs: number
  text: string
  start: number
  end: number
  shift: number
}

export interface AlignmentRequest {
  readonly text: string
  readonly pcm: Float32Array
  readonly mode: 'base' | 'refine'
}

export interface EngineCapabilities {
  revision: string
  compatibleRevisions?: readonly string[]
  refine: boolean
}

export interface AlignmentEngine {
  connect(code: string, signal: AbortSignal): Promise<EngineCapabilities>
  /** A rejection skips just this line. A transport failure aborts the batch. */
  align(request: AlignmentRequest, signal: AbortSignal): Promise<readonly Span[] | { rejection: string }>
  disconnect(): void
}

export interface CachedLine {
  base: readonly Span[]
  refined?: readonly Span[]
}

export interface TimingCache {
  revision: string
  lines: Record<number, CachedLine>
}

export interface AlignmentStorage {
  read(key: string): Promise<TimingCache | undefined>
  write(key: string, value: TimingCache): Promise<void>
  clear(audioId: string): Promise<void>
}

export interface AlignmentPorts {
  engine: AlignmentEngine
  storage: AlignmentStorage
  identify(source: AlignmentSource, signal: AbortSignal): Promise<string>
  decode(source: AlignmentSource, signal: AbortSignal): Promise<Float32Array>
  preference(enabled: boolean): void
}

export interface TimedRange {
  text: string
  spans: readonly Span[]
}

export type Timeline = ReadonlyMap<number, TimedRange>

export interface AlignmentSnapshot {
  enabled: boolean
  connected: boolean
  canRefine: boolean
  busy: boolean
  locked: boolean
  message: string
  total: number
  done: number
  skipped: number
  failed: number
  volatile: boolean
  timeline: Timeline
}

export interface AlignmentControls {
  diagnostics(): string
  snapshot(): Readonly<AlignmentSnapshot>
  subscribe(listener: () => void): () => void
  enable(enabled: boolean): void
  connect(code: string): Promise<void>
  generate(mode?: AlignmentRequest['mode']): Promise<void>
  undo(): Promise<void>
  clear(): Promise<void>
  stop(): void
  lock(active: boolean): void
}
