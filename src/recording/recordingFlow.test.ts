import { describe, expect, it, vi } from 'vitest'

import type { PlaybackStatus } from '../session/MeloPlayerSession'
import {
  ScreenRecordingFlow,
  type RecordingFlowDeps,
  type RecordingPlayback,
  type RecordingPipeline,
} from './recordingFlow'
import { formatRecordingFailure } from './recordingSupport'

const MIME = 'video/mp4;codecs=avc1.640034,mp4a.40.2'
const FIXED_DATE = new Date(2026, 11, 20, 12, 0, 0)

interface Deferred<T> {
  readonly promise: Promise<T>
  resolve(value: T): void
  reject(error: unknown): void
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function fakeStream(kind: 'video' | 'audio'): {
  stream: MediaStream
  stop: ReturnType<typeof vi.fn>
} {
  const stop = vi.fn()
  const track = { stop, kind }
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => (kind === 'video' ? [track] : []),
    getAudioTracks: () => (kind === 'audio' ? [track] : []),
  } as unknown as MediaStream
  return { stream, stop }
}

class FakePlayback implements RecordingPlayback {
  status: PlaybackStatus | null = 'paused'
  replayResult: PlaybackStatus | null = 'playing'
  readonly listeners = new Set<() => void>()
  readonly replay = vi.fn(async (): Promise<PlaybackStatus | null> => {
    this.status = this.replayResult
    this.emit()
    return this.status
  })

  readonly getStatus = (): PlaybackStatus | null => this.status

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  setStatus(status: PlaybackStatus): void {
    this.status = status
    this.emit()
  }

  private emit(): void {
    for (const listener of [...this.listeners]) {
      listener()
    }
  }
}

class FakePipeline implements RecordingPipeline {
  readonly finishDeferred = createDeferred<Blob>()
  readonly start = vi.fn()
  readonly finish = vi.fn(() => this.finishDeferred.promise)
  readonly abort = vi.fn(async () => {})
}

function createHarness(overrides: Partial<RecordingFlowDeps> = {}) {
  const events: string[] = []
  const phases: string[] = []
  const saved: Array<{ blob: Blob; fileName: string }> = []
  const display = fakeStream('video')
  const audio = fakeStream('audio')
  const playback = new FakePlayback()
  let pipeline: FakePipeline | null = null
  let onUnexpectedStop: ((message: string) => void) | null = null

  const deps: RecordingFlowDeps = {
    probe: vi.fn(() => ({ supported: true, mimeType: MIME, message: null })),
    requestDisplayStream: vi.fn(async () => {
      events.push('request-display')
      return display.stream
    }),
    openPlaybackAudio: vi.fn(() => {
      events.push('open-audio')
      return audio.stream
    }),
    releasePlaybackAudio: vi.fn(() => {
      events.push('release-audio')
    }),
    playback,
    enterStageMode: vi.fn(async () => {
      events.push('enter-stage')
    }),
    leaveStageMode: vi.fn(async () => {
      events.push('leave-stage')
    }),
    createPipeline: vi.fn(async (options) => {
      events.push('create-pipeline')
      onUnexpectedStop = options.onUnexpectedStop
      pipeline = new FakePipeline()
      const created = pipeline
      created.start.mockImplementation(() => {
        events.push('pipeline-start')
      })
      return created
    }),
    saveRecording: vi.fn((blob: Blob, fileName: string) => {
      events.push('save')
      saved.push({ blob, fileName })
    }),
    now: () => FIXED_DATE,
    title: () => 'Synthetic Dawn',
    ...overrides,
  }

  const flow = new ScreenRecordingFlow(deps)
  flow.subscribe(() => {
    phases.push(flow.getSnapshot().phase)
  })

  return {
    flow,
    deps,
    events,
    phases,
    saved,
    display,
    audio,
    playback,
    get pipeline(): FakePipeline {
      if (pipeline === null) {
        throw new Error('pipeline was not created')
      }
      return pipeline
    },
    triggerUnexpectedStop(message: string) {
      if (onUnexpectedStop === null) {
        throw new Error('pipeline was not created')
      }
      onUnexpectedStop(message)
    },
  }
}

