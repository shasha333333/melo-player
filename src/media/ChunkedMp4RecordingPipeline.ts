import { Muxer, StreamTarget } from 'mp4-muxer'

import type { RecordingPipeline } from '../recording/recordingFlow'

export const RECORDING_OUTPUT_WIDTH = 3840
export const RECORDING_OUTPUT_HEIGHT = 2160
export const RECORDING_OUTPUT_FRAME_RATE = 60
export const RECORDING_VIDEO_BITS_PER_SECOND = 24_000_000
export const RECORDING_AUDIO_BITS_PER_SECOND = 192_000

export const RECORDING_VIDEO_ENCODER_CONFIG: VideoEncoderConfig = {
  codec: 'avc1.640034',
  width: RECORDING_OUTPUT_WIDTH,
  height: RECORDING_OUTPUT_HEIGHT,
  bitrate: RECORDING_VIDEO_BITS_PER_SECOND,
  framerate: RECORDING_OUTPUT_FRAME_RATE,
  hardwareAcceleration: 'prefer-hardware',
  latencyMode: 'realtime',
  avc: { format: 'avc' },
}

export const RECORDING_AUDIO_ENCODER_CONFIG: AudioEncoderConfig = {
  codec: 'mp4a.40.2',
  sampleRate: 48000,
  numberOfChannels: 2,
  bitrate: RECORDING_AUDIO_BITS_PER_SECOND,
}

interface TrackProcessorLike {
  readonly readable: ReadableStream<AudioData>
}

type TrackProcessorCtor = new (init: { track: MediaStreamTrack }) => TrackProcessorLike

interface ChunkedPipelineOptions {
  readonly displayStream: MediaStream
  readonly audioStream: MediaStream
  readonly onUnexpectedStop: (message: string) => void
}

interface PendingVideoChunk {
  readonly data: Uint8Array<ArrayBuffer>
  readonly type: 'key' | 'delta'
  readonly timestamp: number
  readonly meta?: EncodedVideoChunkMetadata
}

const TEMP_FILE_NAME = 'melo-recording-temp.mp4'
const WRITE_BATCH_BYTES = 64 * 1024

function waitForFirstFrame(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false
    const cleanup = (): void => {
      video.removeEventListener('loadeddata', check)
      video.removeEventListener('resize', check)
      video.removeEventListener('error', onError)
    }
    const finish = (action: () => void): void => {
      if (settled) {
        return
      }
      settled = true
      cleanup()
      action()
    }
    const check = (): void => {
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
        finish(resolve)
      }
    }
    const onError = (): void => {
      finish(() => reject(new Error('无法显示共享画面')))
    }
    video.addEventListener('loadeddata', check)
    video.addEventListener('resize', check)
    video.addEventListener('error', onError)
    video.play().catch(() => {
      finish(() => reject(new Error('无法播放共享画面')))
    })
    check()
  })
}

/**
 * Real-time 4K recording without MediaRecorder's in-memory MP4 buffer:
 * WebCodecs H.264 + AAC encoders feed an mp4-muxer fragmented stream whose
 * 64 KiB batches are written directly to an OPFS file while recording.
 * Only encoder-queued frames live in memory; the finished file is read back
 * through the OPFS File handle for the normal browser download.
 */
export class ChunkedMp4RecordingPipeline implements RecordingPipeline {
  private readonly video: HTMLVideoElement
  private readonly canvas: HTMLCanvasElement
  private readonly context: CanvasRenderingContext2D
  private readonly videoEncoder: VideoEncoder
  private readonly audioEncoder: AudioEncoder
  private readonly audioReader: ReadableStreamDefaultReader<AudioData>
  private readonly muxer: Muxer<StreamTarget>
  private readonly writable: FileSystemWritableFileStream
  private readonly fileHandle: FileSystemFileHandle
  private readonly displayTrack: MediaStreamTrack
  private readonly displayStream: MediaStream
  private readonly audioStream: MediaStream
  private readonly onUnexpectedStop: (message: string) => void

  private started = false
  private running = false
  private finishing = false
  private aborted = false
  private cleaned = false
  private stopReported = false
  private failure: Error | null = null
  private startTimeUs = 0
  private rafId: number | null = null
  private lastKeyframeUs = -Infinity
  private pendingVideoChunk: PendingVideoChunk | null = null
  private finishPromise: Promise<Blob> | null = null

