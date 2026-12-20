export const RECORDING_FALLBACK_ADVICE = '建议改用 OBS 录屏，或降低规格后重试。'

export const RECORDING_UNSUPPORTED_MESSAGE = `无法开始录制：当前浏览器不支持录制 MP4（H.264 + AAC）视频。请使用最新版桌面 Chrome 或 Edge。${RECORDING_FALLBACK_ADVICE}`

export function formatRecordingFailure(reason: string): string {
  const trimmed = reason.trim().replace(/[。.]+$/, '')
  return `录制失败：${trimmed === '' ? '未知错误' : trimmed}。${RECORDING_FALLBACK_ADVICE}`
}
