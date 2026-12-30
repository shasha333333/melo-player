import { useMemo } from 'react'
import type { LyricDisplay, LyricsState, TimedLyricLine } from '../lyrics/lyrics'
import type { InlineStamp } from './studio'

const wordTime = /<(\d{1,3}):([0-5]\d)(?:\.(\d{1,3}))?>/g

/** Offsets use UTF-16 only for indexing. The renderer lights whole grapheme clusters. */
function readLine(line: TimedLyricLine, endMs: number) {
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

/** This projection is private to the four lyric modes. The editor and sidecar keep the raw file. */
export function useInlineTiming(
  enabled: boolean, lyrics: LyricsState, display: LyricDisplay, duration: number,
) {
  const projection = useMemo(() => {
    if (!enabled || lyrics.kind !== 'timed' || !lyrics.rawText.includes('<')) return null
    const parsed = lyrics.lines.map((line, index) =>
      readLine(line, lyrics.lines[index + 1]?.timeMs ?? duration * 1000))
    const lines = parsed.map((entry) => entry.line)
    return { lyrics: { ...lyrics, lines }, stamps: parsed.map((entry) => entry.stamps) }
  }, [duration, enabled, lyrics])
  if (!projection) return { lyrics, display, stamps: undefined }
  const { activeIndex } = display
  return {
    lyrics: projection.lyrics,
    display: {
      activeIndex,
      activeText: projection.lyrics.lines[activeIndex]?.text || null,
      previousText: projection.lyrics.lines[activeIndex - 1]?.text || null,
    },
    stamps: projection.stamps[activeIndex],
  }
}
