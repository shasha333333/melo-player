import type { RecordingCapability } from '../recording/recordingFlow'
import { RECORDING_UNSUPPORTED_MESSAGE } from '../recording/recordingSupport'
import {
  RECORDING_AUDIO_ENCODER_CONFIG,
  RECORDING_VIDEO_ENCODER_CONFIG,
} from './ChunkedMp4RecordingPipeline'

/**
 * Capability probe run before asking for the share permission. Only the
 * WebCodecs MP4 H.264 + AAC route is accepted; there is deliberately no WebM
 * or MediaRecorder fallback.
 */
export async function probeRealtimeScreenRecording(): Promise<RecordingCapability> {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.mediaDevices?.getDisplayMedia !== 'function' ||
    typeof navigator.storage?.getDirectory !== 'function'
  ) {
    return { supported: false, mimeType: null, message: RECORDING_UNSUPPORTED_MESSAGE }
  }
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof AudioEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof (window as unknown as { MediaStreamTrackProcessor?: unknown })
      .MediaStreamTrackProcessor === 'undefined'
  ) {
    return { supported: false, mimeType: null, message: RECORDING_UNSUPPORTED_MESSAGE }
  }
  try {
    const [videoSupport, audioSupport] = await Promise.all([
      VideoEncoder.isConfigSupported(RECORDING_VIDEO_ENCODER_CONFIG),
      AudioEncoder.isConfigSupported(RECORDING_AUDIO_ENCODER_CONFIG),
    ])
    if (!videoSupport.supported || !audioSupport.supported) {
      return { supported: false, mimeType: null, message: RECORDING_UNSUPPORTED_MESSAGE }
    }
  } catch {
    return { supported: false, mimeType: null, message: RECORDING_UNSUPPORTED_MESSAGE }
  }
  return { supported: true, mimeType: 'video/mp4;codecs=avc1.640034,mp4a.40.2', message: null }
}

interface RecordingDisplayMediaOptions extends DisplayMediaStreamOptions {
  readonly preferCurrentTab?: boolean
  readonly selfBrowserSurface?: 'include' | 'exclude'
  readonly surfaceSwitching?: 'include' | 'exclude'
  readonly systemAudio?: 'include' | 'exclude'
}

/**
 * Asks for a video-only capture of the chosen surface. Audio never comes from
 * here: the song's own Web Audio branch is the only recorded sound source.
 */
export function requestRealtimeDisplayStream(): Promise<MediaStream> {
  const videoConstraints = {
    width: { ideal: 3840 },
    height: { ideal: 2160 },
    frameRate: { ideal: 60, max: 60 },
    cursor: 'never',
  } as MediaTrackConstraints
  const options: RecordingDisplayMediaOptions = {
    video: videoConstraints,
    audio: false,
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
    systemAudio: 'exclude',
  }
  return navigator.mediaDevices.getDisplayMedia(options)
}

/** Triggers the browser's normal download for the completed local Blob. */
export function downloadRecordingBlob(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = fileName
  anchor.style.display = 'none'
  document.body.append(anchor)
  try {
    anchor.click()
  } finally {
    anchor.remove()
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl)
    }, 60_000)
  }
}
