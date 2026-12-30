import { AtmosphereAudio } from '../atmosphere/AtmosphereAudio'
import type { AudioEngine, AudioEngineEvent, AudioLoadResult } from '../session/ports'

/**
 * A tap into the player's own audio graph for recording. Opening it never
 * replaces the speaker path; the same signal keeps being monitored locally.
 */
export interface RecordingAudioTap {
  openRecordingAudioStream(): MediaStream | null
  closeRecordingAudioStream(): void
}

export class HtmlAudioEngine implements AudioEngine, RecordingAudioTap {
  readonly atmosphere = new AtmosphereAudio()
  private readonly audio: HTMLAudioElement
  private readonly listeners = new Set<(event: AudioEngineEvent) => void>()
  private objectUrl: string | null = null
  private abortPendingLoad: (() => void) | null = null
  private audioContext: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private frequencyData: Uint8Array<ArrayBuffer> | null = null
  private audioOutputReady = true
  private audioGraphSource: AudioNode | null = null
  private recordingAudioDestination: MediaStreamAudioDestinationNode | null = null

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
    this.closeRecordingAudioStream()
    const abort = this.abortPendingLoad
    this.abortPendingLoad = null
    abort?.()

    this.audio.pause()
    this.atmosphere.reset()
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

    if (this.audio.paused) this.atmosphere.preparePlayback()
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
    this.atmosphere.markPositionChange()
  }

  seek(seconds: number): void {
    this.audio.currentTime = seconds
    this.atmosphere.markPositionChange()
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

  openRecordingAudioStream(): MediaStream | null {
    const context = this.ensureAudioGraph()
    if (context === null || this.audioGraphSource === null) {
      return null
    }
    if (this.recordingAudioDestination !== null) {
      return this.recordingAudioDestination.stream
    }

    try {
      const destination = context.createMediaStreamDestination()
      this.audioGraphSource.connect(destination)
      this.recordingAudioDestination = destination
      return destination.stream
    } catch {
      return null
    }
  }

  closeRecordingAudioStream(): void {
    const destination = this.recordingAudioDestination
    if (destination === null) {
      return
    }
    this.recordingAudioDestination = null
    if (this.audioGraphSource !== null) {
      try {
        this.audioGraphSource.disconnect(destination)
      } catch {
        // The destination may already be detached; dropping the reference is enough.
      }
    }
    for (const track of destination.stream.getTracks()) {
      try {
        track.stop()
      } catch {
        // Already-ended tracks are fine to ignore here.
      }
    }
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
      const output = this.atmosphere.attach(context, analyser, () => this.audio.currentTime)
      output.connect(context.destination)
      this.analyser = analyser
      this.audioGraphSource = output
      this.frequencyData = new Uint8Array(analyser.frequencyBinCount)
      this.audioOutputReady = true
    } catch {
      this.analyser = null
      this.frequencyData = null
      try {
        source.connect(context.destination)
        this.audioGraphSource = source
        this.audioOutputReady = true
      } catch {
        this.audioOutputReady = false
      }
    }

    return context
  }
}
