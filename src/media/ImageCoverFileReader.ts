import type { CoverFileReadResult, CoverFileReader } from '../session/ports'

import { supportedCoverType } from './coverFormats'

const IMAGE_EXTENSIONS: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}

function resolveMimeType(file: File): string | null {
  const declaredType = file.type.toLowerCase()
  if (supportedCoverType(declaredType)) {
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
