import { blend, clamp, random, tint, wash, type Palette } from '../painting'
import { Plate } from '../surfaces'
import type { Renderer, Studio } from '../studio'
import { endingHold } from './timing'

export const defaults = {
  filamentCount: 37,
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
      const progress = timed ? clamp(f.lyricProgress / (1 - endingHold)) : 0.5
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
