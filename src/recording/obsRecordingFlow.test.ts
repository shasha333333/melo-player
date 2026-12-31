import { describe, expect, it, vi } from 'vitest'

import type { PlaybackStatus } from '../session/MeloPlayerSession'
import type { RecordingBackend } from './ObsBackend'
import {
  ObsRecordingFlow,
  type ObsRecordingFlowDeps,
  type ObsRecordingMarkerTarget,
} from './obsRecordingFlow'
import type { RecordingPlayback } from './recordingFlow'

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

function createHarness(
  overrides: Partial<RecordingBackend> = {},
  markerOptions: {
    readonly target?: ObsRecordingMarkerTarget | null
    readonly capture?: () => ObsRecordingMarkerTarget | null
  } = {},
) {
  const events: string[] = []
  const playback = new FakePlayback()
  const backend = {
    preflight: vi.fn(async () => {
      events.push('preflight')
    }),
    start: vi.fn(async () => {
      events.push('start')
    }),
    stop: vi.fn(async () => {
      events.push('stop')
      return { outputPath: 'D:/Recordings/full.mp4' }
    }),
    cancel: vi.fn(async () => {
      events.push('cancel')
      return { outputPath: 'D:/Recordings/partial.mp4' }
    }),
    dispose: vi.fn(() => {
      events.push('dispose')
    }),
    ...overrides,
  }
  const writeMarker = vi.fn(
    async (
      _outputPath: string,
    ): Promise<{ readonly ok: boolean; readonly reason?: 'permission' | 'unwritable' }> => {
      void _outputPath
      return { ok: true }
    },
  )
  const markerTarget: ObsRecordingMarkerTarget = { fileName: 'Fashion.flac', write: writeMarker }
  const captureRecordingMarker =
    markerOptions.capture ??
    vi.fn(() => (markerOptions.target !== undefined ? markerOptions.target : markerTarget))
  const deps: ObsRecordingFlowDeps = {
    outputName: () => 'test',
    createBackend: () => backend,
    playback,
    captureRecordingMarker,
    enterStageMode: vi.fn(async () => {
      events.push('enter-stage')
    }),
    leaveStageMode: vi.fn(async () => {
      events.push('leave-stage')
    }),
  }
  const flow = new ObsRecordingFlow(deps)
  const phases: string[] = []
  flow.subscribe(() => {
    phases.push(flow.getSnapshot().phase)
  })
  return { flow, deps, backend, playback, events, phases, writeMarker, markerTarget }
}

