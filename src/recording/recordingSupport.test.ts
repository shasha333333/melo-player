import { describe, expect, it } from 'vitest'

import {
  formatRecordingFailure,
  RECORDING_FALLBACK_ADVICE,
  RECORDING_UNSUPPORTED_MESSAGE,
} from './recordingSupport'

describe('recording failure copy', () => {
  it('always suggests OBS or a lower specification in failure copy', () => {
    expect(RECORDING_UNSUPPORTED_MESSAGE).toContain('OBS')
    expect(RECORDING_UNSUPPORTED_MESSAGE).toContain('降低规格')
    expect(formatRecordingFailure('屏幕共享已停止')).toBe(
      `录制失败：屏幕共享已停止。${RECORDING_FALLBACK_ADVICE}`,
    )
    expect(formatRecordingFailure('')).toContain('未知错误')
  })
})
