import type { AudioEngine, AudioEngineEvent, AudioLoadResult } from '../session/ports'

export class HtmlAudioEngine implements AudioEngine {
  private readonly audio: HTMLAudioElement
  private readonly listeners = new Set<(event: AudioEngineEvent) => void>()
  private objectUrl: string | null = null

  constructor(audio: HTMLAudioElement = new Audio()) {
    this.audio = audio
    this.audio.preload = 'auto'
    this.audio.addEventListener('ended', this.handleEnded)
    this.audio.addEventListener('error', this.handleError)
  }

  async load(file: File): Promise<AudioLoadResult> {
    this.unload()
    const objectUrl = URL.createObjectURL(file)
    this.objectUrl = objectUrl

    try {
      await new Promise<void>((resolve, reject) => {
        const cleanup = () => {
          this.audio.removeEventListener('loadedmetadata', handleLoadedMetadata)
          this.audio.removeEventListener('error', handleLoadError)
        }
        const handleLoadedMetadata = () => {
          cleanup()
          resolve()
        }
        const handleLoadError = () => {
          cleanup()
          reject(new Error(`The browser could not load audio: ${file.name}`))
        }

        this.audio.addEventListener('loadedmetadata', handleLoadedMetadata)
        this.audio.addEventListener('error', handleLoadError)
        this.audio.src = objectUrl
        this.audio.load()
      })

      const { duration } = this.audio
      if (!Number.isFinite(duration) || duration <= 0) {
        throw new Error(`The browser could not determine an audio duration: ${file.name}`)
      }

      return { durationSeconds: duration }
    } catch (error) {
      this.unload()
      throw error
    }
  }

  unload(): void {
    this.audio.pause()
    this.audio.removeAttribute('src')
    this.audio.load()

    if (this.objectUrl !== null) {
      URL.revokeObjectURL(this.objectUrl)
      this.objectUrl = null
    }
  }

  play(): Promise<void> {
    return this.audio.play()
  }

  pause(): void {
    this.audio.pause()
  }

  restart(): void {
    this.audio.currentTime = 0
  }

  getCurrentTime(): number {
    return this.audio.currentTime
  }

  subscribe(listener: (event: AudioEngineEvent) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private readonly handleEnded = (): void => {
    this.emit({ type: 'ended' })
  }

  private readonly handleError = (): void => {
    this.emit({ type: 'error', error: this.audio.error })
  }

  private emit(event: AudioEngineEvent): void {
    for (const listener of this.listeners) {
      listener(event)
    }
  }
}