describe('OBS recording flow', () => {
  it('preflights, enters the clean stage, starts OBS, replays, stops at the end and reports the path', async () => {
    const harness = createHarness()
    await harness.flow.start()

    expect(harness.flow.getSnapshot()).toEqual({ phase: 'recording', notice: null })
    expect(harness.phases).toEqual(['requesting-screen', 'preparing', 'recording'])
    expect(harness.events).toEqual(['preflight', 'enter-stage', 'start'])
    expect(harness.playback.replay).toHaveBeenCalledTimes(1)

    harness.playback.setStatus('ended')
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })

    expect(harness.backend.stop).toHaveBeenCalledTimes(1)
    expect(harness.writeMarker).toHaveBeenCalledWith('D:/Recordings/full.mp4')
    expect(harness.backend.cancel).not.toHaveBeenCalled()
    expect(harness.backend.dispose).toHaveBeenCalledTimes(1)
    expect(harness.deps.leaveStageMode).toHaveBeenCalledTimes(1)
    expect(harness.flow.getSnapshot().notice).toEqual({
      kind: 'success',
      message: 'OBS 录制完成：D:/Recordings/full.mp4',
    })
    expect(harness.phases).toEqual([
      'requesting-screen',
      'preparing',
      'recording',
      'finishing',
      'idle',
    ])
    expect(harness.events.indexOf('stop')).toBeLessThan(harness.events.indexOf('dispose'))
    expect(harness.events.indexOf('dispose')).toBeLessThan(harness.events.indexOf('leave-stage'))
  })

  it('clears completed recordings at five seconds without dismissing a later error', async () => {
    vi.useFakeTimers()
    try {
      const { flow, playback, backend } = createHarness()
      const finish = async () => {
        await flow.start()
        playback.setStatus('ended')
        await vi.advanceTimersByTimeAsync(0)
        expect(flow.getSnapshot().notice?.kind).toBe('success')
      }
      await finish()
      await vi.advanceTimersByTimeAsync(4999)
      expect(flow.getSnapshot().notice?.kind).toBe('success')
      await vi.advanceTimersByTimeAsync(1)
      expect(flow.getSnapshot().notice).toBeNull()

      await finish()
      vi.mocked(backend.preflight).mockRejectedValueOnce(new Error('offline'))
      await flow.start()
      await vi.advanceTimersByTimeAsync(5000)
      expect(flow.getSnapshot().notice?.kind).toBe('error')
    } finally {
      vi.useRealTimers()
    }
  })

  it('reports preflight failures without entering fullscreen/pure mode or starting OBS', async () => {
    const harness = createHarness({
      preflight: vi.fn(async () => {
        throw new Error('OBS 正在录制,请先停止')
      }),
    })
    await harness.flow.start()
    expect(harness.flow.getSnapshot()).toEqual({
      phase: 'idle',
      notice: { kind: 'error', message: 'OBS 录制失败：OBS 正在录制,请先停止' },
    })
    expect(harness.deps.enterStageMode).not.toHaveBeenCalled()
    expect(harness.deps.leaveStageMode).not.toHaveBeenCalled()
    expect(harness.backend.start).not.toHaveBeenCalled()
    expect(harness.backend.dispose).toHaveBeenCalledTimes(1)
    expect(harness.playback.replay).not.toHaveBeenCalled()
  })

  it('stops a recording that failed to start and restores the stage', async () => {
    const harness = createHarness({
      start: vi.fn(async () => {
        throw new Error('OBS 启动录制超时')
      }),
    })
    await harness.flow.start()
    expect(harness.backend.cancel).toHaveBeenCalledTimes(1)
    expect(harness.deps.leaveStageMode).toHaveBeenCalledTimes(1)
    expect(harness.backend.dispose).toHaveBeenCalledTimes(1)
    expect(harness.flow.getSnapshot().phase).toBe('idle')
    expect(harness.flow.getSnapshot().notice).toEqual({
      kind: 'error',
      message: 'OBS 录制失败：OBS 启动录制超时。残留文件：D:/Recordings/partial.mp4，需手动删除',
    })
  })

  it('cancels and reports the residual file when playback fails mid-recording', async () => {
    const harness = createHarness()
    await harness.flow.start()
    harness.playback.setStatus('error')
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    expect(harness.backend.cancel).toHaveBeenCalledTimes(1)
    expect(harness.backend.stop).not.toHaveBeenCalled()
    expect(harness.writeMarker).not.toHaveBeenCalled()
    expect(harness.deps.leaveStageMode).toHaveBeenCalledTimes(1)
    expect(harness.backend.dispose).toHaveBeenCalledTimes(1)
    expect(harness.flow.getSnapshot().notice?.message).toContain('OBS 录制失败：歌曲播放中断')
    expect(harness.flow.getSnapshot().notice?.message).toContain(
      '残留文件：D:/Recordings/partial.mp4，需手动删除',
    )
  })

  it('cancels via Esc/fullscreen cleanup, leaves the partial file path and releases everything', async () => {
    const harness = createHarness()
    await harness.flow.start()
    harness.flow.cancel()
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    expect(harness.backend.cancel).toHaveBeenCalledTimes(1)
    expect(harness.backend.stop).not.toHaveBeenCalled()
    expect(harness.writeMarker).not.toHaveBeenCalled()
    expect(harness.backend.dispose).toHaveBeenCalledTimes(1)
    expect(harness.deps.leaveStageMode).toHaveBeenCalledTimes(1)
    expect(harness.flow.getSnapshot().notice).toEqual({
      kind: 'info',
      message: '已停止 OBS 录制，残留文件：D:/Recordings/partial.mp4，需手动删除。',
    })
  })

  it('handles cancel pressed while OBS is still starting, after start resolves', async () => {
    let resolveStart!: () => void
    const startPromise = new Promise<void>((resolve) => {
      resolveStart = resolve
    })
    const harness = createHarness({
      start: vi.fn(() => startPromise),
    })
    const startRun = harness.flow.start()
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('preparing')
    })
    await vi.waitFor(() => {
      expect(harness.backend.start).toHaveBeenCalled()
    })
    harness.flow.cancel()
    expect(harness.flow.getSnapshot().phase).toBe('finishing')
    resolveStart()
    await startRun
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    expect(harness.backend.cancel).toHaveBeenCalledTimes(1)
    expect(harness.backend.stop).not.toHaveBeenCalled()
    expect(harness.writeMarker).not.toHaveBeenCalled()
    expect(harness.deps.leaveStageMode).toHaveBeenCalledTimes(1)
    expect(harness.backend.dispose).toHaveBeenCalledTimes(1)
    expect(harness.flow.getSnapshot().notice?.message).toContain(
      '残留文件：D:/Recordings/partial.mp4',
    )
  })

  it('reports a stop failure instead of claiming success', async () => {
    const harness = createHarness({
      stop: vi.fn(async () => {
        throw new Error('OBS 停止录制超时')
      }),
    })
    await harness.flow.start()
    harness.playback.setStatus('ended')
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    expect(harness.flow.getSnapshot().notice).toEqual({
      kind: 'error',
      message: 'OBS 停止录制失败：OBS 停止录制超时。请在 OBS 中手动确认是否已停止。',
    })
    expect(harness.writeMarker).not.toHaveBeenCalled()
    expect(harness.deps.leaveStageMode).toHaveBeenCalledTimes(1)
    expect(harness.backend.dispose).toHaveBeenCalledTimes(1)
  })

  it('cancels OBS when the song cannot start from the beginning', async () => {
    const harness = createHarness()
    harness.playback.replayResult = 'error'
    await harness.flow.start()
    expect(harness.backend.cancel).toHaveBeenCalledTimes(1)
    expect(harness.deps.leaveStageMode).toHaveBeenCalledTimes(1)
    expect(harness.flow.getSnapshot().phase).toBe('idle')
    expect(harness.flow.getSnapshot().notice?.message).toContain('歌曲未能从头开始播放')
  })
  it('writes the .rec marker with the captured song target and OBS output path', async () => {
    const harness = createHarness()
    await harness.flow.start()
    expect(harness.deps.captureRecordingMarker).toHaveBeenCalledTimes(1)
    harness.playback.setStatus('ended')
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    expect(harness.writeMarker).toHaveBeenCalledTimes(1)
    expect(harness.writeMarker).toHaveBeenCalledWith('D:/Recordings/full.mp4')
    expect(harness.flow.getSnapshot().notice).toEqual({
      kind: 'success',
      message: 'OBS 录制完成：D:/Recordings/full.mp4',
    })
  })

  it('uses the marker target captured at start even if the current song changes later', async () => {
    const capture = vi.fn<() => ObsRecordingMarkerTarget | null>()
    const firstWrite = vi.fn(async () => ({ ok: true }))
    const secondWrite = vi.fn(async () => ({ ok: true }))
    capture.mockReturnValueOnce({ fileName: 'Fashion.flac', write: firstWrite })
    capture.mockReturnValue({ fileName: 'Other.flac', write: secondWrite })
    const harness = createHarness({}, { capture })
    await harness.flow.start()
    harness.playback.setStatus('ended')
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    expect(firstWrite).toHaveBeenCalledWith('D:/Recordings/full.mp4')
    expect(secondWrite).not.toHaveBeenCalled()
  })

  it('does not write a marker when OBS returns no outputPath and clearly says so', async () => {
    const harness = createHarness({
      stop: vi.fn(async () => ({})),
    })
    await harness.flow.start()
    harness.playback.setStatus('ended')
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    expect(harness.writeMarker).not.toHaveBeenCalled()
    expect(harness.flow.getSnapshot().notice).toEqual({
      kind: 'success',
      message: 'OBS 录制完成（OBS 未返回文件路径）。',
      warning: '未生成 .rec：OBS 未返回视频文件路径。',
    })
  })

  it('keeps the recording success status when writing the marker fails', async () => {
    const harness = createHarness()
    harness.writeMarker.mockResolvedValueOnce({ ok: false, reason: 'permission' })
    await harness.flow.start()
    harness.playback.setStatus('ended')
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    const notice = harness.flow.getSnapshot().notice
    expect(notice?.kind).toBe('success')
    expect(notice?.message).toBe('OBS 录制完成：D:/Recordings/full.mp4')
    expect(notice?.warning).toContain('.rec')
    expect(notice?.warning).toContain('写入失败')
  })

  it('keeps the recording success status when the marker writer throws', async () => {
    const harness = createHarness()
    harness.writeMarker.mockRejectedValueOnce(new Error('disk full'))
    await harness.flow.start()
    harness.playback.setStatus('ended')
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    expect(harness.flow.getSnapshot().notice?.kind).toBe('success')
    expect(harness.flow.getSnapshot().notice?.warning).toContain('.rec')
  })

  it('warns but still succeeds when the song was selected as a normal file without directory write access', async () => {
    const harness = createHarness({}, { target: { fileName: 'Fashion.flac', write: null } })
    await harness.flow.start()
    harness.playback.setStatus('ended')
    await vi.waitFor(() => {
      expect(harness.flow.getSnapshot().phase).toBe('idle')
    })
    expect(harness.writeMarker).not.toHaveBeenCalled()
    const notice = harness.flow.getSnapshot().notice
    expect(notice?.kind).toBe('success')
    expect(notice?.message).toBe('OBS 录制完成：D:/Recordings/full.mp4')
    expect(notice?.warning).toContain('无法自动生成')
  })
})