const videoBlob = (): Blob => new Blob(['video-data'], { type: 'video/mp4' })

async function finishNaturally(harness: ReturnType<typeof createHarness>): Promise<void> {
  harness.playback.setStatus('ended')
  harness.pipeline.finishDeferred.resolve(videoBlob())
  await vi.waitFor(() => {
    expect(harness.flow.getSnapshot().phase).toBe('idle')
  })
}

describe('one-click screen recording flow', () => {
  it('runs share → stage → pipeline → replay, ends at the natural end, saves and restores', async () => {
    const harness = createHarness()
    await harness.flow.start()

    expect(harness.flow.getSnapshot().phase).toBe('recording')
    expect(harness.phases).toEqual(['requesting-screen', 'preparing', 'recording'])
    expect(harness.events).toEqual([
      'request-display',
      'open-audio',
      'enter-stage',
      'create-pipeline',
      'pipeline-start',
    ])
    expect(harness.playback.replay).toHaveBeenCalledTimes(1)
    expect(harness.saved).toHaveLength(0)

    await finishNaturally(harness)

    expect(harness.pipeline.finish).toHaveBeenCalledTimes(1)
    expect(harness.saved).toHaveLength(1)
    expect(harness.saved[0]?.fileName).toBe('Melo Player - Synthetic Dawn - 20261220-120000.mp4')
    expect(harness.saved[0]?.blob.type).toBe('video/mp4')
    expect(harness.flow.getSnapshot()).toEqual({
      phase: 'idle',
      notice: {
        kind: 'success',
        message: '录制完成，已自动下载 Melo Player - Synthetic Dawn - 20261220-120000.mp4。',
      },
    })
    expect(harness.phases).toEqual([
      'requesting-screen',
      'preparing',
      'recording',
      'finishing',
      'idle',
    ])
    expect(harness.deps.releasePlaybackAudio).toHaveBeenCalledTimes(1)
    expect(harness.deps.leaveStageMode).toHaveBeenCalledTimes(1)
    expect(harness.display.stop).toHaveBeenCalled()
    expect(harness.events.indexOf('release-audio')).toBeLessThan(
      harness.events.indexOf('leave-stage'),
    )
    expect(harness.events.indexOf('leave-stage')).toBeLessThan(harness.events.indexOf('save'))
  })

  it('ignores a second start while a run is active', async () => {
    const harness = createHarness()
    await harness.flow.start()
    await harness.flow.start()
    expect(harness.deps.requestDisplayStream).toHaveBeenCalledTimes(1)
    expect(harness.playback.replay).toHaveBeenCalledTimes(1)
  })

  it('fails before prompting when the capability probe is unsupported', async () => {
    const harness = createHarness({
      probe: vi.fn(() => ({
        supported: false,
        mimeType: null,
        message: '无法开始录制：浏览器不支持。建议改用 OBS 录屏，或降低规格后重试。',
      })),
    })
    await harness.flow.start()
    expect(harness.deps.requestDisplayStream).not.toHaveBeenCalled()
    expect(harness.flow.getSnapshot()).toEqual({
      phase: 'idle',
      notice: {
        kind: 'error',
        message: '无法开始录制：浏览器不支持。建议改用 OBS 录屏，或降低规格后重试。',
      },
    })
  })

  it('treats a cancelled share chooser as a non-destructive notice', async () => {
    const harness = createHarness({
      requestDisplayStream: vi.fn(async () => {
        throw Object.assign(new Error('Permission dismissed'), { name: 'NotAllowedError' })
      }),
    })
    await harness.flow.start()
    expect(harness.flow.getSnapshot()).toEqual({
      phase: 'idle',
      notice: { kind: 'info', message: '已取消屏幕共享，未开始录制。' },
    })
    expect(harness.deps.enterStageMode).not.toHaveBeenCalled()
    expect(harness.deps.createPipeline).not.toHaveBeenCalled()
    expect(harness.playback.replay).not.toHaveBeenCalled()
  })

  it('reports a non-cancellation share failure with OBS/lower-spec advice', async () => {
    const harness = createHarness({
      requestDisplayStream: vi.fn(async () => {
        throw Object.assign(new Error('no source'), { name: 'NotFoundError' })
      }),
    })
    await harness.flow.start()
    const notice = harness.flow.getSnapshot().notice
    expect(notice?.kind).toBe('error')
    expect(notice?.message).toContain('无法开始屏幕共享')
    expect(notice?.message).toContain('OBS')
    expect(notice?.message).toContain('降低规格')
  })

  it('refuses to start when the current song is in the playback-error state', async () => {
    const harness = createHarness()
    harness.playback.status = 'error'
    await harness.flow.start()
    expect(harness.deps.probe).not.toHaveBeenCalled()
    expect(harness.flow.getSnapshot().notice?.message).toContain('当前歌曲无法播放')
  })

  it('cleans media and reports a failure when entering fullscreen/pure mode fails', async () => {
    const harness = createHarness({
      enterStageMode: vi.fn(async () => {
        throw new Error('全屏被浏览器拒绝')
      }),
    })
    await harness.flow.start()
    expect(harness.flow.getSnapshot().phase).toBe('idle')
    expect(harness.flow.getSnapshot().notice).toEqual({
      kind: 'error',
      message: formatRecordingFailure('全屏被浏览器拒绝'),
    })
    expect(harness.deps.createPipeline).not.toHaveBeenCalled()
    expect(harness.deps.leaveStageMode).not.toHaveBeenCalled()
    expect(harness.deps.releasePlaybackAudio).toHaveBeenCalledTimes(1)
    expect(harness.display.stop).toHaveBeenCalled()
    expect(harness.playback.replay).not.toHaveBeenCalled()
  })

  it('aborts and frees everything when the song cannot start from the beginning', async () => {
    const harness = createHarness()
    harness.playback.replayResult = 'error'
    await harness.flow.start()
    expect(harness.flow.getSnapshot()).toEqual({
      phase: 'idle',
      notice: {
        kind: 'error',
        message: formatRecordingFailure('歌曲未能从头开始播放'),
      },
    })
    expect(harness.pipeline.abort).toHaveBeenCalledTimes(1)
    expect(harness.pipeline.finish).not.toHaveBeenCalled()
    expect(harness.saved).toHaveLength(0)
    expect(harness.deps.releasePlaybackAudio).toHaveBeenCalledTimes(1)
    expect(harness.deps.leaveStageMode).toHaveBeenCalledTimes(1)
  })

  it('discards everything on cancel, leaving no download and a clear notice', async () => {
    const harness = createHarness()
    await harness.flow.start()

    harness.flow.cancel()
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    expect(harness.flow.getSnapshot().notice).toEqual({
      kind: 'info',
      message: '已取消录制，未保存视频。',
    })
    expect(harness.pipeline.abort).toHaveBeenCalledTimes(1)
    expect(harness.pipeline.finish).not.toHaveBeenCalled()
    expect(harness.saved).toHaveLength(0)
    expect(harness.deps.releasePlaybackAudio).toHaveBeenCalledTimes(1)
    expect(harness.deps.leaveStageMode).toHaveBeenCalledTimes(1)

    harness.playback.setStatus('ended')
    await Promise.resolve()
    expect(harness.saved).toHaveLength(0)
  })

  it('does not allow cancel to interrupt a pending share chooser', async () => {
    const pending = createDeferred<MediaStream>()
    const harness = createHarness({
      requestDisplayStream: vi.fn(() => pending.promise),
    })
    const startPromise = harness.flow.start()
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('requesting-screen')
    })
    harness.flow.cancel()
    expect(harness.flow.getSnapshot().phase).toBe('requesting-screen')
    pending.reject(Object.assign(new Error('dismissed'), { name: 'AbortError' }))
    await startPromise
    expect(harness.flow.getSnapshot()).toEqual({
      phase: 'idle',
      notice: { kind: 'info', message: '已取消屏幕共享，未开始录制。' },
    })
    expect(harness.deps.enterStageMode).not.toHaveBeenCalled()
  })

  it('restores the stage when fullscreen resolves after a cancel was requested', async () => {
    const stage = createDeferred<void>()
    const harness = createHarness({
      enterStageMode: vi.fn(() => stage.promise),
    })
    const startPromise = harness.flow.start()
    await vi.waitFor(() => {
      expect(harness.deps.enterStageMode).toHaveBeenCalled()
    })
    harness.flow.cancel()
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    stage.resolve()
    await startPromise
    expect(harness.deps.leaveStageMode).toHaveBeenCalledTimes(1)
    expect(harness.deps.releasePlaybackAudio).toHaveBeenCalledTimes(1)
    expect(harness.deps.createPipeline).not.toHaveBeenCalled()
    expect(harness.saved).toHaveLength(0)
  })

  it('aborts with an error notice when the capture or encoder stops mid-recording', async () => {
    const harness = createHarness()
    await harness.flow.start()

    harness.triggerUnexpectedStop('屏幕共享已停止')
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    expect(harness.flow.getSnapshot().notice).toEqual({
      kind: 'error',
      message: formatRecordingFailure('屏幕共享已停止'),
    })
    expect(harness.pipeline.abort).toHaveBeenCalledTimes(1)
    expect(harness.pipeline.finish).not.toHaveBeenCalled()
    expect(harness.saved).toHaveLength(0)
    expect(harness.deps.releasePlaybackAudio).toHaveBeenCalledTimes(1)
    expect(harness.deps.leaveStageMode).toHaveBeenCalledTimes(1)
  })

  it('aborts with an error notice when playback fails during recording', async () => {
    const harness = createHarness()
    await harness.flow.start()

    harness.playback.setStatus('error')
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    expect(harness.flow.getSnapshot().notice).toEqual({
      kind: 'error',
      message: formatRecordingFailure('歌曲播放中断'),
    })
    expect(harness.pipeline.abort).toHaveBeenCalledTimes(1)
    expect(harness.saved).toHaveLength(0)
    expect(harness.deps.leaveStageMode).toHaveBeenCalledTimes(1)
  })

  it('reports an encoder finalization failure without downloading', async () => {
    const harness = createHarness()
    await harness.flow.start()

    harness.playback.setStatus('ended')
    harness.pipeline.finishDeferred.reject(new Error('未生成有效的视频数据'))
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    expect(harness.flow.getSnapshot().notice).toEqual({
      kind: 'error',
      message: formatRecordingFailure('未生成有效的视频数据'),
    })
    expect(harness.saved).toHaveLength(0)
    expect(harness.deps.releasePlaybackAudio).toHaveBeenCalledTimes(1)
    expect(harness.deps.leaveStageMode).toHaveBeenCalledTimes(1)
  })

  it('rejects an empty finished blob instead of pretending a download succeeded', async () => {
    const harness = createHarness()
    await harness.flow.start()
    harness.playback.setStatus('ended')
    harness.pipeline.finishDeferred.resolve(new Blob([]))
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    expect(harness.saved).toHaveLength(0)
    expect(harness.flow.getSnapshot().notice?.kind).toBe('error')
  })

  it('reports a failure when the download cannot be triggered', async () => {
    const harness = createHarness({
      saveRecording: vi.fn(() => {
        throw new Error('download blocked')
      }),
    })
    await harness.flow.start()
    harness.playback.setStatus('ended')
    harness.pipeline.finishDeferred.resolve(videoBlob())
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    expect(harness.flow.getSnapshot().notice?.kind).toBe('error')
    expect(harness.flow.getSnapshot().notice?.message).toContain('OBS')
    expect(harness.deps.leaveStageMode).toHaveBeenCalledTimes(1)
    expect(harness.deps.releasePlaybackAudio).toHaveBeenCalledTimes(1)
  })

  it('dismisses a notice only after returning to idle and clears it on the next start', async () => {
    const harness = createHarness({
      requestDisplayStream: vi.fn(async () => {
        throw Object.assign(new Error('dismissed'), { name: 'AbortError' })
      }),
    })
    await harness.flow.start()
    expect(harness.flow.getSnapshot().notice).not.toBeNull()
    harness.flow.dismissNotice()
    expect(harness.flow.getSnapshot().notice).toBeNull()
  })
})
