import { useEffect, useMemo, useState } from 'react'
import { config } from '../config/runtime'
import { getChineseConverter, type Converter } from '../media/chineseText'
import { EMPTY_LYRIC_DISPLAY, resolveLyricDisplay, type LyricDisplay, type LyricsState } from '../lyrics/lyrics'
import { displayLines, useDisplayFilter } from '../lyrics/displayFilter'
import { readLine } from '../lyrics/inlineStamps'
import type { Timeline } from '../lyrics/alignment/contracts'

/** Display-only projection. The editor and sidecar always use the original text. */
export function useInlineTiming(
  lyrics: LyricsState, display: LyricDisplay, duration: number, seconds: number,
  timeline?: Timeline,
) {
  const filter = useDisplayFilter()
  const [loaded, setLoaded] = useState<{ script: string; convert: Converter } | null>(null)
  const script = config.lyricsSearch.display
  const chinese = useMemo(() => lyrics.kind === 'timed' && /\p{Script=Han}/u.test(lyrics.rawText), [lyrics])
  useEffect(() => {
    if (script === 'original' || !chinese || loaded?.script === script) return
    let active = true
    void getChineseConverter(script).then(convert => { if (active) setLoaded({ script, convert }) })
    return () => { active = false }
  }, [script, chinese, loaded])
  const convert = chinese && script === loaded?.script ? loaded.convert : null
  const projection = useMemo(() => {
    if (lyrics.kind !== 'timed') return null
    const visible = displayLines(lyrics, filter)
    const parsed = visible.map((line, index) => {
      const text = convert ? line.text.split('\n').map(part =>
        /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(part) ? part : convert(part)).join('\n') : line.text
      return readLine({ ...line, text }, visible[index + 1]?.timeMs ?? duration * 1000)
    })
    return { lyrics: { ...lyrics, lines: parsed.map(entry => entry.line) }, stamps: parsed.map(entry => entry.stamps) }
  }, [duration, lyrics, convert, filter])
  if (!projection) return { lyrics, display, stamps: undefined }
  const current = seconds < 0 ? EMPTY_LYRIC_DISPLAY : resolveLyricDisplay(projection.lyrics, seconds)
  const line = projection.lyrics.lines[current.activeIndex]
  const aligned = line && filter.language !== 'translation' ? timeline?.get(line.timeMs) : undefined
  return {
    lyrics: projection.lyrics,
    display: { ...current, activeText: current.activeText || null, previousText: current.previousText || null },
    stamps: projection.stamps[current.activeIndex],
    spans: aligned && line.text.split('\n')[0] === aligned.text ? aligned.spans : undefined,
  }
}
