import type { RecordingBackend } from './ObsBackend'
import type { RecordingFlowSnapshot, RecordingNotice, RecordingPlayback } from './recordingFlow'

export interface ObsRecordingFlowDeps {
  readonly createBackend: () => RecordingBackend
  readonly playback: RecordingPlayback
  readonly enterStageMode: () => Promise<void>
  readonly leaveStageMode: () => Promise<void>
  /** OBS 输出文件名,不含扩展名 */
  readonly outputName: () => string
  readonly captureRecordingMarker?: () => ObsRecordingMarkerTarget | null
  /** 开录时取一次歌曲快照；返回的函数在录制成功后执行，结果为警告文字或 null */
  readonly captureCoverExport?: () => ObsCoverExport | null
}

export type ObsCoverExport = (outputPath: string) => Promise<string | null>

export interface ObsRecordingMarkerTarget {
  readonly fileName: string
  readonly write:
    | ((outputPath: string) => Promise<{
        readonly ok: boolean
        readonly reason?: 'permission' | 'unwritable'
      }>)
    | null
}

interface ActiveObsRun {
  readonly backend: RecordingBackend
  marker: ObsRecordingMarkerTarget | null
  readonly coverExport: ObsCoverExport | null
  stageEntered: boolean
  startRequested: boolean
  starting: boolean
  started: boolean
  finishing: boolean
  cancelled: boolean
  closed: boolean
  playbackStarted: boolean
  unsubscribePlayback: (() => void) | null
}

const errorMessage = (error: unknown): string =>
  error instanceof Error && error.message.trim() !== '' ? error.message : '未知错误'

/**
 * OBS-backed recording flow with the same stage/lock/notice semantics as the
 * internal recording flow. The ObsBackend owns the WebSocket connection; this
 * class owns timing (fullscreen + pure stage → OBS start → replay from 0 → end),
 * cancellation, residual-file notices and cleanup.
 */
export class ObsRecordingFlow {
  private snapshot: RecordingFlowSnapshot = { phase: 'idle', notice: null }
  private readonly listeners = new Set<() => void>()
  private run: ActiveObsRun | null = null
  private noticeTimer?: ReturnType<typeof setTimeout>

  constructor(private readonly deps: ObsRecordingFlowDeps) {}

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
    if (this.deps.playback.getStatus() === null) {
      return
    }
    // 开录前取一次,避免录制中途歌曲信息变化
    const outputName = this.deps.outputName()
    const backend = this.deps.createBackend()
    const marker = this.deps.captureRecordingMarker?.() ?? null
    const run: ActiveObsRun = {
      backend,
      marker,
      coverExport: this.deps.captureCoverExport?.() ?? null,
      stageEntered: false,
      startRequested: false,
      starting: false,
      started: false,
      finishing: false,
      cancelled: false,
      closed: false,
      playbackStarted: false,
      unsubscribePlayback: null,
    }
    this.run = run
    this.setSnapshot({ phase: 'requesting-screen', notice: null })

