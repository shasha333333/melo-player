import { useId, useMemo } from 'react'
import { smooth } from '../painting'
import type { VerseProps } from '../studio'
import { graphemes, verseTiming } from '../verseTiming'

const defaults = {
  radius: 350,
  arcLength: 394,
  limit: 45,
  minType: 12.2,
  maxType: 19,
  arcDelay: 0.59,
  glide: 3.8,
}

function arcCopy(text: string) {
  const chars = graphemes(text)
  const budget = defaults.arcLength / defaults.minType
  const copy: string[] = []
  let units = 0
  for (const [index, char] of chars.entries()) {
    const width = /\s/u.test(char) ? 0.42 : /^[\x21-\x7e]$/u.test(char) ? 0.73 : 1.14
    const more = index < chars.length - 1
    if (units + width + (more ? 1.14 : 0) > budget || (more && index >= defaults.limit - 1)) {
      copy.push('…')
      units += 1.14
      break
    }
    copy.push(char)
    units += width
  }
  return { copy: copy.join(''), size: Math.min(defaults.maxType, defaults.arcLength / Math.max(1, units)) }
}

export function HeroVerse(props: VerseProps) {
  const id = useId()
  const { previousText, activeText } = props.display
  const left = useMemo(() => arcCopy(previousText ?? ''), [previousText])
  const right = useMemo(() => arcCopy(activeText ?? ''), [activeText])
  if (!activeText) return null
  const { age, length, remaining, progress } = verseTiming(props)
  const appear = props.reducedMotion || !length ? 1 : smooth(0, Math.min(defaults.arcDelay, length * 0.21), age)
  const fade = props.reducedMotion || !length || props.seconds + remaining >= props.duration - 0.001
    ? 1 : smooth(0, Math.min(0.39, length * 0.19), remaining)
  const angle = props.reducedMotion ? 0 : defaults.glide * (1 - appear) - (1 - fade) * 1.7
  const r = defaults.radius
  return (
    <svg className="melo-orbit" viewBox="0 0 400 400" aria-hidden="true">
      <defs>
        <path id={id + '-left'} d={`M-82 409 A${r} ${r} 0 0 1 -82 -9`} />
        <path id={id + '-right'} d={`M482 -9 A${r} ${r} 0 0 1 482 409`} />
      </defs>
      <g fill="none" stroke="var(--atmo-main)" opacity="0.55" strokeWidth="0.88">
        <path d="M-64 409 A350 350 0 0 1 -64 -9" />
        <path d="M464 -9 A350 350 0 0 1 464 409" />
        {!props.reducedMotion && (
          <path d="M464 -9 A350 350 0 0 1 464 409" pathLength="1" stroke="var(--atmo-ink)"
            strokeWidth="1.72" strokeDasharray={`${progress} 1`} />
        )}
      </g>
      <g textAnchor="middle" letterSpacing="0.12em" opacity={0.43 + 0.57 * appear * fade}
        transform={`rotate(${angle} 200 200)`}>
        {left.copy && (
          <text fontSize={left.size} opacity="0.61">
            <textPath href={'#' + id + '-left'} startOffset="50%">{left.copy}</textPath>
          </text>
        )}
        <text fontSize={right.size}>
          <textPath href={'#' + id + '-right'} startOffset="50%">{right.copy}</textPath>
        </text>
      </g>
    </svg>
  )
}
