import { useMemo, type CSSProperties } from 'react'
import type { VerseProps } from '../studio'
import { verseTiming } from '../verseTiming'
import { response } from './timing'

const defaults = {
  lift: 0.43,
  magnify: 0.047,
  glow: 0.49,
  nearBlur: 0.34,
  farBlur: 1.24,
  drift: 0.76,
  defocus: 0.57,
  settle: 0.37,
}

export function InlineVerse(props: VerseProps & { children?: React.ReactNode }) {
  const line = props.children ?? props.display.activeText
  const { age, length } = verseTiming(props)
  if (!length || props.reducedMotion) return <span className="verse-focus">{line}</span>
  const offset = response(age)
  const style = {
    '--spring-focus': defaults.magnify * (1 - offset),
    '--spring-lift': offset * defaults.lift + 'em',
    '--spring-depth': Math.max(0, offset) * 2.4 + 'px',
    '--spring-glow': defaults.glow + Math.abs(offset) * 0.12,
  } as CSSProperties
  return <span className="verse-focus" style={style}>{line}</span>
}

export function NeighbourVerse(props: VerseProps) {
  const { lyrics, display, reducedMotion } = props
  const i = display.activeIndex
  const neighbours = useMemo(() => {
    if (lyrics.kind !== 'timed' || i < 0) return null
    return [-2, -1, 1, 2].map((offset) => {
      const far = Math.abs(offset) > 1
      return (
        <span
          key={offset}
          data-depth={far ? 'far' : 'near'}
          style={{
            '--defocus': (far ? defaults.farBlur : defaults.nearBlur) + 'px',
            '--parallax': (far ? 0.58 : 1) * Math.sign(offset),
          } as CSSProperties}
        >
          {lyrics.lines[i + offset]?.text ?? ''}
        </span>
      )
    })
  }, [i, lyrics])
  if (!neighbours) return null
  const { age, length } = verseTiming(props)
  // Follow the same damped response as the focal line, at a different depth.
  // Compress the motion for short lines so the four neighbours can settle.
  const offset = reducedMotion ? 0 : response(age / Math.min(1, Math.max(0.2, length / 0.81)))
  const style = {
    '--neighbour-drift': offset * defaults.drift + 'em',
    '--neighbour-blur': Math.abs(offset) * defaults.defocus + 'px',
    '--neighbour-opacity': 1 - defaults.settle * Math.abs(offset),
  } as CSSProperties
  return (
    <div aria-hidden="true" className="verse-neighbours" style={style}>
      {neighbours}
    </div>
  )
}
