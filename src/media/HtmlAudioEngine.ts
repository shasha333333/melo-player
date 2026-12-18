import type { AudioEngine, AudioEngineEvent, AudioLoadResult } from '../session/ports'

export class HtmlAudioEngine implements AudioEngine {
  private readonly audio: HTMLAudioElement
  private readonly listeners = new Set<(event: AudioEngineEvent) => void>()
  private objectUrl: string | null = null
  private abortPendingLoad: (() => void) | null = null
  private audioContext: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private frequencyData: Uint8Array<ArrayBuffer> | null = null
  private audioOutputReady = true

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
      const durationSeconds = await new Promise<number>((resolve, reject) => {
        let settled = false
        const cleanup = () => {
          this.audio.removeEventListener('loadedmetadata', handleLoadedMetadata)
          this.audio.removeEventListener('error', handleLoadError)
          if (this.abortPendingLoad === abort) {
            this.abortPendingLoad = null
          }
        }
        const finish = (action: () => void) => {
          if (settled) {
            return
          }
          settled = true
          cleanup()
          action()
        }
        const abort = () => {
          finish(() => {
            reject(new Error(`Audio load was superseded: ${file.name}`))
          })
        }
        const handleLoadedMetadata = () => {
          finish(() => {
            resolve(this.audio.duration)
          })
        }
        const handleLoadError = () => {
          finish(() => {
            reject(new Error(`The browser could not load audio: ${file.name}`))
          })
        }

        this.abortPendingLoad = abort
        this.audio.addEventListener('loadedmetadata', handleLoadedMetadata)
        this.audio.addEventListener('error', handleLoadError)
        this.audio.src = objectUrl
        this.audio.load()
      })

      if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
        throw new Error(`The browser could not determine an audio duration: ${file.name}`)
      }

      return { durationSeconds }
    } catch (error) {
      if (this.objectUrl === objectUrl) {
        this.unload()
      }
      throw error
    }
  }

  unload(): void {
    const abort = this.abortPendingLoad
    this.abortPendingLoad = null
    abort?.()

    this.audio.pause()
    this.audio.removeAttribute('src')
    this.audio.load()

    if (this.objectUrl !== null) {
      URL.revokeObjectURL(this.objectUrl)
      this.objectUrl = null
    }
  }

  async play(): Promise<void> {
    const context = this.ensureAudioGraph()
    if (context !== null && !this.audioOutputReady) {
      throw new Error('The audio output graph could not be connected.')
    }

    const startPromise = this.audio.play()
    if (context !== null && context.state !== 'running') {
      try {
        await context.resume()
      } catch (error) {
        this.audio.pause()
        void startPromise.catch(() => {})
        throw error
      }
    }
    await startPromise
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

  isEnded(): boolean {
    return this.audio.ended
  }

  getEnergy(): number {
    if (this.audio.paused || this.audio.ended) {
      return 0
    }

    const analyser = this.analyser
    const data = this.frequencyData
    if (analyser === null || data === null) {
      return 0
    }

    analyser.getByteFrequencyData(data)
    const bins = 18
    let sum = 0
    for (let index = 0; index < bins && index < data.length; index += 1) {
      sum += data[index]
    }
    return sum / bins / 255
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
    this.emit({ type: 'error' })
  }

  private emit(event: AudioEngineEvent): void {
    for (const listener of this.listeners) {
      listener(event)
    }
  }

  private ensureAudioGraph(): AudioContext | null {
    if (this.audioContext !== null) {
      return this.audioContext
    }

    let context: AudioContext
    try {
      context = new AudioContext()
    } catch {
      // Web Audio is optional: plain <audio> playback still works with zero energy.
      return null
    }

    let source: MediaElementAudioSourceNode
    try {
      source = context.createMediaElementSource(this.audio)
    } catch {
      // The element was never bound to this context, so it is safe to discard it.
      void context.close().catch(() => {})
      return null
    }

    // The element is now bound to this context for its lifetime. Retain the
    // context even if the analyser branch fails so playback can still reach
    // the destination; never retry createMediaElementSource on a second context.
    this.audioContext = context
    try {
      const analyser = context.createAnalyser()
      analyser.fftSize = 256
      source.connect(analyser)
      analyser.connect(context.destination)
      this.analyser = analyser
      this.frequencyData = new Uint8Array(analyser.frequencyBinCount)
      this.audioOutputReady = true
    } catch {
      this.analyser = null
      this.frequencyData = null
      try {
        source.connect(context.destination)
        this.audioOutputReady = true
      } catch {
        this.audioOutputReady = false
      }
    }

    return context
  }
}
