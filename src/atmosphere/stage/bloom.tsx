import { memo, useMemo, type CSSProperties } from 'react'
import { blend, clamp, random, tint, wash, type Palette } from '../painting'
import { Plate } from '../surfaces'
import type { InlineStamp, Renderer, Studio, VerseProps } from '../studio'
import { graphemes, verseTiming } from '../verseTiming'

export const defaults = {
  maxDuration: 7.1, endingHold: 0.15, haloWidth: 0.19, pause: 1.56, shortPause: 1.02,
  latinWeight: 0.49, space: 0.25, maxGlyphs: 246, filamentCount: 37,
  minRise: 0.036, maxRise: 0.24, wordRise: 0.73,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.dark ? p.light : p.ink, 0.12),
    accent: blend(p.accent, p.light, 0.14),
    light: blend(p.light, '#fff1d6', 0.15),
    shade: blend(p.shade, p.main, 0.056),
    ink: blend(p.ink, p.dark ? p.light : p.shade, 0.19),
  }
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
    ? Math.min(length, Math.max(length * (1 - defaults.endingHold), (marks.at(-1)?.age ?? 0) + 0.36))
    : Math.min(defaults.maxDuration, length * (1 - defaults.endingHold))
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

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const rnd = random(p.seed + 2381)
  const halo = new Plate(820, 328, low ? 0.55 : Math.min(s.scale, 1.35))
  const c = halo.ctx
  wash(c, 409, 169, 410, 163, p.accent, 0.31)
  wash(c, 466, 164, 294, 61, p.light, 0.19)
  if (!low) {
    c.filter = 'blur(1.3px)'
    for (let i = 0; i < defaults.filamentCount; i++) {
      const y = 158 + (rnd() - 0.5) * 79
      const end = 568 + rnd() * 216
      c.lineWidth = 0.84 + rnd() * 1.45
      c.strokeStyle = tint(i % 2 ? p.accent : p.light, 0.051)
      c.beginPath()
      c.moveTo(98 + rnd() * 107, y - 58)
      c.bezierCurveTo(284, y + 14, 453, y + 21, end, y - 40)
      c.stroke()
    }
  }
  let envelope = 0
  return {
    draw(f) {
      const timed = f.lyricIndex >= 0 && !s.still
      const progress = timed ? clamp(f.lyricProgress / (1 - defaults.endingHold)) : 0.5
      const target = timed ? Math.sin(progress * Math.PI) : 0.24
      envelope = f.jump ? target : target + (envelope - target) * Math.exp(-f.dt / 0.3)
      const drift = 47 * Math.sin(f.t * 0.25)
      wash(ctx, 275 + drift, 614, 562, 198, p.main, 0.35, 0.41)
      wash(ctx, 1385 + drift, 624, 538, 208, p.accent, 0.38, -0.46)
      ctx.globalAlpha = 0.49 + 0.42 * envelope
      halo.print(ctx, 29 + progress * 710, 557)
    },
    dispose() {
      halo.dispose()
      envelope = 0
    },
  }
}
