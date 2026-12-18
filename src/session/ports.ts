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
