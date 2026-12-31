import { shortcutAction } from '../config/shortcuts'
import { useEffect, useMemo, useSyncExternalStore } from 'react'

import type { RecordingAudioTap } from '../media/HtmlAudioEngine'
import {
  downloadRecordingBlob,
  probeRealtimeScreenRecording,
  requestRealtimeDisplayStream,
} from '../media/RealtimeScreenRecording'
import { ChunkedMp4RecordingPipeline } from '../media/ChunkedMp4RecordingPipeline'
import {
  ScreenRecordingFlow,
  type RecordingFlowSnapshot,
  type RecordingPlayback,
} from '../recording/recordingFlow'

export interface UseScreenRecordingFlowOptions {
  readonly playback: RecordingPlayback
  readonly audioTap: RecordingAudioTap
  readonly title: string
  readonly setPureMode: (pure: boolean) => void
}

export interface UseScreenRecordingFlowResult {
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
 * React glue for ScreenRecordingFlow. All browser adapters live behind the
 * flow's dependencies. The flow is rebuilt only if its inputs change; during
 * a run the title and the pure-mode setter stay fixed because the stage is
 * locked in pure mode, so the active controller remains the same instance.
 */
export function useScreenRecordingFlow({
  playback,
  audioTap,
  title,
  setPureMode,
}: UseScreenRecordingFlowOptions): UseScreenRecordingFlowResult {
  const flow = useMemo(
    () =>
      new ScreenRecordingFlow({
        probe: probeRealtimeScreenRecording,
        requestDisplayStream: requestRealtimeDisplayStream,
        openPlaybackAudio: () => audioTap.openRecordingAudioStream(),
        releasePlaybackAudio: () => audioTap.closeRecordingAudioStream(),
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
        createPipeline: (options) => ChunkedMp4RecordingPipeline.create(options),
        saveRecording: downloadRecordingBlob,
        now: () => new Date(),
        title: () => title,
      }),
    [audioTap, playback, setPureMode, title],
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
