import type { CoverFileReadResult, CoverFileReader } from '../session/ports'

const IMAGE_TYPES: Readonly<Record<string, string>> = {
  'image/png': 'image/png',
  'image/jpeg': 'image/jpeg',
  'image/webp': 'image/webp',
}

const IMAGE_EXTENSIONS: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}

function resolveMimeType(file: File): string | null {
  const declaredType = IMAGE_TYPES[file.type.toLowerCase()]
  if (declaredType !== undefined) {
    return declaredType
  }

  const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
  return IMAGE_EXTENSIONS[extension] ?? null
}

export class ImageCoverFileReader implements CoverFileReader {
  async read(file: File): Promise<CoverFileReadResult> {
    if (file.size === 0) {
      return { ok: false, reason: 'empty' }
    }

    const mimeType = resolveMimeType(file)
    if (mimeType === null) {
      return { ok: false, reason: 'unsupported' }
    }

    const data = await file.arrayBuffer()
    if (data.byteLength === 0) {
      return { ok: false, reason: 'empty' }
    }

    return {
      ok: true,
      cover: { data: new Uint8Array(data), mimeType },
    }
  }
}
