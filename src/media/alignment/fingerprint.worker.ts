// A versioned digest of fixed-size chunk digests keeps peak memory independent of file size.
self.onmessage = async ({ data: file }: MessageEvent<File>) => {
  try {
    const size = 4 * 1024 * 1024
    const hashes = new Uint8Array(Math.ceil(file.size / size) * 32)
    for (let i = 0; i < file.size; i += size) {
      const bytes = await file.slice(i, i + size).arrayBuffer()
      hashes.set(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), i / size * 32)
    }
    self.postMessage(await crypto.subtle.digest('SHA-256', hashes))
  } catch { self.postMessage(null) }
}
export {}
