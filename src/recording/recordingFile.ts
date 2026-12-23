// eslint-disable-next-line no-control-regex -- control characters are illegal in Windows file names
const INVALID_FILENAME_CHARACTERS = /[<>:"/\\|?*\u0000-\u001F\u007F]+/g
const EDGE_DOTS_SPACES_OR_UNDERSCORES = /^[.\s_]+|[.\s_]+$/g
const MAX_TITLE_CHARACTERS = 120

export const RECORDING_TITLE_FALLBACK = '未命名歌曲'
export const RECORDING_EXTENSION = 'mp4'

/**
 * Cleans a song title for a Windows-safe recording file name: illegal
 * characters become underscores, leading/trailing dots, spaces and stray
 * underscores are stripped, and an empty result falls back to a fixed label.
 */
export function sanitizeRecordingTitle(title: string): string {
  const cleaned = title
    .normalize('NFC')
    .replace(INVALID_FILENAME_CHARACTERS, '_')
    .replace(EDGE_DOTS_SPACES_OR_UNDERSCORES, '')
    .slice(0, MAX_TITLE_CHARACTERS)
    .replace(EDGE_DOTS_SPACES_OR_UNDERSCORES, '')

  return cleaned === '' ? RECORDING_TITLE_FALLBACK : cleaned
}

/** Formats a local-time timestamp as `yyyyMMdd-HHmmss`. */
export function formatRecordingTimestamp(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  )
}

export function buildRecordingFileName(title: string, date: Date): string {
  return `Melo Player - ${sanitizeRecordingTitle(title)} - ${formatRecordingTimestamp(date)}.${RECORDING_EXTENSION}`
}

/** `专辑或单曲--艺人 - 曲名 (版本)`，不带扩展名（由 OBS 添加）。 */
export function buildObsFileName(track: {
  readonly title: string
  readonly artist?: string | undefined
  readonly album?: string | undefined
  readonly version?: string | undefined
}): string {
  // `%` 在 OBS 文件名格式里是占位符前缀
  const clean = (value: string): string => sanitizeRecordingTitle(value.replace(/%/g, '_'))

  const album = track.album?.trim() ? clean(track.album) : '单曲'
  const artist = track.artist?.trim() ? clean(track.artist) : '未知艺人'
  const version = track.version?.trim() ? ` (${clean(track.version)})` : ''

  return `${album}--${artist} - ${clean(track.title)}${version}`
}