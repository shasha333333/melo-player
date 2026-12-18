export interface AudioTagSnapshot {
  readonly title?: string
  readonly artist?: string
  readonly album?: string
  readonly year?: string
}

export interface InspectedAudio {
  readonly tags: AudioTagSnapshot
}

export interface MediaInspector {
  inspect(file: File): Promise<InspectedAudio>
}

export interface AudioLoadResult {
  readonly durationSeconds: number
}

export type AudioEngineEvent =
  { readonly type: 'ended' } | { readonly type: 'error'; readonly error?: unknown }

export interface AudioEngine {
  load(file: File): Promise<AudioLoadResult>
  unload(): void
  play(): Promise<void>
  pause(): void
  restart(): void
  getCurrentTime(): number
  subscribe(listener: (event: AudioEngineEvent) => void): () => void
}
