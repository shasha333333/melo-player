import { blend, random, rule, smooth, tint, wash, type Palette } from '../painting'
import { Plate } from '../surfaces'
import type { Renderer, Studio, VerseProps } from '../studio'
import { verseTiming } from '../verseTiming'

export const defaults = {
  matte: 38, fadeIn: 0.26, fadeOut: 0.21, flare: 0.13,
  drift: 0.091, edge: 1.25, flareWidth: 683, gate: 0.92,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, '#425061', 0.21),
    accent: blend(p.accent, '#b58050', 0.19),
    light: blend(p.light, '#fdf9ec', 0.38),
    shade: blend(p.shade, '#08090a', 0.62),
    ground: blend(p.ground, p.shade, 0.093),
  }
}

export function InlineVerse(props: VerseProps) {
  const { age, length, remaining } = verseTiming(props)
  const text = props.display.activeText
  if (!text?.trim()) return null
  const edge = Math.min(0.17 * length, defaults.fadeIn)
  const exit = Math.min(0.143 * length, defaults.fadeOut)
  const finalCaption = props.seconds + remaining >= props.duration - 0.001
  const opacity = props.reducedMotion || !length
    ? 1
    : 0.58 + 0.42 * smooth(0, edge, age) * (finalCaption ? 1 : smooth(0, exit, remaining))
  return <span className="verse-caption" style={{ opacity }}>{text}</span>
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const rnd = random(p.seed + 235)
  const matte = new Plate(1600, 900, low ? 0.5 : Math.min(s.scale, 1.3))
  const c = matte.ctx
  for (const atTop of [true, false]) {
    const y = atTop ? 0 : 900 - defaults.matte
    c.fillStyle = tint(p.shade, defaults.gate)
    c.fillRect(0, y, 1600, defaults.matte)
    c.strokeStyle = tint(p.light, 0.21)
    c.lineWidth = defaults.edge
    const edge = atTop ? defaults.matte : y
    rule(c, 0, edge, 1600, edge)
  }
  const grade = c.createLinearGradient(0, 0, 0, 900)
  grade.addColorStop(0, tint(p.main, 0.22))
  grade.addColorStop(0.47, tint(p.shade, 0.035))
  grade.addColorStop(0.72, tint(p.accent, 0.09))
  grade.addColorStop(1, tint(p.shade, 0.27))
  c.fillStyle = grade
  c.fillRect(0, defaults.matte, 1600, 900 - 2 * defaults.matte)
  const ghosts = Array.from({ length: low ? 0 : 5 }, (_, i) => ({
    offset: (i + 1) * 0.27, radius: 47 + rnd() * 67, alpha: 0.049 + rnd() * 0.061,
  }))
  return {
    draw(f) {
      const glide = Math.sin(f.t * defaults.drift + f.progress * 1.27)
      const x = 1350 + 194 * glide
      const y = 240 + 74 * Math.cos(f.t * 0.127)
      const reveal = s.still ? 0 : Math.sin(Math.PI * f.lyricProgress) * 0.029
      wash(ctx, 192, 671, 754, 384, p.accent, 0.29, -0.38)
      wash(ctx, x, y, 583, 322, p.main, 0.39, -0.53)
      wash(ctx, x, y, defaults.flareWidth, 18, p.light, defaults.flare + reveal)
      if (!low) {
        for (const ghost of ghosts) {
          wash(ctx, x - (x - 800) * ghost.offset, y + (450 - y) * ghost.offset,
            ghost.radius * 0.69, ghost.radius, p.accent, ghost.alpha)
        }
        wash(ctx, 201 + f.progress * 298, 500, 231, 4.5, p.light, 0.118)
      }
      matte.print(ctx)
    },
    dispose() {
      matte.dispose()
      ghosts.length = 0
    },
  }
}
