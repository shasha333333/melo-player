import { useMemo, type CSSProperties } from 'react'
import { blend, ellipse, random, tint, wash, type Palette } from '../painting'
import { Plate } from '../surfaces'
import type { Renderer, Studio, VerseProps } from '../studio'
import { verseTiming } from '../verseTiming'

export const defaults = {
  frequency: 14.2, damping: 6.9, lift: 0.43, magnify: 0.047, glow: 0.49,
  nearBlur: 0.34, farBlur: 1.24, focusRadius: 193, bokehCount: 29,
  drift: 0.76, defocus: 0.57, settle: 0.37,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.light, 0.12),
    accent: blend(p.accent, p.main, 0.17),
    shade: blend(p.shade, p.accent, 0.11),
    light: blend(p.light, p.accent, 0.13),
    ink: blend(p.ink, p.dark ? p.light : p.shade, 0.32),
  }
}

function response(age: number) {
  const t = Math.min(2.4, age)
  const f = defaults.frequency, d = defaults.damping
  return Math.exp(-t * d) * (Math.cos(t * f) + d / f * Math.sin(t * f))
}

export function InlineVerse(props: VerseProps) {
  const line = props.display.activeText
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

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const rnd = random(p.seed ^ 171)
  const lights = new Plate(1640, 900, low ? 0.58 : Math.min(1.1, s.scale))
  const c = lights.ctx
  if (!low) {
    c.filter = 'blur(3.5px)'
    for (let i = 0; i < defaults.bokehCount; i++) {
      const x = i % 2 ? rnd() * 417 : 1640 - rnd() * 417
      const radius = 11 + rnd() ** 2 * 63
      const color = i % 3 ? p.main : p.accent
      c.fillStyle = tint(color, 0.037 + 0.063 * rnd())
      c.strokeStyle = tint(color, 0.17)
      c.lineWidth = 1.7
      ellipse(c, x, 150 + rnd() * 567, radius)
      c.fill()
      c.stroke()
    }
  } else {
    wash(c, 193, 499, 347, 425, p.main, 0.23)
    wash(c, 1437, 378, 352, 396, p.accent, 0.22)
  }
  return {
    draw(f) {
      const focus = f.lyricIndex < 0 || s.still ? 0 : response(f.lyricAge)
      lights.print(ctx, -20 + Math.sin(f.t * 0.146) * 12, 0)
      for (const side of [-1, 1]) {
        const x = 800 + side * (516 + 17 * focus)
        wash(ctx, x, 470, defaults.focusRadius + 23 * focus, 535,
          side === 1 ? p.accent : p.main, 0.23 + f.level * 0.061, -side * 0.37)
        wash(ctx, x + side * 160, 354, 97 - 21 * focus, 321, p.light, 0.13, side * 0.32)
      }
    },
    dispose() { lights.dispose() },
  }
}
