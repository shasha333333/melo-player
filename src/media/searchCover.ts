import { getToSimplified, type Converter } from './chineseText'
import { config, type CoverSearchConfig } from '../config/runtime'
import type { OnlineCover } from '../session/ports'
import type { TrackInfo } from '../session/trackInfo'
import { readCoverLink } from './coverLink'

const fields = {
  albumFirst: ['album', 'title'],
  titleFirst: ['title', 'album'],
  album: ['album'],
  title: ['title'],
  off: [],
} as const

type SearchField = 'album' | 'title'

type CoverSearchRules = CoverSearchConfig & {
  country?: string
  debug?: boolean
}

function logCoverSearch(
  enabled: boolean,
  level: 'info' | 'warn',
  event: string,
  meta: Record<string, unknown>,
) {
  if (!enabled && level === 'info') return
  const payload = { ts: new Date().toISOString(), event, ...meta }
  const line = `[coverSearch] ${event} ${JSON.stringify(payload)}`
  if (level === 'warn') {
    console.warn(line)
  } else {
    console.log(line)
  }
}

function normalizeText(value: string): string {
  return value
    .replace(/\s*[\(\[【（].*?[\)\]】）]/g, '')
    .replace(/\b(feat|ft)\.?\s+.*/i, '')
    .replace(/\s*(演唱会|演唱會|现场版|現場版|影音版|live|remastered)\s*$/gi, '')
    .trim()
}

function cleanComparable(value: string, toSimplified: Converter): string {
  return toSimplified(normalizeText(value))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
}

function isArtistMatch(
  targetArtist: string | undefined,
  resultArtist: unknown,
  toSimplified: Converter,
): boolean {
  if (!targetArtist || typeof resultArtist !== 'string') return true
  const a = cleanComparable(targetArtist, toSimplified)
  const b = cleanComparable(resultArtist, toSimplified)
  if (!a || !b) return true
  return a.includes(b) || b.includes(a)
}

function isTitleMatch(
  field: SearchField,
  targetTerm: string,
  row: Record<string, unknown>,
  toSimplified: Converter,
): boolean {
  const target = cleanComparable(targetTerm, toSimplified)
  if (!target) return true
  const candidate =
    field === 'album'
      ? (row.collectionName ?? row.trackName)
      : (row.trackName ?? row.collectionName)
  if (typeof candidate !== 'string') return true
  const normalized = cleanComparable(candidate, toSimplified)
  return normalized.includes(target) || target.includes(normalized)
}

async function queryItunes(
  params: {
    term: string
    entity: 'album' | 'song'
    limit: number
    country?: string
  },
  signal: AbortSignal,
  debug: boolean,
  onFailure: () => void,
): Promise<Record<string, unknown>[]> {
  const query = new URLSearchParams({
    term: params.term,
    media: 'music',
    entity: params.entity,
    limit: String(params.limit),
    ...(params.country ? { country: params.country } : {}),
  })
  const requestUrl = `https://itunes.apple.com/search?${query}`

  logCoverSearch(debug, 'info', 'query.start', {
    entity: params.entity,
    term: params.term,
    country: params.country ?? 'default',
    url: requestUrl,
  })

  try {
    const response = await fetch(requestUrl, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok) {
      onFailure()
      logCoverSearch(debug, 'warn', 'query.http_error', {
        status: response.status,
        url: requestUrl,
      })
      return []
    }
    const payload = (await response.json()) as { results?: unknown }
    if (!Array.isArray(payload?.results)) return []

    const rows = payload.results
      .slice(0, params.limit)
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))

    logCoverSearch(debug, 'info', 'query.results', {
      country: params.country ?? 'default',
      entity: params.entity,
      count: rows.length,
      sampled: rows.slice(0, 3).map((r) => ({
        artistName: r.artistName,
        collectionName: r.collectionName,
        trackName: r.trackName,
        artworkUrl100: r.artworkUrl100,
      })),
    })

    return rows
  } catch (err) {
    onFailure()
    logCoverSearch(debug, 'warn', 'query.fetch_error', {
      error: err instanceof Error ? err.message : String(err),
      url: requestUrl,
    })
    return []
  }
}

export interface CoverCandidate {
  url: string
  preview: string
  album: string
  artist: string
}

