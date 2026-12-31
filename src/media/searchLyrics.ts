import { config } from '../config/runtime'
import { getToSimplified } from './chineseText'
import { enhancedLinks, ttmlToLrc } from './enhancedLyrics'
import { hasInlineTiming } from '../lyrics/inlineStamps'
import { parseLyrics } from '../lyrics/lyrics'
import type { TrackInfo } from '../session/trackInfo'

const api = 'https://lrclib.net/api/'
const options = { credentials: 'omit', referrerPolicy: 'no-referrer' } as const

async function readLink(url: string, signal: AbortSignal) {
  const response = await fetch(url, { ...options, signal })
  if (!response.ok) throw Error()
  const text = await response.text()
  if (text.length > 1_000_000) throw Error()
  const raw = text.trimStart().startsWith('{') ? JSON.parse(text).syncedLyrics
    : /^\s*<(?:\?xml|tt\b)/i.test(text) ? ttmlToLrc(text) : text
  const lyrics = parseLyrics(typeof raw === 'string' ? raw : undefined)
  if (lyrics.kind !== 'timed') throw Error()
  return { lyrics, url }
}

export type LyricCandidate = {
  url: string
  source: string
  title: string
  artist: string
  album: string
  duration?: number
  lyrics: Extract<ReturnType<typeof parseLyrics>, { kind: 'timed' }>
  enhanced: boolean
  script: string
}

export type SearchMode = 'refresh' | 'enhanced' | 'auto'

function stripVersion(title: string) {
  // Require a separator before English tags so names like "Alive" stay intact.
  return title.replace(/(?:\s*[-–—(（【\[]\s*|\s+)(?:live(?:\s+[^)）]*)?|现场版?|現場版?|演唱[会會]版?|完整版|伴奏版?|remastered(?:\s+\d{4})?|remix|录音室版|錄音室版)[\])）】]?\s*$/i, '').trim() || title
}

const text = (value: unknown) => typeof value === 'string' ? value : ''

export async function searchLyrics(
  track: TrackInfo, cancel: AbortSignal, mode: SearchMode, duration: number, link?: string,
): Promise<LyricCandidate[]> {
  const rules = config.lyricsSearch
  const simplify = await getToSimplified()
  const normalize = (s: string) => simplify(s.normalize('NFKC')).toLowerCase().replace(/\s+/g, '')
  const queryTitle = rules.stripVersion ? stripVersion(track.title) : track.title
  const target = normalize(track.title)
  const limit = mode === 'auto' ? 1 : rules.limit
  const ranking = new Map<LyricCandidate, number>()
  function candidate(data: Omit<LyricCandidate, 'script' | 'enhanced'>) {
    const words = data.lyrics.lines.map(line => line.text).join('\n')
    const script = !/\p{Script=Han}/u.test(words) ? '' : simplify(words) === words ? '简体' : '含繁体'
    const result = { ...data, script, enhanced: hasInlineTiming(data.lyrics, duration) }
    const exact = normalize(data.title) === target
    const album = rules.matchAlbum && !!track.album && normalize(data.album) === normalize(track.album)
    const artist = !!track.artist && normalize(data.artist) === normalize(track.artist)
    const close = data.duration !== undefined && Math.abs(data.duration - duration) <= rules.tolerance
    ranking.set(result, Number(exact) * 32 + Number(artist) * 16 + Number(close) * 8 +
      Number(album) * 4 + Number(rules.preferSimplified && script === '简体'))
    return result
  }
  if (link) {
    const item = await readLink(link, AbortSignal.any([cancel, AbortSignal.timeout(12000)]))
    return [candidate({ ...item, source: '直链', title: track.title, artist: track.artist ?? '', album: track.album ?? '' })]
  }
  const order = mode === 'enhanced' ? 'enhanced' : rules.order
  const artist = rules.includeArtist ? track.artist : undefined
  async function standard(signal: AbortSignal) {
    const query = new URLSearchParams({ track_name: queryTitle })
    if (artist) query.set('artist_name', artist)
    const response = await fetch(api + 'search?' + query, { ...options, signal })
    if (!response.ok) throw Error('Search failed')
    const rows = await response.json()
    const results: LyricCandidate[] = []
    if (!Array.isArray(rows)) return results
    for (const row of rows) {
      if (!Number.isSafeInteger(row?.id) || typeof row.syncedLyrics !== 'string' ||
          row.syncedLyrics.length > 1_000_000) continue
      const lyrics = parseLyrics(row.syncedLyrics)
      if (lyrics.kind !== 'timed') continue
      const item = candidate({
        lyrics, url: api + 'get/' + row.id, source: 'LRCLIB',
        title: text(row.trackName) || track.title, artist: text(row.artistName), album: text(row.albumName),
        duration: Number.isFinite(row.duration) ? row.duration : undefined,
      })
      if (order === 'standard' && item.enhanced) continue
      if (mode === 'auto' && queryTitle !== track.title && normalize(item.title) !== target &&
          (item.duration === undefined || Math.abs(item.duration - duration) > rules.tolerance)) continue
      results.push(item)
    }
    return results
  }
  async function enhanced(signal: AbortSignal) {
    if (!artist && rules.includeArtist) return []
    const args = { title: track.title, artist, album: rules.matchAlbum ? track.album : undefined }
    let links = await enhancedLinks(args, signal)
    if (!links.length && queryTitle !== track.title && mode !== 'auto') {
      links = await enhancedLinks({ ...args, title: queryTitle }, signal)
    }
    const results: LyricCandidate[] = []
    let failed = false
    for (const record of links) {
      if (signal.aborted || results.length >= limit) break
      try {
        const item = candidate({ ...record, ...await readLink(record.url, signal), source: 'AMLL' })
        if (item.enhanced) results.push(item)
      } catch { failed = true }
    }
    if (failed && !results.length) throw Error('TTML unavailable')
    return results
  }
  const sources = order === 'enhanced' ? [enhanced] : order === 'standard' ? [standard]
    : order === 'standardFirst' ? [standard, enhanced] : [enhanced, standard]
  const results: LyricCandidate[] = []
  const seen = new Set<string>()
  let failed = false
  for (const source of sources) {
    cancel.throwIfAborted()
    try {
      const rows = await source(AbortSignal.any([cancel, AbortSignal.timeout(12000)]))
      rows.sort((a, b) => (ranking.get(b) ?? 0) - (ranking.get(a) ?? 0))
      for (const item of rows) {
        if (seen.has(item.lyrics.rawText)) continue
        seen.add(item.lyrics.rawText)
        results.push(item)
        if (results.length === limit) return results
      }
    } catch {
      cancel.throwIfAborted()
      failed = true
    }
  }
  if (failed && !results.length) throw Error('Lyrics search unavailable')
  return results
}
