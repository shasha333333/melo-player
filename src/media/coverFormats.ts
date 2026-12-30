/** Types accepted for imported and locally cached cover artwork. */
export const COVER_LINK_LIMIT = 10 * 1024 * 1024
export const COVER_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const

export type CoverMime = keyof typeof COVER_TYPES

export function supportedCoverType(type: string | undefined): type is CoverMime {
  return !!type && Object.hasOwn(COVER_TYPES, type)
}

/** A server can send a generic MIME type or return an HTML error with status 200.
 * Only raster bytes go to the decoder. The decoder still checks the full image. */
export function identifyCover(bytes: Uint8Array): CoverMime | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.length < 12) return null
  const header = new DataView(bytes.buffer, bytes.byteOffset, 12)
  if (header.getUint32(0) === 0x89504e47 && header.getUint32(4) === 0x0d0a1a0a) return 'image/png'
  if (header.getUint32(0) === 0x52494646 && header.getUint32(8) === 0x57454250) return 'image/webp'
  return null
}
