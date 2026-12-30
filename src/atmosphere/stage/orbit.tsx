import { useId, useMemo } from 'react'
import { blend, ellipse, random, smooth, TAU, tint, wash, type Palette } from '../painting'
import type { Renderer, Studio, VerseProps } from '../studio'
import { graphemes, verseTiming } from '../verseTiming'

export const defaults = {
  radius: 350, arcLength: 394, limit: 45, minType: 12.2, maxType: 19, arcDelay: 0.59,
  glide: 3.8, marks: 137, sweep: 0.47, smallRing: 519,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.ink, 0.22),
    accent: blend(p.accent, p.main, 0.17),
    light: blend(p.light, p.main, 0.09),
    shade: blend(p.shade, p.accent, 0.07),
    ink: blend(p.ink, p.main, 0.088),
  }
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

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const rnd = random(p.seed + 378)
  const ticks = new Path2D()
  const count = low ? 48 : defaults.marks
  for (let i = 0; i < count; i++) {
    const a = i / count * TAU
    const size = i % 9 === 0 ? 17 : 4 + 6 * rnd()
    ticks.moveTo(593 * Math.cos(a), 316 * Math.sin(a))
    ticks.lineTo((593 + size) * Math.cos(a), (316 + size) * Math.sin(a))
  }
  const markers = Array.from({ length: low ? 1 : 4 }, (_, i) => i * 1.31 + rnd())
  return {
    draw(f) {
      ctx.translate(800, 374)
      ctx.rotate(s.still ? 0 : Math.sin(f.t * 0.109) * 0.057)
      wash(ctx, 0, 0, 914, 513, p.main, 0.17)
      ctx.strokeStyle = tint(p.main, 0.43)
      ctx.stroke(ticks)
      for (const [i, phase] of markers.entries()) {
        const a = phase + f.t * (0.036 + i * 0.019)
        const w = defaults.smallRing + i * 24
        const h = 255 + i * 19
        ctx.lineWidth = i === 3 ? 1.44 : 0.91
        ctx.strokeStyle = tint(i % 2 ? p.main : p.accent, 0.38)
        ctx.beginPath()
        ctx.ellipse(0, 0, w, h, 0, a, a + (low ? TAU : TAU * defaults.sweep))
        ctx.stroke()
        ctx.fillStyle = tint(p.ink, 0.66)
        ellipse(ctx, Math.cos(a) * w, Math.sin(a) * h, 2.7 + Math.sin(f.lyricProgress * Math.PI) * 1.3)
        ctx.fill()
      }
    },
    dispose() { markers.length = 0 },
  }
}
