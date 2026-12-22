export interface SongQueueEntry {
  readonly fileName: string
  readonly title: string
}

export type SongQueueOrigin = 'single' | 'directory'

export type SongQueuePlayMode = 'sequential' | 'shuffle' | 'repeat-one'

export interface SongQueueState {
  readonly entries: readonly SongQueueEntry[]
  readonly currentIndex: number
  readonly loadingIndex: number | null
  readonly origin: SongQueueOrigin
  readonly notice: string | null
  readonly mode: SongQueuePlayMode
}

export const DEFAULT_SONG_QUEUE_PLAY_MODE: SongQueuePlayMode = 'sequential'

export const EMPTY_SONG_QUEUE: SongQueueState = {
  entries: [],
  currentIndex: -1,
  loadingIndex: null,
  origin: 'single',
  notice: null,
  mode: DEFAULT_SONG_QUEUE_PLAY_MODE,
}

const ARTIST_TITLE_SEPARATOR = /^(.+?)\s+[-–—−－]\s+(.+)$/u
const SUPPORTED_AUDIO_EXTENSIONS = new Set(['mp3', 'flac', 'm4a', 'aac', 'wav', 'ogg', 'opus'])
const NATURAL_FILE_NAME_COLLATOR = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
})

export function parseSongTitle(fileName: string): string {
  const trimmedName = fileName.trim()
  const extensionIndex = trimmedName.lastIndexOf('.')
  const withoutExtension = extensionIndex > 0 ? trimmedName.slice(0, extensionIndex) : trimmedName
  const stem = withoutExtension.trim()
  const match = ARTIST_TITLE_SEPARATOR.exec(stem)
  if (match === null) {
    return stem
  }
  const title = match[2].trim()
  return title === '' ? stem : title
}

export function isSupportedAudioFileName(fileName: string): boolean {
  const extensionIndex = fileName.lastIndexOf('.')
  if (extensionIndex <= 0 || extensionIndex === fileName.length - 1) {
    return false
  }
  return SUPPORTED_AUDIO_EXTENSIONS.has(fileName.slice(extensionIndex + 1).toLowerCase())
}

export function compareAudioFileNamesNaturally(left: string, right: string): number {
  const compared = NATURAL_FILE_NAME_COLLATOR.compare(left, right)
  if (compared !== 0) {
    return compared
  }
  return left < right ? -1 : left > right ? 1 : 0
}

export function sortAudioFilesNaturally(files: readonly File[]): File[] {
  return [...files].sort((left, right) => compareAudioFileNamesNaturally(left.name, right.name))
}

export function nextQueueIndexAfterEnd(
  mode: SongQueuePlayMode,
  currentIndex: number,
  entryCount: number,
): number | null {
  switch (mode) {
    case 'sequential': {
      const nextIndex = currentIndex + 1
      return currentIndex >= 0 && nextIndex < entryCount ? nextIndex : null
    }
    case 'shuffle':
    case 'repeat-one':
      return null
  }
}

export function createSingleSongQueue(
  fileName: string,
  notice: string | null = null,
): SongQueueState {
  return {
    entries: [{ fileName, title: parseSongTitle(fileName) }],
    currentIndex: 0,
    loadingIndex: null,
    origin: 'single',
    notice,
    mode: DEFAULT_SONG_QUEUE_PLAY_MODE,
  }
}

export function createDirectorySongQueue(
  fileNames: readonly string[],
  currentIndex: number,
): SongQueueState {
  return {
    entries: fileNames.map((fileName) => ({ fileName, title: parseSongTitle(fileName) })),
    currentIndex,
    loadingIndex: null,
    origin: 'directory',
    notice: null,
    mode: DEFAULT_SONG_QUEUE_PLAY_MODE,
  }
}
