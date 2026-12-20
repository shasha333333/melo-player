import type { PlaybackStatus } from '../session/MeloPlayerSession'
import { buildRecordingFileName } from './recordingFile'
import { formatRecordingFailure } from './recordingSupport'

export type RecordingPhase = 'idle' | 'requesting-screen' | 'preparing' | 'recording' | 'finishing'

export interface RecordingNotice {
  readonly kind: 'info' | 'success' | 'error'
  readonly message: string
  /** Non-blocking warning that does not change the outcome described by `message`. */
  readonly warning?: string
}

export interface RecordingFlowSnapshot {
  readonly phase: RecordingPhase
  readonly notice: RecordingNotice | null
}

export interface RecordingCapability {
  readonly supported: boolean
  readonly mimeType: string | null
  readonly message: string | null
}

export interface RecordingPlayback {
  replay(): Promise<PlaybackStatus | null>
  getStatus(): PlaybackStatus | null
  subscribe(listener: () => void): () => void
}

/** Browser recording pipeline; unit tests supply a deterministic fake. */
export interface RecordingPipeline {
  start(): void
  finish(): Promise<Blob>
  abort(): Promise<void>
}

export interface CreateRecordingPipelineOptions {
  readonly displayStream: MediaStream
  readonly audioStream: MediaStream
  readonly mimeType: string
  readonly onUnexpectedStop: (message: string) => void
}

export interface RecordingFlowDeps {
  readonly probe: () => RecordingCapability | Promise<RecordingCapability>
  readonly requestDisplayStream: () => Promise<MediaStream>
  readonly openPlaybackAudio: () => MediaStream | null
  readonly releasePlaybackAudio: () => void
  readonly playback: RecordingPlayback
  readonly enterStageMode: () => Promise<void>
  readonly leaveStageMode: () => Promise<void>
  readonly createPipeline: (options: CreateRecordingPipelineOptions) => Promise<RecordingPipeline>
  readonly saveRecording: (blob: Blob, fileName: string) => void
  readonly now: () => Date
  readonly title: () => string
}

interface ActiveRun {
  readonly id: number
  displayStream: MediaStream | null
  pipeline: RecordingPipeline | null
  audioOpened: boolean
  stageEntered: boolean
  playbackStarted: boolean
  startedAt: Date | null
  unsubscribePlayback: (() => void) | null
  finishing: boolean
  closed: boolean
}

class RecordingCancelledError extends Error {}

const isDisplayRequestCancelled = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) {
    return false
  }
  const name = (error as { readonly name?: unknown }).name
  return name === 'NotAllowedError' || name === 'AbortError'
}

const stopStreamTracks = (stream: MediaStream | null): void => {
  if (stream === null) {
    return
  }
  for (const track of stream.getTracks()) {
    try {
      track.stop()
    } catch {
      // Tracks can already be stopped; releasing the rest still matters.
    }
  }
}

const safeAbortPipeline = async (pipeline: RecordingPipeline): Promise<void> => {
  try {
    await pipeline.abort()
  } catch {
    // Cleanup is best-effort; the resulting notice already explains the abort.
  }
}

const failureReason = (error: unknown): string => {
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message
  }
  return '未知错误'
}

/**
 * Owns the one-click real-time recording journey: probe, capture permission,
 * fullscreen + pure stage, aligned playback from 0, lock, natural-end save,
 * cancellation and failure cleanup. Browser specifics are injected; the
 * authoritative stage/playback state stays in the view and session.
 */
export class ScreenRecordingFlow {
  private snapshot: RecordingFlowSnapshot = { phase: 'idle', notice: null }
  private readonly listeners = new Set<() => void>()
  private run: ActiveRun | null = null
  private nextRunId = 0

  constructor(private readonly deps: RecordingFlowDeps) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getSnapshot = (): RecordingFlowSnapshot => this.snapshot

  dismissNotice(): void {
    if (this.run === null && this.snapshot.notice !== null) {
      this.setSnapshot({ phase: 'idle', notice: null })
    }
  }