describe('cover export', () => {
  it('runs with the output path after a completed recording', async () => {
    const exportCover = vi.fn(async () => null)
    const playback = new FakePlayback()
    const flow = new ObsRecordingFlow({
      createBackend: () => ({
        preflight: async () => {},
        start: async () => {},
        stop: async () => ({ outputPath: 'D:/Videos/a.mp4' }),
        cancel: async () => ({}),
        dispose: () => {},
      }),
      playback,
      enterStageMode: async () => {},
      leaveStageMode: async () => {},
      outputName: () => 'a',
      captureCoverExport: () => exportCover,
    })
    await flow.start()
    playback.setStatus('ended')
    await vi.waitFor(() => expect(flow.getSnapshot().phase).toBe('idle'))
    expect(exportCover).toHaveBeenCalledWith('D:/Videos/a.mp4')
  })

  it('does not run when the recording is cancelled', async () => {
    const exportCover = vi.fn(async () => null)
    const flow = new ObsRecordingFlow({
      createBackend: () => ({
        preflight: async () => {},
        start: async () => {},
        stop: async () => ({}),
        cancel: async () => ({}),
        dispose: () => {},
      }),
      playback: new FakePlayback(),
      enterStageMode: async () => {},
      leaveStageMode: async () => {},
      outputName: () => 'a',
      captureCoverExport: () => exportCover,
    })
    await flow.start()
    flow.cancel()
    await vi.waitFor(() => expect(flow.getSnapshot().phase).toBe('idle'))
    expect(exportCover).not.toHaveBeenCalled()
  })
})
