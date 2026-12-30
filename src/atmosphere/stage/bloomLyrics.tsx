import { memo, useMemo, type CSSProperties } from 'react'
import { clamp } from '../painting'
import type { InlineStamp, VerseProps } from '../studio'
import { graphemes, verseTiming } from '../verseTiming'
import { endingHold } from './timing'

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

interface LineProps {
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

const Characters = memo(function Characters({ text, length, stamps }: LineProps) {
  const characters = useMemo(() => {
    const parts = graphemes(text)
    const group = Math.max(1, Math.ceil(parts.length / defaults.maxGlyphs))
    const { starts, widths } = phraseTiming(parts, length, stamps ?? [])
    const result = []
    for (let i = 0; i < parts.length; i += group) {
      const style = { '--at': starts[i], '--halo-width': widths[i] } as CSSProperties
      result.push(<span key={i} style={style}>{parts.slice(i, i + group).join('')}</span>)
    }
    return result
  }, [text, length, stamps])
  return <>{characters}</>
})

export function InlineVerse(props: VerseProps) {
  const text = props.display.activeText
  const { age, length } = verseTiming(props)
  if (!text || props.reducedMotion || !length) return <>{text}</>
  return (
    <span className="melo-glyphs" style={{ '--sweep': age } as CSSProperties}>
      <Characters text={text} length={length} stamps={props.stamps} />
    </span>
  )
}
