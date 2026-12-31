import { useSyncExternalStore } from 'react'
import { parseLyrics, type TimedLyricLine, type LyricsState } from './lyrics'

export const filterLabels = {
  credits: '隐藏制作人员信息', copyright: '隐藏版权及平台信息',
  blanks: '隐藏空白行', punctuation: '隐藏纯标点行',
} as const

export const languageModes = { original: '仅原文', translation: '仅译文', both: '双语' } as const
type Filter = Record<keyof typeof filterLabels, boolean> & {
  language: keyof typeof languageModes
  keywords: string
}
export const defaultFilter: Filter = {
  credits: false, copyright: false, blanks: true, punctuation: false, language: 'original', keywords: '',
}
const key = 'melo.lyric-filter.v1'

function load(): Filter {
  const value = { ...defaultFilter }
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!raw) return value
    for (const name of Object.keys(filterLabels) as (keyof typeof filterLabels)[]) {
      if (typeof raw[name] === 'boolean') value[name] = raw[name]
    }
    if (typeof raw.keywords === 'string') value.keywords = raw.keywords
    if (Object.hasOwn(languageModes, raw.language)) value.language = raw.language
  } catch { /* Optional browser storage. */ }
  return value
}

let filter = load()
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function useDisplayFilter() {
  return useSyncExternalStore(subscribe, () => filter)
}
export function setDisplayFilter(patch: Partial<Filter>) {
  filter = { ...filter, ...patch }
  try { localStorage.setItem(key, JSON.stringify(filter)) } catch { /* Keep session settings. */ }
  for (const notify of listeners) notify()
}

const credits = /^(?:作[词詞曲]|[词詞曲]|编曲|編曲|制作人|製作人|演唱|歌手|混音|母带|母帶|录音|錄音|和声|和聲|吉他|监制|監製|lyrics by|composed by|produced by|arranged by)\s*[:：/／-]/i
const copyright = /^(?:发行|發行|版权|版權|出品|唱片公司|独家发行|獨家發行|未经授权|未經授權|未经许可|未經許可|本歌曲来自|本歌曲來自|QQ音乐|网易云音乐|酷狗音乐|酷我音乐|©|℗|copyright|all rights reserved)/i

export function displayLines(lyrics: Extract<LyricsState, { kind: 'timed' }>, options: Filter) {
  const keywords = options.keywords.toLowerCase().split(/[,，、;\n；]/).map(word => word.trim()).filter(Boolean)
  const source = options.blanks ? lyrics : parseLyrics(lyrics.rawText, true)
  const grouped = new Map<number, string[]>()
  if (source.kind !== 'timed') return []
  for (const line of source.lines) {
    const plain = line.text.replace(/<\d{1,3}:\d{2}(?:\.\d{1,3})?>/g, '').trim()
    if ((options.blanks && !plain) || (options.credits && credits.test(plain)) ||
        (options.copyright && copyright.test(plain)) ||
        (options.punctuation && /^[\p{P}\s~～]+$/u.test(plain)) ||
        keywords.some(word => plain.toLowerCase().includes(word))) continue
    const texts = grouped.get(line.timeMs) ?? []
    if (texts.length < 2 && !texts.includes(line.text)) texts.push(line.text)
    grouped.set(line.timeMs, texts)
  }
  const lines: TimedLyricLine[] = []
  for (const [timeMs, [main, translation]] of grouped) {
    const text = !translation || options.language === 'original' ? main :
      options.language === 'translation' ? translation : main + '\n' + translation.replace(/<\d{1,3}:\d{2}(?:\.\d{1,3})?>/g, '')
    lines.push({ timeMs, text })
  }
  return lines
}
