import { memo, useMemo, type CSSProperties } from 'react'
import { clamp } from '../painting'
import type { InlineStamp, VerseProps } from '../studio'
import { graphemes, verseTiming } from '../verseTiming'
import { endingHold } from './timing'
import { rangeTiming } from '../../lyrics/alignment/timeline'

const defaults = {
  maxDuration: 7.1,
  haloWidth: 0.19,
  pause: 1.56,
  shortPause: 1.02,
  latinWeight: 0.49,
  space: 0.25,
  maxGlyphs: 246,
  minRise: 0.036,
  maxRise: 0.24,
  wordRise: 0.73,
}

function weight(char: string) {
  if (/\s/u.test(char)) return defaults.space
  if (/[。！？.!?…]/u.test(char)) return defaults.pause
  if (/[，、,：:；;]/u.test(char)) return defaults.shortPause
  return /[a-zA-Z0-9]/u.test(char) ? defaults.latinWeight : 1
}

type Timing = NonNullable<VerseProps['highlightTiming']>
const wordSegmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('zh', { granularity: 'word' }) : null

interface LineProps {
  spans?: VerseProps['spans']
  unit: Timing['unit']
  driver: Timing['driver']
  text: string
  length: number
  stamps?: readonly InlineStamp[]
}

function phraseTiming(parts: string[], length: number, marks: readonly InlineStamp[]) {
  // A pair of stamps at the same boundary records the silence between two words.
  const starts = new Float32Array(parts.length)
  const widths = new Float32Array(parts.length)
  const weights = parts.map(weight)
  let index = 0
  let chars = 0
  let from = 0
  let age = 0
  const end = marks.length
    ? Math.min(length, Math.max(length * (1 - endingHold), (marks.at(-1)?.age ?? 0) + 0.36))
    : Math.min(defaults.maxDuration, length * (1 - endingHold))
  for (const stamp of [...marks, { offset: Infinity, age: end }]) {
    while (index < parts.length && chars < stamp.offset) chars += parts[index++].length
    const duration = Math.max(0, stamp.age - age)
    if (index > from) {
      const total = weights.slice(from, index).reduce((sum, value) => sum + value, 0)
      // A bare final word gets a short onset even when the next line is many seconds away.
      const interval = marks.length && !Number.isFinite(stamp.offset)
        ? Math.min(duration, 0.36 + total * 0.24)
        : duration
      const width = marks.length
        ? clamp(interval / (index - from) * defaults.wordRise, defaults.minRise, defaults.maxRise)
        : Math.max(0.001, duration * defaults.haloWidth / (1 + defaults.haloWidth))
      const move = Math.max(0, interval - width)
      const travel = Math.max(0.001, total - weights[index - 1])
      let elapsed = 0
      for (let i = from; i < index; i++) {
        starts[i] = age + move * elapsed / travel
        widths[i] = width
        elapsed += weights[i]
      }
    }
    from = index
    age = stamp.age
  }
  return { starts, widths }
}

// Inline stamps are UTF-16 offsets. Snap cuts to grapheme boundaries so a mark
// inside an emoji or combining sequence can never tear it into two DOM nodes.
function splitUnits(text: string, unit: Timing['unit'], marks: readonly InlineStamp[]) {
  if (unit === 'line') return [text]
  const chars = graphemes(text)
  if (unit === 'original') return chars
  const breaks = new Set(marks.map((mark) => mark.offset))
  if (wordSegmenter) {
    for (const word of wordSegmenter.segment(text)) breaks.add(word.index)
  } else {
    for (const match of text.matchAll(/\s+|[A-Za-z0-9]+|./gu)) breaks.add(match.index)
  }
  const words: string[] = []
  let start = 0
  let offset = 0
  for (const char of chars) {
    if (offset > start && breaks.has(offset)) {
      words.push(text.slice(start, offset))
      start = offset
    }
    offset += char.length
  }
  words.push(text.slice(start))
  return words
}

function unitTiming(parts: string[], length: number, marks: readonly InlineStamp[], driver: Timing['driver']) {
  if (driver === 'original' || driver === 'estimate') return phraseTiming(parts, length, marks)
  const starts = new Float32Array(parts.length)
  const widths = new Float32Array(parts.length)
  const period = length / parts.length
  let offset = 0
  let mark = 0
  for (let i = 0; i < parts.length; i++) {
    if (driver === 'linear') {
      starts[i] = i * period
      widths[i] = period
    } else {
      // Strict timing lights the whole marked phrase together, without inventing syllable times.
      while (mark + 1 < marks.length && marks[mark + 1].offset <= offset) mark++
      const stamp = marks[mark]
      const start = stamp && stamp.offset <= offset ? stamp.age : NaN
      const next = marks[mark + 1]?.age ?? length
      starts[i] = start
      widths[i] = Math.max(0.001, Math.min(0.16, next - start))
    }
    offset += parts[i].length
  }
  return { starts, widths }
}

const Characters = memo(function Characters({ text, length, stamps, spans, unit, driver }: LineProps) {
  const characters = useMemo(() => {
    const timed = driver === 'original' || driver === 'stamps'
    const marks = timed ? stamps ?? [] : []
    if (driver === 'stamps' && !marks.some((mark) => mark.offset < text.length)) return text
    if (unit === 'line') {
      // Whole-line fills and sweeps span the phrase, not just its first word.
      const first = marks.find((mark) => mark.offset < text.length)
      const start = first?.age ?? 0
      const end = marks.find((mark) => mark.offset === text.length)?.age ?? length
      const style = { '--at': start, '--halo-width': Math.max(0.001, end - start) } as CSSProperties
      return <span style={style}>{text}</span>
    }
    const parts = splitUnits(text, unit, marks)
    const group = Math.max(1, Math.ceil(parts.length / defaults.maxGlyphs))
    const { starts, widths } = driver === 'original' && !marks.length && spans
      ? rangeTiming(parts, spans) : unitTiming(parts, length, marks, driver)
    const result = []
    for (let i = 0; i < parts.length; i += group) {
      const copy = parts.slice(i, i + group).join('')
      if (!Number.isFinite(starts[i])) {
        result.push(copy)
        continue
      }
      const style = { '--at': starts[i], '--halo-width': widths[i] } as CSSProperties
      result.push(<span key={i} style={style}>{copy}</span>)
    }
    return result
  }, [text, length, stamps, spans, unit, driver])
  return <>{characters}</>
})

export function InlineVerse(props: VerseProps) {
  const text = props.display.activeText
  const { age, length } = verseTiming(props)
  if (!text || props.reducedMotion || !length) return <>{text}</>
  const { unit = 'original', driver = 'original', offsetMs = 0 } = props.highlightTiming ?? {}
  return (
    <span className="melo-glyphs" data-unit={unit}
      style={{ '--sweep': age - offsetMs / 1000 } as CSSProperties}>
      <Characters text={text} length={length} stamps={props.stamps} spans={props.spans} unit={unit} driver={driver} />
    </span>
  )
}