  async start(): Promise<void> {
    if (this.run !== null) {
      return
    }
    const playbackStatus = this.deps.playback.getStatus()
    if (playbackStatus === null) {
      return
    }
    if (playbackStatus === 'error') {
      this.setSnapshot({
        phase: 'idle',
        notice: {
          kind: 'error',
          message: formatRecordingFailure('当前歌曲无法播放，请先重试播放后再录制'),
        },
      })
      return
    }

    const capability = await this.deps.probe()
    if (!capability.supported || capability.mimeType === null) {
      this.setSnapshot({
        phase: 'idle',
        notice: {
          kind: 'error',
          message: capability.message ?? formatRecordingFailure('当前浏览器不支持 MP4 录制'),
        },
      })
      return
    }

    const run: ActiveRun = {
      id: ++this.nextRunId,
      displayStream: null,
      pipeline: null,
      audioOpened: false,
      stageEntered: false,
      playbackStarted: false,
      startedAt: null,
      unsubscribePlayback: null,
      finishing: false,
      closed: false,
    }
    this.run = run
    this.setSnapshot({ phase: 'requesting-screen', notice: null })

    try {
      let displayStream: MediaStream
      try {
        displayStream = await this.deps.requestDisplayStream()
      } catch (error) {
        if (run.closed || this.run !== run) {
          return
        }
        this.run = null
        this.setSnapshot({
          phase: 'idle',
          notice: isDisplayRequestCancelled(error)
            ? { kind: 'info', message: '已取消屏幕共享，未开始录制。' }
            : {
                kind: 'error',
                message: formatRecordingFailure('无法开始屏幕共享，请检查浏览器权限'),
              },
        })
        return
      }

      if (run.closed) {
        stopStreamTracks(displayStream)
        return
      }
      run.displayStream = displayStream
      if (displayStream.getVideoTracks().length === 0) {
        throw new Error('未获得可用的屏幕画面')
      }

      this.setSnapshot({ phase: 'preparing', notice: null })
      const audioStream = this.deps.openPlaybackAudio()
      if (audioStream === null || audioStream.getAudioTracks().length === 0) {
        throw new Error('无法从播放器音频管线获取录制音轨')
      }
      run.audioOpened = true

      await this.deps.enterStageMode()
      run.stageEntered = true
      if (run.closed) {
        await this.releaseStage(run)
        throw new RecordingCancelledError()
      }

      const pipeline = await this.deps.createPipeline({
        displayStream,
        audioStream,
        mimeType: capability.mimeType,
        onUnexpectedStop: (message) => {
          this.handleUnexpectedStop(run, message)
        },
      })
      if (run.closed) {
        await safeAbortPipeline(pipeline)
        return
      }
      run.pipeline = pipeline
      pipeline.start()
      run.startedAt = this.deps.now()
      run.unsubscribePlayback = this.deps.playback.subscribe(() => {
        this.handlePlaybackChange(run)
      })
      this.setSnapshot({ phase: 'recording', notice: null })

      const replayStatus = await this.deps.playback.replay()
      if (run.closed) {
        return
      }
      if (replayStatus !== 'playing' && replayStatus !== 'ended') {
        throw new Error('歌曲未能从头开始播放')
      }
      run.playbackStarted = true
      this.handlePlaybackChange(run)
    } catch (error) {
      if (run.closed || error instanceof RecordingCancelledError) {
        return
      }
      await this.abortRun(run, {
        kind: 'error',
        message: formatRecordingFailure(failureReason(error)),
      })
    }
  }

  /**
   * Single cancellation path for Escape and exiting fullscreen. It discards
   * the recording; it never saves a partial file. A pending share chooser is
   * left to the browser (its own cancel rejects getDisplayMedia).
   */
  cancel(): void {
    const run = this.run
    if (
      run === null ||
      run.closed ||
      run.finishing ||
      this.snapshot.phase === 'idle' ||
      this.snapshot.phase === 'requesting-screen'
    ) {
      return
    }
    void this.abortRun(run, { kind: 'info', message: '已取消录制，未保存视频。' })
  }

