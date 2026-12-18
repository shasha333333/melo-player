import { parseBlob } from 'music-metadata'

import type {
  AudioTagSnapshot,
  CoverArtwork,
  EmbeddedLyrics,
  InspectedAudio,
  MediaInspector,
} from '../session/ports'

interface LyricsEntryLike {
  readonly text?: string
  readonly syncText: ReadonlyArray<{ readonly text: string; readonly timestamp?: number }>
}

function formatLrcTimestamp(timestampMs: number): string {
  const totalMs = Math.max(0, Math.round(timestampMs))
  const minutes = Math.floor(totalMs / 60_000)
  const seconds = Math.floor((totalMs % 60_000) / 1000)
  const millis = totalMs % 1000
  return `[${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}]`
}

function rebuildRawLyrics(entry: LyricsEntryLike): string | undefined {
  const timedLines = entry.syncText.filter(
    (line): line is { readonly text: string; readonly timestamp: number } =>
      typeof line.timestamp === 'number' && Number.isFinite(line.timestamp) && line.timestamp >= 0,
  )
  if (timedLines.length === 0) {
    return undefined
  }

  if (entry.text !== undefined) {
    let index = 0
    const rebuilt = entry.text.split(/\r\n?|\n/).map((line) => {
      const timed = timedLines[index]
      if (timed !== undefined && timed.text === line) {
        index += 1
        return `${formatLrcTimestamp(timed.timestamp)}${line}`
      }
      return line
    })
    if (index === timedLines.length) {
      return rebuilt.join('\n')
    }
  }

  return timedLines.map((line) => `${formatLrcTimestamp(line.timestamp)}${line.text}`).join('\n')
}

function extractEmbeddedLyrics(
  entries: readonly LyricsEntryLike[] | undefined,
): EmbeddedLyrics | undefined {
  if (entries === undefined || entries.length === 0) {
    return undefined
  }

  for (const entry of entries) {
    const rawText = rebuildRawLyrics(entry)
    if (rawText !== undefined && rawText.trim().length > 0) {
      return { rawText, synchronized: true }
    }
  }

  for (const entry of entries) {
    if (entry.text !== undefined && entry.text.trim().length > 0) {
      return {
        rawText: entry.text,
        synchronized: /\[\d{2}:\d{2}(?:\.\d{2,3})?\]/.test(entry.text),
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

    const lyrics = extractEmbeddedLyrics(common.lyrics)

    return {
      tags,
      ...(cover === undefined ? {} : { cover }),
      ...(lyrics === undefined ? {} : { lyrics }),
    }
  }
}
