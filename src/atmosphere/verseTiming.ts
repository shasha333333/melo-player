import type { VerseProps } from './studio'
import { clamp } from './painting'

export function verseTiming({ display, lyrics, seconds, duration }: VerseProps) {
  const i = display.activeIndex
  if (i < 0 || lyrics.kind !== 'timed' || !lyrics.lines[i]) {
    return { age: 0, length: 0, remaining: 0, progress: 0 }
  }
  const start = lyrics.lines[i].timeMs / 1000
  const end = (lyrics.lines[i + 1]?.timeMs ?? duration * 1000) / 1000
  const length = Math.max(0.001, end - start)
  const age = clamp(seconds - start, 0, length)
  return { age, length, remaining: length - age, progress: age / length }
}

const segmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null

export function graphemes(text: string) {
  return segmenter ? Array.from(segmenter.segment(text), (part) => part.segment) : Array.from(text)
}
