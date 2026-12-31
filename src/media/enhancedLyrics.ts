import type { TrackInfo } from '../session/trackInfo'
import { getToSimplified } from './chineseText'

const root = 'https://raw.githubusercontent.com/amll-dev/amll-ttml-db/main/'
const indexUrl = root + 'metadata/raw-lyrics-index.jsonl'

function timestamp(value: string | null) {
  const match = /^(?:(\d+):)?(\d{1,3}):([0-5]\d)(?:\.(\d{1,3}))?$/.exec(value ?? '')
  if (!match) return null
  const minutes = Number(match[1] ?? 0) * 60 + Number(match[2])
  if (minutes > 999) return null
  return String(minutes).padStart(2, '0') + ':' + match[3] + '.' + (match[4] ?? '').padEnd(3, '0')
}

// A second line at the same timestamp carries the translation into the display layer.
export function ttmlToLrc(xml: string) {
  if (/<!DOCTYPE/i.test(xml)) throw Error('Invalid TTML')
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.documentElement.localName !== 'tt') throw Error('Invalid TTML')
  const lines: string[] = []
  for (const p of doc.getElementsByTagNameNS('*', 'p')) {
    const start = timestamp(p.getAttribute('begin'))
    if (!start) continue
    let text = ''
    let translation = ''
    for (const node of p.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.textContent ?? ''
        continue
      }
      if (!(node instanceof Element) || node.localName !== 'span') continue
      const role = node.getAttribute('ttm:role') ?? ''
      if (role === 'x-translation') translation = (node.textContent ?? '').replace(/\s+/g, ' ').trim()
      if (role && role !== 'x-lyric') continue
      const begin = timestamp(node.getAttribute('begin'))
      const content = node.textContent ?? ''
      if (begin && content.trim()) text += '<' + begin + '>'
      text += content
    }
    text = text.replace(/[\r\n]+/g, ' ').trim()
    if (text) {
      lines.push('[' + start + ']' + text)
      if (translation) lines.push('[' + start + ']' + translation)
    }
  }
  return lines.join('\n')
}

interface Entry {
  title: string
  artist: string
  album: string
  url: string
  names: string[]
}

let cached: { until: number; entries: Map<string, Entry[]> } | undefined

// Cache the metadata only. Keep requests cancellable across song changes.
async function loadIndex(signal: AbortSignal, normalize: (s: string) => string) {
  if (cached && cached.until > Date.now()) return cached.entries
  const response = await fetch(indexUrl, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (!response.ok) throw Error('Index unavailable')
  const entries = new Map<string, Entry[]>()
  for (const line of (await response.text()).split('\n')) {
    if (!line.trim()) continue
    try {
      const { metadata, rawLyricFile } = JSON.parse(line)
      if (typeof rawLyricFile !== 'string' || !/^[\w-]+\.ttml$/.test(rawLyricFile)) continue
      const fields = new Map<string, string[]>(metadata)
      const names = fields.get('artists') ?? []
      const titles = fields.get('musicName') ?? []
      const entry = {
        url: root + 'raw-lyrics/' + rawLyricFile, names,
        artist: names.join(' / '), album: fields.get('album')?.[0] ?? '', title: titles[0] ?? '',
      }
      for (const key of new Set(titles.map(normalize))) {
        const bucket = entries.get(key) ?? []
        bucket.push(entry)
        entries.set(key, bucket)
      }
    } catch { /* Skip malformed entries. */ }
  }
  if (!entries.size) throw Error('Invalid index')
  cached = { entries, until: Date.now() + 30 * 60_000 }
  return entries
}

export async function enhancedLinks(track: TrackInfo, signal: AbortSignal) {
  const simplify = await getToSimplified()
  const normalize = (s: string) => simplify(s.normalize('NFKC')).toLowerCase().replace(/\s+/g, '')
  const artistKey = (s: string) => {
    const key = normalize(s)
    return key === 'jaychou' ? '周杰伦' : key
  }
  const index = await loadIndex(signal, normalize)
  const artists = (track.artist ?? '').split(/[,，、/&;；]| feat\.? /i).map(artistKey).filter(Boolean)
  const matches = (index.get(normalize(track.title)) ?? []).filter(entry => {
    const names = entry.names.map(artistKey)
    return artists.every(name => names.includes(name))
  })
  const album = track.album ? normalize(track.album) : ''
  return album ? matches.sort((a, b) =>
    Number(normalize(b.album) === album) - Number(normalize(a.album) === album)) : matches
}