async function* candidates(
  track: TrackInfo, signal: AbortSignal, rules: CoverSearchRules, manual = false,
): AsyncGenerator<CoverCandidate> {
  const debug = rules.debug ?? true
  const toSimplified = await getToSimplified()
  const seen = new Set<string>()
  const artist = track.artist ? normalizeText(track.artist) : ''
  const countries: (string | undefined)[] = rules.country
    ? [rules.country]
    : [undefined, 'HK', 'TW']

  // Automatic lookup keeps the first matching batch. Manual lookup can fill
  // its gallery across several fields and regions, counting distinct artwork.
  const order = manual && rules.order === 'off' ? 'albumFirst' : rules.order
  let yielded = 0
  let failed = false

  for (const country of countries) {
    if (signal.aborted || (!manual && yielded > 0)) break

    for (const field of fields[order]) {
      if (signal.aborted || (!manual && yielded > 0)) break

      const rawTerm = track[field]
      if (!rawTerm) continue

      const term = normalizeText(rawTerm)
      if (!term) continue

      const useArtist = (rules.includeArtist ?? true) && Boolean(artist)
      const searchTerm = useArtist ? `${term} ${artist}` : term
      const entity = field === 'album' ? 'album' : 'song'

      const rows = await queryItunes(
        { term: searchTerm, entity, limit: manual ? Math.max(10, rules.limit * 2) : 5, country },
        signal,
        debug,
        () => { failed = true },
      )

      for (const record of rows) {
        if (signal.aborted) return

        const { artworkUrl100: artwork, artistName } = record

        const artistAlias = manual && typeof artistName === 'string' &&
          [artist, artistName].every(name => /^(周杰[伦倫]|jay\s*chou)$/i.test(name.trim()))
        if (useArtist && !artistAlias && !isArtistMatch(artist, artistName, toSimplified)) {
          logCoverSearch(debug, 'info', 'candidate.skip_artist', {
            country: country ?? 'default',
            expectedArtist: artist,
            actualArtist: artistName,
          })
          continue
        }

        if (!isTitleMatch(field, term, record, toSimplified)) {
          logCoverSearch(debug, 'info', 'candidate.skip_title', {
            country: country ?? 'default',
            expectedTerm: term,
            collectionName: record.collectionName,
            trackName: record.trackName,
          })
          continue
        }

        if (typeof artwork !== 'string' || !URL.canParse(artwork)) continue
        const image = new URL(artwork)
        if (image.protocol !== 'https:' || !image.hostname.endsWith('.mzstatic.com')) continue

        const preview = image.href.replace('/100x100bb.', '/300x300bb.')
        image.pathname = image.pathname.replace(/\/100x100bb\./, '/1200x1200bb.')
        // Apple can serve the same artwork through different regional CDN hosts.
        const identity = manual ? image.pathname : image.href
        if (seen.has(identity)) continue
        seen.add(identity)
        yielded += 1

        logCoverSearch(debug, 'info', 'candidate.yield', {
          country: country ?? 'default',
          field,
          artistName,
          collectionName: record.collectionName,
          href: image.href,
        })
        yield {
          url: image.href, preview,
          album: typeof record.collectionName === 'string' ? record.collectionName : term,
          artist: typeof artistName === 'string' ? artistName : artist,
        }
      }
    }
  }

  if (yielded === 0 && !signal.aborted) {
    if (manual && failed) throw Error('Cover search unavailable')
    logCoverSearch(debug, 'warn', 'candidates.empty', {
      order: rules.order,
      artist: track.artist,
      album: track.album,
      title: track.title,
    })
  }
}

export function searchCoverCandidates(track: TrackInfo, signal: AbortSignal) {
  return candidates(track, signal, { ...config.coverSearch, debug: false }, true)
}

export async function* searchCover(
  track: TrackInfo,
  signal: AbortSignal,
  saved: string | null,
  rules: CoverSearchRules = config.coverSearch,
): AsyncGenerator<OnlineCover> {
  const debug = rules.debug ?? true
  const useSaved = Boolean(saved)

  logCoverSearch(debug, 'info', 'searchCover.mode', {
    mode: useSaved ? 'saved' : 'search',
    saved: saved ?? null,
    order: rules.order,
    artist: track.artist,
    album: track.album,
    title: track.title,
  })

  for await (const candidate of saved ? [{ url: saved }] : candidates(track, signal, rules)) {
    const link = candidate.url
    if (signal.aborted) return
    try {
      logCoverSearch(debug, 'info', 'cover.fetch_start', { url: link, fromSaved: useSaved })
      const { url, file } = await readCoverLink(link, signal)
      const data = new Uint8Array(await file.arrayBuffer())
      logCoverSearch(debug, 'info', 'cover.fetch_ok', {
        url,
        mimeType: file.type,
        bytes: data.byteLength,
      })
      yield { url, cover: { data, mimeType: file.type } }
    } catch (err) {
      logCoverSearch(debug, 'warn', 'cover.fetch_error', {
        url: link,
        error: err instanceof Error ? err.message : String(err),
      })
      if (signal.aborted) return
    }
  }
}