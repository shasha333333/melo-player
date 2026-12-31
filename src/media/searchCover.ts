import { config, type CoverSearchConfig } from '../config/runtime'
import type { OnlineCover } from '../session/ports'
import type { TrackInfo } from '../session/trackInfo'
import { readCoverLink } from './coverLink'

const fields = {
  albumFirst: ['album', 'title'], titleFirst: ['title', 'album'],
  album: ['album'], title: ['title'], off: [],
} as const

async function* candidates(track: TrackInfo, signal: AbortSignal, rules: CoverSearchConfig) {
  const seen = new Set<string>()
  for (const field of fields[rules.order]) {
    const term = track[field]
    if (!term || signal.aborted) continue
    const query = new URLSearchParams({
      term: rules.includeArtist && track.artist ? `${term} ${track.artist}` : term,
      entity: field === 'album' ? 'album' : 'song',
      limit: String(rules.limit),
    })
    let results: unknown
    try {
      const response = await fetch(`https://itunes.apple.com/search?${query}`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      if (!response.ok) continue
      results = (await response.json()).results
    } catch {
      continue
    }
    if (!Array.isArray(results)) continue
    for (const row of results.slice(0, rules.limit)) {
      if (signal.aborted) return
      const artwork = row?.artworkUrl100
      if (typeof artwork !== 'string' || !URL.canParse(artwork)) continue
      const image = new URL(artwork)
      if (image.protocol !== 'https:' || !image.hostname.endsWith('.mzstatic.com')) continue
      image.pathname = image.pathname.replace(/\/100x100bb\./, '/1200x1200bb.')
      if (seen.has(image.href)) continue
      seen.add(image.href)
      yield image.href
    }
  }
}

export async function* searchCover(
  track: TrackInfo,
  signal: AbortSignal,
  saved: string | null,
  rules = config.coverSearch,
): AsyncGenerator<OnlineCover> {
  // A saved URL may be a manual correction. Never overwrite it on a transient failure.
  for await (const link of saved ? [saved] : candidates(track, signal, rules)) {
    if (signal.aborted) return
    try {
      const { url, file } = await readCoverLink(link, signal)
      yield { url, cover: { data: new Uint8Array(await file.arrayBuffer()), mimeType: file.type } }
    } catch {
      if (signal.aborted) return
    }
  }
}