    try {
      await backend.preflight()
      if (run.closed) {
        return
      }
      this.setSnapshot({ phase: 'preparing', notice: null })
      await this.deps.enterStageMode()
      run.stageEntered = true
      if (run.closed) {
        return
      }

      run.starting = true
      run.startRequested = true
      try {
        await backend.start(outputName)
      } finally {
        run.starting = false
      }
      if (run.closed) {
        if (!run.cancelled) {
          try {
            await backend.cancel()
          } catch {
            // Best-effort stop for a recording started after the run closed.
          }
          backend.dispose()
        }
        return
      }
      if (run.cancelled) {
        await this.finishCancel(run)
        return
      }
      run.started = true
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
      if (run.closed) {
        return
      }
      if (run.cancelled) {
        await this.finishCancel(run)
        return
      }
      let residualPath: string | undefined
      if (run.startRequested) {
        try {
          residualPath = (await backend.cancel()).outputPath
        } catch {
          // The failed start may not have created an OBS output at all.
        }
      }
      await this.endRun(run)
      this.setSnapshot({
        phase: 'idle',
        notice: {
          kind: 'error',
          message: `OBS 录制失败：${errorMessage(error)}${
            residualPath !== undefined && residualPath !== ''
              ? `。残留文件：${residualPath}，需手动删除`
              : ''
          }`,
        },
      })
    }
  }

  cancel(): void {
    const run = this.run
    if (run === null || run.closed || run.finishing || run.cancelled) {
      return
    }
    if (this.snapshot.phase === 'idle' || this.snapshot.phase === 'requesting-screen') {
      return
    }
    run.cancelled = true
    if (run.starting) {
      // Let the pending OBS start settle; the start continuation will stop it.
      this.setSnapshot({ phase: 'finishing', notice: null })
      return
    }
    void this.finishCancel(run)
  }

  private handlePlaybackChange(run: ActiveObsRun): void {
    if (this.run !== run || run.closed || run.finishing || run.cancelled || !run.playbackStarted) {
      return
    }
    const status = this.deps.playback.getStatus()
    if (status === 'ended') {
      void this.completeRun(run)
    } else if (status === 'error') {
      void this.abortRecording(run, '歌曲播放中断')
    }
  }

  private async completeRun(run: ActiveObsRun): Promise<void> {
    if (run.closed || run.finishing) {
      return
    }
    run.finishing = true
    this.setSnapshot({ phase: 'finishing', notice: null })
    run.unsubscribePlayback?.()
    run.unsubscribePlayback = null
    let outputPath: string | undefined
    try {
      outputPath = (await run.backend.stop()).outputPath
    } catch (error) {
      await this.endRun(run)
      this.setSnapshot({
        phase: 'idle',
        notice: {
          kind: 'error',
          message: `OBS 停止录制失败：${errorMessage(error)}。请在 OBS 中手动确认是否已停止。`,
        },
      })
      return
    }
    let warning: string | undefined
    if (outputPath === undefined || outputPath === '') {
      if (run.marker !== null) {
        warning = '未生成 .rec：OBS 未返回视频文件路径。'
      }
    } else if (run.marker !== null) {
      if (run.marker.write === null) {
        warning = '未生成 .rec：当前歌曲不是从已授权目录直接选择，无法自动生成录制标记。'
      } else {
        try {
          const markerResult = await run.marker.write(outputPath)
          if (!markerResult.ok) {
            warning =
              markerResult.reason === 'permission'
                ? '视频已保存，但 .rec 写入失败：授权目录没有写入权限。'
                : '视频已保存，但 .rec 写入失败：无法写入授权目录。'
          }
        } catch {
          warning = '视频已保存，但 .rec 写入失败：无法写入授权目录。'
        }
      }
    }
    if (run.coverExport !== null) {
      let coverWarning: string | null
      if (outputPath === undefined || outputPath === '') {
        coverWarning = '未导出封面：OBS 未返回视频文件路径。'
      } else {
        try {
          coverWarning = await run.coverExport(outputPath)
        } catch {
          coverWarning = '视频已保存，但封面导出失败。可在设置里手动导出。'
        }
      }
      if (coverWarning !== null) {
        warning = warning === undefined ? coverWarning : `${warning} ${coverWarning}`
      }
    }
    await this.endRun(run)
    this.setSnapshot({
      phase: 'idle',
      notice: {
        kind: 'success',
        message:
          outputPath !== undefined && outputPath !== ''
            ? `OBS 录制完成：${outputPath}`
            : 'OBS 录制完成（OBS 未返回文件路径）。',
        ...(warning !== undefined ? { warning } : {}),
      },
    })
  }

  private async abortRecording(run: ActiveObsRun, reason: string): Promise<void> {
    if (run.closed || run.finishing) {
      return
    }
    run.finishing = true
    run.unsubscribePlayback?.()
    run.unsubscribePlayback = null
    let residualPath: string | undefined
    let cancelError: string | null = null
    try {
      residualPath = (await run.backend.cancel()).outputPath
    } catch (error) {
      cancelError = errorMessage(error)
    }
    await this.endRun(run)
    this.setSnapshot({
      phase: 'idle',
      notice: {
        kind: 'error',
        message: `OBS 录制失败：${reason}。${
          cancelError !== null
            ? `停止 OBS 时出错：${cancelError}`
            : residualPath !== undefined && residualPath !== ''
              ? `残留文件：${residualPath}，需手动删除`
              : '请在 OBS 中确认录制已停止。'
        }`,
      },
    })
  }

  private async finishCancel(run: ActiveObsRun): Promise<void> {
    if (run.closed) {
      return
    }
    run.finishing = true
    run.unsubscribePlayback?.()
    run.unsubscribePlayback = null
    let outputPath: string | undefined
    let cancelError: string | null = null
    try {
      outputPath = (await run.backend.cancel()).outputPath
    } catch (error) {
      cancelError = errorMessage(error)
    }
    await this.endRun(run)
    const notice: RecordingNotice =
      cancelError !== null
        ? {
            kind: 'error',
            message: `已取消 OBS 录制，但停止 OBS 时出错：${cancelError}。请在 OBS 中确认录制已停止。`,
          }
        : {
            kind: 'info',
            message:
              outputPath !== undefined && outputPath !== ''
                ? `已停止 OBS 录制，残留文件：${outputPath}，需手动删除。`
                : '已停止 OBS 录制；OBS 未返回残留文件路径，请在 OBS 输出目录手动检查。',
          }
    this.setSnapshot({ phase: 'idle', notice })
  }

  private async endRun(run: ActiveObsRun): Promise<void> {
    run.closed = true
    run.finishing = true
    run.unsubscribePlayback?.()
    run.unsubscribePlayback = null
    try {
      run.backend.dispose()
    } catch {
      // The socket may already be disconnected.
    }
    if (run.stageEntered) {
      run.stageEntered = false
      try {
        await this.deps.leaveStageMode()
      } catch {
        // Restoring the stage is best-effort; the notice still reports the result.
      }
    }
    if (this.run === run) {
      this.run = null
    }
  }

  private setSnapshot(next: RecordingFlowSnapshot): void {
    clearTimeout(this.noticeTimer)
    if (next.notice?.kind === 'success') {
      this.noticeTimer = setTimeout(() => this.dismissNotice(), 5000)
    }
    this.snapshot = next
    for (const listener of [...this.listeners]) {
      listener()
    }
  }
}