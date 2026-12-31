import { shortcutAction } from '../config/shortcuts'
import { useEffect, useMemo, useSyncExternalStore } from 'react'

import type { RecordingFlowSnapshot, RecordingPlayback } from '../recording/recordingFlow'
import { ObsBackend } from '../recording/ObsBackend'
import {
  ObsRecordingFlow,
  type ObsCoverExport,
  type ObsRecordingMarkerTarget,
} from '../recording/obsRecordingFlow'

// Keep the local WebSocket password out of production bundles.
const configPath = '../recording/obsConfig.ts'
const localConfig = import.meta.env.DEV
  ? import.meta.glob<{
      OBS_RECORDING_CONFIG: { url: string; password: string; sceneName: string }
    }>('../recording/obsConfig.ts', { eager: true })[configPath]?.OBS_RECORDING_CONFIG
  : undefined

export interface UseObsRecordingFlowOptions {
  readonly playback: RecordingPlayback
  readonly setPureMode: (pure: boolean) => void
  /** OBS 输出文件名(不含扩展名);必须用 useCallback 保持稳定 */
  readonly outputName: () => string
  readonly captureRecordingMarker?: () => ObsRecordingMarkerTarget | null
  readonly captureCoverExport?: () => ObsCoverExport | null
}

export interface UseObsRecordingFlowResult {
  readonly snapshot: RecordingFlowSnapshot
  readonly locked: boolean
  readonly cursorHidden: boolean
  readonly start: () => void
  readonly cancel: () => void
  readonly dismissNotice: () => void
}

const waitForNextPaint = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve()
      })
    })
  })

/**
 * React glue for the OBS recording flow. Uses the one persistent OBS
 * connection config (no per-run inputs); fullscreen/pure mode and playback
 * locking mirror the internal recording flow.
 */
export function useObsRecordingFlow({
  playback,
  setPureMode,
  outputName,
  captureRecordingMarker,
  captureCoverExport,
}: UseObsRecordingFlowOptions): UseObsRecordingFlowResult {
  const flow = useMemo(
    () =>
      new ObsRecordingFlow({
        createBackend: () => new ObsBackend(localConfig),
        outputName,
        captureRecordingMarker,
        captureCoverExport,
        playback: {
          replay: () => playback.replay(),
          getStatus: () => playback.getStatus(),
          subscribe: (listener) => playback.subscribe(listener),
        },
        enterStageMode: async () => {
          if (document.fullscreenElement === null) {
            await document.documentElement.requestFullscreen()
          }
          setPureMode(true)
          await waitForNextPaint()
        },
        leaveStageMode: async () => {
          setPureMode(false)
          if (document.fullscreenElement !== null) {
            try {
              await document.exitFullscreen()
            } catch {
              // The browser may already have left fullscreen (for example on Esc).
            }
          }
        },
      }),
    [captureCoverExport, captureRecordingMarker, outputName, playback, setPureMode],
  )
  const snapshot = useSyncExternalStore(flow.subscribe, flow.getSnapshot)

  useEffect(() => {
    const handleFullscreenChange = (): void => {
      if (document.fullscreenElement === null) {
        flow.cancel()
      }
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (shortcutAction(event) === 'dismiss') {
        flow.cancel()
      }
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [flow])

  return {
    snapshot,
    locked: snapshot.phase !== 'idle',
    cursorHidden:
      snapshot.phase === 'preparing' ||
      snapshot.phase === 'recording' ||
      snapshot.phase === 'finishing',
    start: () => {
      void flow.start()
    },
    cancel: () => {
      flow.cancel()
    },
    dismissNotice: () => {
      flow.dismissNotice()
    },
  }
}
