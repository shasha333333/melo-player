import type { LyricsFileReadResult, LyricsFileReader } from '../session/ports'

function hasBinaryControlCharacters(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    const allowedWhitespace = code === 0x09 || code === 0x0a || code === 0x0d
    const isC0Control = code < 0x20 && !allowedWhitespace
    const isDeleteOrC1Control = code >= 0x7f && code <= 0x9f
    if (isC0Control || isDeleteOrC1Control) {
      return true
    }
  }
  return false
}

function decodeLyricsBytes(bytes: Uint8Array): string | null {
  let encoding = 'utf-8'
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    encoding = 'utf-16le'
  } else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    encoding = 'utf-16be'
  }

  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

/**
 * Browser adapter that reads user-supplied lyric files without guessing an
 * encoding from the extension. UTF-8 (with or without BOM) and BOM-marked
 * UTF-16 are accepted; undecodable or binary data is rejected before it can
 * reach the session's atomic replacement boundary.
 */
export class TextLyricsFileReader implements LyricsFileReader {
  async read(file: File): Promise<LyricsFileReadResult> {
    let buffer: ArrayBuffer
    try {
      buffer = await file.arrayBuffer()
    } catch {
      return { ok: false, reason: 'unreadable' }
    }

    const text = decodeLyricsBytes(new Uint8Array(buffer))
    if (text === null || hasBinaryControlCharacters(text)) {
      return { ok: false, reason: 'not-text' }
    }

    return { ok: true, text }
  }
}