  private constructor(
    options: ChunkedPipelineOptions,
    parts: {
      video: HTMLVideoElement
      canvas: HTMLCanvasElement
      context: CanvasRenderingContext2D
      videoEncoder: VideoEncoder
      audioEncoder: AudioEncoder
      audioReader: ReadableStreamDefaultReader<AudioData>
      muxer: Muxer<StreamTarget>
      writable: FileSystemWritableFileStream
      fileHandle: FileSystemFileHandle
      displayTrack: MediaStreamTrack
    },
  ) {
    this.onUnexpectedStop = options.onUnexpectedStop
    this.displayStream = options.displayStream
    this.audioStream = options.audioStream
    this.video = parts.video
    this.canvas = parts.canvas
    this.context = parts.context
    this.videoEncoder = parts.videoEncoder
    this.audioEncoder = parts.audioEncoder
    this.audioReader = parts.audioReader
    this.muxer = parts.muxer
    this.writable = parts.writable
    this.fileHandle = parts.fileHandle
    this.displayTrack = parts.displayTrack
  }

  static async create(options: ChunkedPipelineOptions): Promise<ChunkedMp4RecordingPipeline> {
    const displayTrack = options.displayStream.getVideoTracks()[0]
    if (displayTrack === undefined) {
      throw new Error('未获得可用的屏幕画面')
    }
    if (options.audioStream.getAudioTracks().length === 0) {
      throw new Error('无法从播放器音频管线获取录制音轨')
    }
    const TrackProcessor = (window as unknown as { MediaStreamTrackProcessor?: TrackProcessorCtor })
      .MediaStreamTrackProcessor
    if (TrackProcessor === undefined) {
      throw new Error('此浏览器没有 MediaStreamTrackProcessor，无法编码音轨')
    }
    if (
      !(await VideoEncoder.isConfigSupported(RECORDING_VIDEO_ENCODER_CONFIG)).supported ||
      !(await AudioEncoder.isConfigSupported(RECORDING_AUDIO_ENCODER_CONFIG)).supported
    ) {
      throw new Error('此浏览器不支持 4K H.264 + AAC 的 WebCodecs 编码')
    }

    const root = await navigator.storage.getDirectory()
    const fileHandle = await root.getFileHandle(TEMP_FILE_NAME, { create: true })
    const writable = await fileHandle.createWritable()
    let pipeline: ChunkedMp4RecordingPipeline | null = null

    const streamTarget = new StreamTarget({
      // Fragments hit the OPFS file repeatedly as the recording runs instead
      // of being accumulated in a JS Blob for the whole song.
      chunked: true,
      chunkSize: WRITE_BATCH_BYTES,
      onData: (data, position) => {
        const copy = new Uint8Array(data.byteLength)
        copy.set(data)
        void writable.write({ type: 'write', data: copy, position }).catch((error: unknown) => {
          pipeline?.reportFailure(
            new Error(
              `写入分片文件失败：${error instanceof Error ? error.message : String(error)}`,
            ),
          )
        })
      },
    })
    const muxer = new Muxer({
      target: streamTarget,
      video: {
        codec: 'avc',
        width: RECORDING_OUTPUT_WIDTH,
        height: RECORDING_OUTPUT_HEIGHT,
        frameRate: RECORDING_OUTPUT_FRAME_RATE,
      },
      audio: { codec: 'aac', numberOfChannels: 2, sampleRate: 48000 },
      fastStart: 'fragmented',
      minFragmentDuration: 1,
      firstTimestampBehavior: 'cross-track-offset',
    })

    const wrapError = (reason: string, error: unknown): Error =>
      new Error(`${reason}：${error instanceof Error ? error.message : String(error)}`)
    const videoEncoder = new VideoEncoder({
      output: (chunk, metadata) => {
        if (pipeline === null) {
          return
        }
        const data = new Uint8Array(chunk.byteLength)
        chunk.copyTo(data)
        pipeline.queueVideoChunk({
          data,
          type: chunk.type,
          timestamp: chunk.timestamp,
          meta: metadata,
        })
      },
      error: (error) => {
        pipeline?.reportFailure(wrapError('视频编码失败', error))
      },
    })
    const audioEncoder = new AudioEncoder({
      output: (chunk, metadata) => {
        if (pipeline === null) {
          return
        }
        // AudioData timestamps use the absolute performance.now() epoch while
        // video timestamps are relative to startTimeUs; normalize both tracks
        // onto the same timeline before handing them to the fragmented muxer.
        muxer.addAudioChunk(
          chunk,
          metadata,
          Math.max(0, Math.round(chunk.timestamp - pipeline.startTimeUs)),
        )
      },
      error: (error) => {
        pipeline?.reportFailure(wrapError('音频编码失败', error))
      },
    })

    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.tabIndex = -1
    video.setAttribute('aria-hidden', 'true')
    video.style.cssText =
      'position:fixed;left:-10000px;top:-10000px;width:1px;height:1px;opacity:0;pointer-events:none'
    video.srcObject = options.displayStream
    document.body.append(video)
    try {
      await waitForFirstFrame(video)
    } catch (error) {
      video.remove()
      await writable.abort().catch(() => {})
      throw error
    }

    const canvas = document.createElement('canvas')
    canvas.width = RECORDING_OUTPUT_WIDTH
    canvas.height = RECORDING_OUTPUT_HEIGHT
    canvas.style.display = 'none'
    document.body.append(canvas)
    const context = canvas.getContext('2d', { alpha: false })
    if (context === null) {
      video.remove()
      canvas.remove()
      await writable.abort().catch(() => {})
      throw new Error('无法创建录制画布')
    }

    const processor = new TrackProcessor({ track: options.audioStream.getAudioTracks()[0]! })
    pipeline = new ChunkedMp4RecordingPipeline(options, {
      video,
      canvas,
      context,
      videoEncoder,
      audioEncoder,
      audioReader: processor.readable.getReader(),
      muxer,
      writable,
      fileHandle,
      displayTrack,
    })
    return pipeline
  }

