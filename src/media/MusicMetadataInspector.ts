import { parseBlob } from 'music-metadata'

import type { AudioTagSnapshot, InspectedAudio, MediaInspector } from '../session/ports'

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

    const tags: AudioTagSnapshot = {
      ...(common.title === undefined ? {} : { title: common.title }),
      ...(common.artist === undefined ? {} : { artist: common.artist }),
      ...(common.album === undefined ? {} : { album: common.album }),
      ...(common.year === undefined ? {} : { year: String(common.year) }),
    }

    return { tags }
  }
}
