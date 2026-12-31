import type { RememberedCover } from '../session/ports'
import type { TrackInfo } from '../session/trackInfo'
import { readCoverLink } from './coverLink'

export async function searchCover(
  { title, artist }: TrackInfo,
  signal: AbortSignal,
): Promise<RememberedCover | null> {
  const query = new URLSearchParams({
    term: artist ? `${title} ${artist}` : title,
    entity: 'song',
    limit: '1',
  })
  const response = await fetch(`https://itunes.apple.com/search?${query}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
  if (!response.ok) return null
  const artwork = (await response.json()).results?.[0]?.artworkUrl100
  if (typeof artwork !== 'string') return null
  const image = new URL(artwork)
  if (image.protocol !== 'https:' || !image.hostname.endsWith('.mzstatic.com')) return null
  image.pathname = image.pathname.replace(/\/100x100bb\./, '/1200x1200bb.')
  const { url, file } = await readCoverLink(image.href, signal)
  return { url, cover: { data: new Uint8Array(await file.arrayBuffer()), mimeType: file.type } }
}
