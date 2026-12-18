import { parseBlob } from 'music-metadata'

import type {
  AudioTagSnapshot,
  CoverArtwork,
  InspectedAudio,
  MediaInspector,
} from '../session/ports'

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

    return { tags, ...(cover === undefined ? {} : { cover }) }
  }
}
