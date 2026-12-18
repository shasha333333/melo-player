import { lyricsToLrc, parseBlob, type ILyricsTag } from 'music-metadata'

import { hasLrcTimestamps } from '../lyrics/lyrics'
import type {
  AudioTagSnapshot,
  CoverArtwork,
  EmbeddedLyrics,
  InspectedAudio,
  MediaInspector,
} from '../session/ports'

function extractEmbeddedLyrics(
  entries: readonly ILyricsTag[] | undefined,
  nativeRawText?: string,
): EmbeddedLyrics | undefined {
  if (nativeRawText !== undefined && nativeRawText.trim().length > 0) {
    return {
      rawText: nativeRawText,
      synchronized: hasLrcTimestamps(nativeRawText),
    }
  }

  if (entries === undefined || entries.length === 0) {
    return undefined
  }

  for (const entry of entries) {
    const rawText = lyricsToLrc(entry)
    if (rawText !== undefined && rawText.trim().length > 0) {
      return { rawText, synchronized: true }
    }
  }

  for (const entry of entries) {
    if (entry.text !== undefined && entry.text.trim().length > 0) {
      return {
        rawText: entry.text,
        synchronized: hasLrcTimestamps(entry.text),
      }
    }
  }

  return undefined
}

function findNativeLyrics(
  native: Readonly<
    Record<string, ReadonlyArray<{ readonly id?: string; readonly value?: unknown }>>
  >,
): string | undefined {
  for (const tags of Object.values(native)) {
    if (!Array.isArray(tags)) {
      continue
    }
    for (const tag of tags) {
      if (typeof tag !== 'object' || tag === null) {
        continue
      }
      const id = String((tag as { id?: unknown }).id ?? '').toUpperCase()
      const value = (tag as { value?: unknown }).value
      if (
        (id === 'LYRICS' || id === 'UNSYNCEDLYRICS' || id === 'USLT') &&
        typeof value === 'string' &&
        value.trim().length > 0
      ) {
        return value
      }
    }
  }
  return undefined
}

/**
 * Headers can be readable even when an audio payload is truncated. Decode a
 * throwaway copy in the browser so a damaged file never reaches the poster.
 */
async function assertBrowserCanDecode(file: File, expectedDurationSeconds?: number): Promise<void> {
  const bytes = await file.arrayBuffer()
  const context = new OfflineAudioContext(1, 1, 44_100)
  const decoded = await context.decodeAudioData(bytes)

  // Chromium may partially decode a truncated stream instead of rejecting it.
  // A materially shorter decoded duration means the advertised audio is incomplete.
  if (expectedDurationSeconds !== undefined && Number.isFinite(expectedDurationSeconds)) {
    const toleranceSeconds = Math.max(0.1, expectedDurationSeconds * 0.02)
    if (Math.abs(decoded.duration - expectedDurationSeconds) > toleranceSeconds) {
      throw new Error(`Incomplete audio data: ${file.name}`)
    }
  }
}

export class MusicMetadataInspector implements MediaInspector {
  async inspect(file: File): Promise<InspectedAudio> {
    const metadata = await parseBlob(file)
    const { common, format } = metadata

    if (
      format.container === undefined &&
      format.codec === undefined &&
      format.duration === undefined
    ) {
      throw new Error(`Unrecognized audio file: ${file.name}`)
    }

    await assertBrowserCanDecode(file, format.duration)

    const tags: AudioTagSnapshot = {
      ...(common.title === undefined ? {} : { title: common.title }),
      ...(common.artist === undefined ? {} : { artist: common.artist }),
      ...(common.album === undefined ? {} : { album: common.album }),
      ...(common.year === undefined ? {} : { year: String(common.year) }),
    }

    const pictures = common.picture ?? []
    const picture = pictures.find((candidate) => candidate.type === 'Cover (front)') ?? pictures[0]
    const cover: CoverArtwork | undefined =
      picture === undefined || picture.data.byteLength === 0
        ? undefined
        : {
            data: Uint8Array.from(picture.data),
            ...(picture.format.trim() === '' ? {} : { mimeType: picture.format }),
          }

    const lyrics = extractEmbeddedLyrics(common.lyrics, findNativeLyrics(metadata.native))

    return {
      tags,
      ...(cover === undefined ? {} : { cover }),
      ...(lyrics === undefined ? {} : { lyrics }),
    }
  }
}
