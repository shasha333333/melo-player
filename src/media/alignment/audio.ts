import type { AlignmentSource } from '../../lyrics/alignment/contracts'

const fingerprints = new WeakMap<File, string>()
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), v => v.toString(16).padStart(2, '0')).join('')

async function fingerprint(file: File, signal: AbortSignal) {
  const known = fingerprints.get(file)
  if (known) return known
  const worker = new Worker(new URL('./fingerprint.worker.ts', import.meta.url), { type: 'module' })
  const result = await new Promise<ArrayBuffer>((resolve, reject) => {
    const fail = () => reject(new Error('无法读取音频指纹'))
    worker.onerror = fail
    worker.onmessage = e => e.data ? resolve(e.data) : fail()
    signal.addEventListener('abort', fail, { once: true })
    worker.postMessage(file)
  }).finally(() => worker.terminate())
  const id = hex(result)
  fingerprints.set(file, id)
  return id
}

export async function identify(source: AlignmentSource, signal: AbortSignal) {
  const id = await fingerprint(source.file, signal)
  const bytes = new TextEncoder().encode(source.lyrics.rawText)
  const lyrics = hex(await crypto.subtle.digest('SHA-256', bytes))
  return [id, 'v1', lyrics, source.offsetMs, source.durationMs].join(':')
}

export async function decode({ file, durationMs }: AlignmentSource, signal: AbortSignal) {
  if (!Number.isFinite(durationMs) || durationMs <= 0 || file.size * 2 + durationMs * 16 * 12 > 256 * 1024 ** 2)
    throw new Error('音频超出本机分析预算，已保留原计时')
  const bytes = await file.arrayBuffer()
  signal.throwIfAborted()
  const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes)
  signal.throwIfAborted()
  const pcm = new Float32Array(audio.length)
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c)
    for (let i = 0; i < audio.length; i++) pcm[i] += channel[i] / audio.numberOfChannels
  }
  return pcm
}
