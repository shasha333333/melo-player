import { blend, ellipse, random, TAU, tint, wash, type Palette } from '../painting'
import type { Renderer, Studio } from '../studio'

export const defaults = {
  marks: 137,
  sweep: 0.47,
  smallRing: 519,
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
