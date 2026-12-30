import { blend, ellipse, random, tint, wash, type Palette } from '../painting'
import { Plate } from '../surfaces'
import type { Renderer, Studio } from '../studio'
import { response } from './timing'

export const defaults = {
  focusRadius: 193,
  bokehCount: 29,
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