  start(): void {
    if (this.started || this.aborted || this.cleaned) {
      throw new Error('录制器尚未就绪')
    }
    this.videoEncoder.configure(RECORDING_VIDEO_ENCODER_CONFIG)
    this.audioEncoder.configure(RECORDING_AUDIO_ENCODER_CONFIG)
    this.started = true
    this.running = true
    this.startTimeUs = Math.round(performance.now() * 1000)
    this.rafId = requestAnimationFrame(this.drawFrame)
    void this.pumpAudio()
  }

  finish(): Promise<Blob> {
    if (this.finishPromise !== null) {
      return this.finishPromise
    }
    this.finishPromise = this.finalize()
    return this.finishPromise
  }

  private async finalize(): Promise<Blob> {
    if (this.finishing || this.aborted) {
      throw new Error('录制已结束')
    }
    this.finishing = true
    this.running = false
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    void this.audioReader.cancel().catch(() => {})
    try {
      if (!this.started) {
        throw new Error('录制尚未开始')
      }
      if (this.failure !== null) {
        throw this.failure
      }
      if (this.videoEncoder.state === 'configured') {
        await this.videoEncoder.flush()
      }
      this.flushPendingVideoChunk()
      if (this.videoEncoder.state === 'configured') {
        this.videoEncoder.close()
      }
      if (this.audioEncoder.state === 'configured') {
        await this.audioEncoder.flush()
      }
      if (this.audioEncoder.state === 'configured') {
        this.audioEncoder.close()
      }
      this.muxer.finalize()
      await this.writable.close()
      this.cleanupMedia()
      const file = await this.fileHandle.getFile()
      if (file.size === 0) {
        throw new Error('未生成有效的视频数据')
      }
      return file
    } catch (error) {
      this.cleanupMedia()
      await this.writable.abort().catch(() => {})
      throw error instanceof Error ? error : new Error('录制收尾失败')
    }
  }

  async abort(): Promise<void> {
    if (this.aborted) {
      return
    }
    this.aborted = true
    this.running = false
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    void this.audioReader.cancel().catch(() => {})
    for (const encoder of [this.videoEncoder, this.audioEncoder]) {
      try {
        if (encoder.state !== 'closed') {
          encoder.close()
        }
      } catch {
        // Encoder may already be closing because its output errored.
      }
    }
    try {
      await this.writable.abort()
    } catch {
      // The writable may already be closed/aborted after a write failure.
    }
    this.cleanupMedia()
  }

  private reportFailure(error: Error): void {
    if (this.failure === null) {
      this.failure = error
    }
    if (this.stopReported || this.finishing || this.aborted || this.cleaned) {
      return
    }
    this.stopReported = true
    this.onUnexpectedStop(error.message)
  }

