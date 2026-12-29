import type { AudioTagSnapshot } from './ports'

export interface TrackInfo {
  readonly title: string
  readonly artist?: string
  readonly album?: string
  readonly year?: string
  readonly subtitle?: string
  readonly serial?: string
}

export type TrackInfoField = 'title' | 'artist' | 'album' | 'year' | 'subtitle' | 'serial'

export interface PosterCopy {
  readonly title: string
  readonly artist?: string
  readonly year?: string
  readonly subtitle?: string
  readonly serial?: string
}

function cleanTag(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined
  }

  const normalized = value.trim()
  return normalized.length > 0 ? normalized : undefined
}

function titleFromFileName(fileName: string): string {
  const trimmed = fileName.trim()
  const extensionDot = trimmed.lastIndexOf('.')
  const withoutExtension = extensionDot > 0 ? trimmed.slice(0, extensionDot).trim() : trimmed
  return withoutExtension.length > 0 ? withoutExtension : trimmed
}

export function createTrackInfo(fileName: string, tags: AudioTagSnapshot): TrackInfo {
  const title = cleanTag(tags.title) ?? titleFromFileName(fileName)
  const artist = cleanTag(tags.artist)
  const album = cleanTag(tags.album)
  const year = cleanTag(tags.year)

  return {
    title,
    ...(artist === undefined ? {} : { artist }),
    ...(album === undefined ? {} : { album }),
    ...(year === undefined ? {} : { year }),
  }
}

export function createPosterCopy(trackInfo: TrackInfo): PosterCopy {
  const artist = cleanTag(trackInfo.artist)
  const year = cleanTag(trackInfo.year)
  const subtitle = cleanTag(trackInfo.subtitle) ?? cleanTag(trackInfo.album)
  const serial = cleanTag(trackInfo.serial)

  return {
    title: trackInfo.title,
    ...(artist === undefined ? {} : { artist }),
    ...(year === undefined ? {} : { year }),
    ...(subtitle === undefined ? {} : { subtitle }),
    ...(serial === undefined ? {} : { serial }),
  }
}

/**
 * Rebuild the editable song text after one field changed. Whitespace-only
 * input is missing text, so optional fields drop out instead of keeping an
 * empty string. A missing title falls back to the filename, never to the
 * original title tag of a song the user has already edited.
 */
export function editTrackInfo(
  previous: TrackInfo,
  field: TrackInfoField,
  rawValue: string,
  fileName: string,
): TrackInfo | null {
  const title =
    field === 'title' ? (cleanTag(rawValue) ?? titleFromFileName(fileName)) : previous.title
  const artist = cleanTag(field === 'artist' ? rawValue : previous.artist)
  const album = cleanTag(field === 'album' ? rawValue : previous.album)
  const year = cleanTag(field === 'year' ? rawValue : previous.year)
  const subtitle = cleanTag(field === 'subtitle' ? rawValue : previous.subtitle)
  const serial = cleanTag(field === 'serial' ? rawValue : previous.serial)

  const next: TrackInfo = {
    title,
    ...(artist === undefined ? {} : { artist }),
    ...(album === undefined ? {} : { album }),
    ...(year === undefined ? {} : { year }),
    ...(subtitle === undefined ? {} : { subtitle }),
    ...(serial === undefined ? {} : { serial }),
  }
  const fields: readonly TrackInfoField[] = [
    'title',
    'artist',
    'album',
    'year',
    'subtitle',
    'serial',
  ]
  return fields.some((key) => next[key] !== previous[key]) ? next : null
}
