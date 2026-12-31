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

type Converter = (text: string) => string

// 仅作依赖缺失或加载失败时的最小去重兜底
const FALLBACK_T2S = new Map<string, string>([
  ['孫', '孙'],
  ['黃', '黄'],
  ['偉', '伟'],
  ['來', '来'],
  ['國', '国'],
  ['倫', '伦'],
  ['樂', '乐'],
  ['愛', '爱'],
  ['陳', '陈'],
  ['張', '张'],
  ['劉', '刘'],
  ['楊', '杨'],
  ['葉', '叶'],
  ['鍾', '钟'],
  ['龍', '龙'],
  ['雲', '云'],
  ['夢', '梦'],
  ['聲', '声'],
  ['聽', '听'],
  ['說', '说'],
  ['電', '电'],
  ['機', '机'],
  ['錄', '录'],
  ['現', '现'],
  ['場', '场'],
  ['專', '专'],
  ['輯', '辑'],
  ['臺', '台'],
  ['灣', '湾'],
  ['港', '港'],
  ['關', '关'],
  ['開', '开'],
  ['無', '无'],
  ['裡', '里'],
  ['後', '后'],
  ['為', '为'],
  ['們', '们'],
  ['這', '这'],
  ['個', '个'],
  ['會', '会'],
  ['對', '对'],
  ['時', '时'],
  ['過', '过'],
  ['還', '还'],
  ['點', '点'],
  ['發', '发'],
  ['見', '见'],
  ['實', '实'],
  ['經', '经'],
  ['問', '问'],
  ['題', '题'],
])

let converterPromise: Promise<Converter> | null = null

function fallbackSimplified(text: string): string {
  let out = ''
  for (const ch of text) {
    out += FALLBACK_T2S.get(ch) ?? ch
  }
  return out
}

let converterSource: 'opencc-js' | 'fallback' = 'fallback'

async function getToSimplified(): Promise<Converter> {
  if (converterPromise) return converterPromise

  converterPromise = (async () => {
    try {
      const mod = (await import('opencc-js')) as {
        Converter?: (opts: { from: string; to: string }) => (text: string) => string
        default?: { Converter?: (opts: { from: string; to: string }) => (text: string) => string }
      }
      const createConverter = mod.Converter ?? mod.default?.Converter
      if (typeof createConverter === 'function') {
        const converter = createConverter({ from: 'hk', to: 'cn' })
        converterSource = 'opencc-js'
        return (text: string) => converter(text)
      }
      throw new Error('Converter export not found')
    } catch (err) {
      converterSource = 'fallback'
      console.warn('[coverSearch] opencc-js fallback:', err instanceof Error ? err.message : String(err))
      return fallbackSimplified
    }
  })()

  return converterPromise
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
    logCoverSearch(debug, 'warn', 'query.fetch_error', {
      error: err instanceof Error ? err.message : String(err),
      url: requestUrl,
    })
    return []
  }
}

async function* candidates(track: TrackInfo, signal: AbortSignal, rules: CoverSearchRules) {
  const debug = rules.debug ?? true
  const toSimplified = await getToSimplified()
  const seen = new Set<string>()
  const artist = track.artist ? normalizeText(track.artist) : ''
  const countries: (string | undefined)[] = rules.country
    ? [rules.country]
    : [undefined, 'HK', 'TW']

  let yielded = 0

  for (const country of countries) {
    if (signal.aborted || yielded > 0) break

    for (const field of fields[rules.order]) {
      if (signal.aborted || yielded > 0) break

      const rawTerm = track[field]
      if (!rawTerm) continue

      const term = normalizeText(rawTerm)
      if (!term) continue

      const useArtist = (rules.includeArtist ?? true) && Boolean(artist)
      const searchTerm = useArtist ? `${term} ${artist}` : term
      const entity = field === 'album' ? 'album' : 'song'

      const rows = await queryItunes(
        { term: searchTerm, entity, limit: rules.limit, country },
        signal,
        debug,
      )

      for (const record of rows) {
        if (signal.aborted) return

        const { artworkUrl100: artwork, artistName } = record

        if (useArtist && !isArtistMatch(artist, artistName, toSimplified)) {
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

        image.pathname = image.pathname.replace(/\/100x100bb\./, '/1200x1200bb.')
        if (seen.has(image.href)) continue
        seen.add(image.href)
        yielded += 1

        logCoverSearch(debug, 'info', 'candidate.yield', {
          country: country ?? 'default',
          field,
          artistName,
          collectionName: record.collectionName,
          href: image.href,
        })
        yield image.href
      }
    }
  }

  if (yielded === 0 && !signal.aborted) {
    logCoverSearch(debug, 'warn', 'candidates.empty', {
      order: rules.order,
      artist: track.artist,
      album: track.album,
      title: track.title,
    })
  }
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

  for await (const link of useSaved && saved ? [saved] : candidates(track, signal, rules)) {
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