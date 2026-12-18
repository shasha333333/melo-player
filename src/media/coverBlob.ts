import type { CoverArtwork } from '../session/ports'

export function coverToBlob(cover: CoverArtwork): Blob {
  return new Blob([new Uint8Array(cover.data)], {
    type: cover.mimeType ?? 'application/octet-stream',
  })
}
