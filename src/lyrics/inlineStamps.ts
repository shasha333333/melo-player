import type { LyricsState, TimedLyricLine } from './lyrics'
import type { InlineStamp } from '../atmosphere/studio'

const wordTime = /<(\d{1,3}):([0-5]\d)(?:\.(\d{1,3}))?>/g

/** Offsets use UTF-16 only for indexing. The renderer lights whole grapheme clusters. */
export function readLine(line: TimedLyricLine, endMs: number) {
  let offset = 0
  let clean = ''
  let ordered = true
  const stamps: InlineStamp[] = []
  for (const match of line.text.matchAll(wordTime)) {
    const at = match.index ?? 0
    clean += line.text.slice(offset, at)
    const ms = Number(match[1]) * 60000 + Number(match[2]) * 1000 +
      Number((match[3] ?? '').padEnd(3, '0'))
    const age = (ms - line.timeMs) / 1000
    if (age < 0 || ms > endMs || age < (stamps.at(-1)?.age ?? 0)) ordered = false
    stamps.push({ offset: clean.length, age })
    offset = at + match[0].length
  }
  if (!stamps.length) return { line, stamps }
  clean += line.text.slice(offset)
  const leading = clean.length - clean.trimStart().length
  const text = clean.trim()
  const anchors = ordered ? stamps.map((stamp) => ({
    age: stamp.age,
    offset: Math.min(text.length, Math.max(0, stamp.offset - leading)),
  })) : []
  return { line: { ...line, text }, stamps: anchors }
}

export function hasInlineTiming(lyrics: LyricsState, duration = Infinity) {
  return lyrics.kind === 'timed' && lyrics.rawText.includes('<') && lyrics.lines.some((line, index) => {
    if (!line.text.includes('<')) return false
    let next = index + 1
    while (lyrics.lines[next]?.timeMs === line.timeMs) next++
    const { stamps, line: clean } = readLine(line, lyrics.lines[next]?.timeMs ?? duration * 1000)
    return stamps.some(mark => mark.offset > 0 && mark.offset < clean.text.length && mark.age > 0)
  })
}