  private handlePlaybackChange(run: ActiveRun): void {
    if (this.run !== run || run.closed || run.finishing || !run.playbackStarted) {
      return
    }
    const status = this.deps.playback.getStatus()
    if (status === 'ended') {
      void this.completeRun(run)
    } else if (status === 'error') {
      void this.abortRun(run, {
        kind: 'error',
        message: formatRecordingFailure('歌曲播放中断'),
      })
    }
  }

  private handleUnexpectedStop(run: ActiveRun, message: string): void {
    if (this.run !== run || run.closed || run.finishing) {
      return
    }
    void this.abortRun(run, {
      kind: 'error',
      message: formatRecordingFailure(message),
    })
  }

  private async completeRun(run: ActiveRun): Promise<void> {
    if (run.closed || run.finishing) {
      return
    }
    run.finishing = true
    this.setSnapshot({ phase: 'finishing', notice: null })
    run.unsubscribePlayback?.()
    run.unsubscribePlayback = null

    const pipeline = run.pipeline
    if (pipeline === null) {
      run.finishing = false
      await this.abortRun(run, {
        kind: 'error',
        message: formatRecordingFailure('录制器尚未就绪'),
      })
      return
    }

    let blob: Blob
    try {
      blob = await pipeline.finish()
    } catch (error) {
      run.finishing = false
      await this.abortRun(run, {
        kind: 'error',
        message: formatRecordingFailure(failureReason(error)),
      })
      return
    }
    if (run.closed) {
      return
    }

    run.closed = true
    this.cleanupMedia(run)
    await this.releaseStage(run)
    if (this.run === run) {
      this.run = null
    }

    if (blob.size === 0) {
      this.setSnapshot({
        phase: 'idle',
        notice: {
          kind: 'error',
          message: formatRecordingFailure('未生成有效的视频数据'),
        },
      })
      return
    }

    const fileName = buildRecordingFileName(this.deps.title(), run.startedAt ?? this.deps.now())
    try {
      this.deps.saveRecording(blob, fileName)
    } catch {
      this.setSnapshot({
        phase: 'idle',
        notice: {
          kind: 'error',
          message: formatRecordingFailure('无法触发视频下载'),
        },
      })
      return
    }
    this.setSnapshot({
      phase: 'idle',
      notice: { kind: 'success', message: `录制完成，已自动下载 ${fileName}。` },
    })
  }

  private async abortRun(run: ActiveRun, notice: RecordingNotice): Promise<void> {
    if (run.closed) {
      return
    }
    run.closed = true
    run.unsubscribePlayback?.()
    run.unsubscribePlayback = null
    if (run.pipeline !== null) {
      await safeAbortPipeline(run.pipeline)
    }
    this.cleanupMedia(run)
    await this.releaseStage(run)
    if (this.run === run) {
      this.run = null
      this.setSnapshot({ phase: 'idle', notice })
    }
  }

  private cleanupMedia(run: ActiveRun): void {
    run.unsubscribePlayback?.()
    run.unsubscribePlayback = null
    stopStreamTracks(run.displayStream)
    if (run.audioOpened) {
      run.audioOpened = false
      try {
        this.deps.releasePlaybackAudio()
      } catch {
        // The audio graph may already be gone; there is nothing else to free.
      }
    }
  }

  private async releaseStage(run: ActiveRun): Promise<void> {
    if (!run.stageEntered) {
      return
    }
    run.stageEntered = false
    try {
      await this.deps.leaveStageMode()
    } catch {
      // Restoring the UI is best-effort; the notice still reports the result.
    }
  }

  private setSnapshot(next: RecordingFlowSnapshot): void {
    this.snapshot = next
    for (const listener of [...this.listeners]) {
      listener()
    }
  }
}