  /**
   * Chrome's H.264 EncodedVideoChunks carry no duration, so each duration is
   * derived from the next chunk's timestamp; the last chunk gets one frame.
   */
  private queueVideoChunk(next: PendingVideoChunk): void {
    const previous = this.pendingVideoChunk
    if (previous !== null) {
      const duration = Math.max(1, Math.round(next.timestamp - previous.timestamp))
      this.muxer.addVideoChunkRaw(
        previous.data,
        previous.type,
        previous.timestamp,
        duration,
        previous.meta,
      )
    }
    this.pendingVideoChunk = next
  }

  private flushPendingVideoChunk(): void {
    const pending = this.pendingVideoChunk
    if (pending === null) {
      return
    }
    this.pendingVideoChunk = null
    const oneFrameDuration = Math.max(1, Math.round(1_000_000 / RECORDING_OUTPUT_FRAME_RATE))
    this.muxer.addVideoChunkRaw(
      pending.data,
      pending.type,
      pending.timestamp,
      oneFrameDuration,
      pending.meta,
    )
  }

  private readonly drawFrame = (): void => {
    if (!this.running) {
      return
    }
    try {
      if (this.displayTrack.readyState === 'ended') {
        this.reportFailure(new Error('屏幕共享已停止'))
        return
      }
      this.paint()
      if (this.videoEncoder.state === 'configured' && this.videoEncoder.encodeQueueSize <= 8) {
        const timestamp = Math.max(0, Math.round(performance.now() * 1000) - this.startTimeUs)
        const frame = new VideoFrame(this.canvas, { timestamp })
        const keyFrame = timestamp - this.lastKeyframeUs >= 2_000_000
        if (keyFrame) {
          this.lastKeyframeUs = timestamp
        }
        this.videoEncoder.encode(frame, { keyFrame })
        frame.close()
      }
    } catch (error) {
      this.reportFailure(
        new Error(`视频编码失败：${error instanceof Error ? error.message : String(error)}`),
      )
      return
    }
    this.rafId = requestAnimationFrame(this.drawFrame)
  }

  private paint(): void {
    const video = this.video
    const sourceWidth = video.videoWidth
    const sourceHeight = video.videoHeight
    if (sourceWidth <= 0 || sourceHeight <= 0) {
      return
    }
    const scale = Math.min(
      RECORDING_OUTPUT_WIDTH / sourceWidth,
      RECORDING_OUTPUT_HEIGHT / sourceHeight,
    )
    const drawWidth = Math.min(RECORDING_OUTPUT_WIDTH, Math.round(sourceWidth * scale))
    const drawHeight = Math.min(RECORDING_OUTPUT_HEIGHT, Math.round(sourceHeight * scale))
    const drawX = Math.floor((RECORDING_OUTPUT_WIDTH - drawWidth) / 2)
    const drawY = Math.floor((RECORDING_OUTPUT_HEIGHT - drawHeight) / 2)
    if (
      drawX !== 0 ||
      drawY !== 0 ||
      drawWidth !== RECORDING_OUTPUT_WIDTH ||
      drawHeight !== RECORDING_OUTPUT_HEIGHT
    ) {
      this.context.fillStyle = '#000000'
      this.context.fillRect(0, 0, RECORDING_OUTPUT_WIDTH, RECORDING_OUTPUT_HEIGHT)
    }
    this.context.drawImage(video, drawX, drawY, drawWidth, drawHeight)
  }

  private async pumpAudio(): Promise<void> {
    try {
      while (this.running) {
        const { value, done } = await this.audioReader.read()
        if (done) {
          break
        }
        try {
          if (this.running && this.audioEncoder.state === 'configured') {
            this.audioEncoder.encode(value)
          }
        } finally {
          value.close()
        }
      }
    } catch {
      if (this.running) {
        this.reportFailure(new Error('读取歌曲音轨失败'))
      }
    }
  }

  private cleanupMedia(): void {
    if (this.cleaned) {
      return
    }
    this.cleaned = true
    for (const stream of [this.displayStream, this.audioStream]) {
      for (const track of stream.getTracks()) {
        try {
          track.stop()
        } catch {
          // Already-ended tracks are fine to ignore here.
        }
      }
    }
    this.video.pause()
    this.video.srcObject = null
    this.video.remove()
    this.canvas.remove()
  }
}
