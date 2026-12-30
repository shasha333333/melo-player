import { blend, ellipse, random, rule, TAU, tint, wash, type Palette } from '../painting'
import type { Renderer, Studio } from '../studio'
import { Plate } from '../surfaces'
import { vinylSpeed } from './timing'

export const defaults = {
  arm: 304, outside: 220, inside: 92, pivotX: 1154, pivotY: 162,
  grooves: 93,
  radius: 241,
  timeScale: 0.16,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.ink, 0.16),
    accent: blend(p.accent, p.light, 0.093),
    shade: blend(p.shade, '#171616', 0.44),
    light: blend(p.light, p.main, 0.15),
    ground: blend(p.ground, p.shade, 0.028),
  }
}

function tonearm(s: Studio, progress: number) {
  const { ctx, p } = s
  const { arm, outside, inside, pivotX, pivotY } = defaults
  const radius = outside + (inside - outside) * progress
  const dx = 1407 - pivotX, dy = 414 - pivotY
  const distance = Math.hypot(dx, dy)
  // Intersection of the arm's travel circle and the current groove. The bearing and
  // counterweight remain rigid even when scrubbing directly across the record.
  const along = (arm * arm + distance * distance - radius * radius) / (2 * distance)
  const angle = Math.atan2(dy, dx) + Math.acos(Math.min(1, Math.max(-1, along / arm)))
  ctx.save()
  ctx.translate(pivotX, pivotY)
  ctx.rotate(angle)
  ctx.lineCap = 'round'
  ctx.strokeStyle = tint(p.shade, 0.31)
  ctx.lineWidth = 10.6
  rule(ctx, -31, 4.1, arm, 4.1)
  ctx.lineWidth = 7.2
  ctx.strokeStyle = tint(p.ink, 0.84)
  rule(ctx, -34, 0, arm - 6, 0)
  ctx.lineWidth = 1.27
  ctx.strokeStyle = tint(p.light, 0.76)
  rule(ctx, 5, -2, arm - 10, -2)
  ctx.fillStyle = p.main
  ctx.fillRect(-42, -11, 23, 22)
  ctx.fillStyle = tint(p.ink, 0.88)
  ellipse(ctx, 0, 0, 17)
  ctx.fill()
  ctx.fillStyle = p.accent
  ellipse(ctx, 0, 0, 11.7)
  ctx.fill()
  ctx.fillStyle = tint(p.light, 0.88)
  ellipse(ctx, 0, 0, 4)
  ctx.fill()
  ctx.translate(arm, 0)
  ctx.rotate(0.36)
  ctx.fillStyle = p.ink
  ctx.fillRect(-19, -7.5, 23, 15)
  ctx.fillStyle = p.accent
  ctx.fillRect(-6, -7.5, 10, 15)
  ctx.fillStyle = p.light
  ellipse(ctx, 0, 0, 1.5)
  ctx.fill()
  ctx.restore()
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const disc = new Plate(520, 520, low ? 0.83 : Math.min(1.83, s.scale))
  const c = disc.ctx
  const rnd = random(p.seed + 417)
  c.translate(260, 260)
  c.fillStyle = tint(p.shade, p.dark ? 0.62 : 0.22)
  ellipse(c, 0, 0, defaults.radius)
  c.fill()
  const count = low ? 42 : defaults.grooves
  for (let i = 0; i < count; i++) {
    const r = 78 + (defaults.radius - 81) * i / count
    c.strokeStyle = tint(i % 17 ? p.ink : p.light, 0.11 + rnd() * 0.14)
    c.lineWidth = i % 17 ? 0.63 : 1.86
    ellipse(c, 0, 0, r)
    c.stroke()
    if (!low) {
      const start = rnd() * TAU
      c.strokeStyle = tint(p.light, 0.22)
      c.beginPath()
      c.arc(0, 0, r, start, start + rnd() * 0.79)
      c.stroke()
    }
  }
  c.fillStyle = tint(p.main, 0.81)
  ellipse(c, 0, 0, 67)
  c.fill()
  c.fillStyle = tint(p.accent, 0.79)
  c.fillRect(-42, -29, 84, 8)
  c.fillStyle = p.ground
  ellipse(c, 0, 0, 6.5)
  c.fill()
  return {
    draw(f) {
      const a = f.t * TAU * vinylSpeed / 60 * defaults.timeScale
      for (const side of [-1, 1]) {
        const x = 800 + side * 607
        ctx.save()
        ctx.translate(x, 414)
        ctx.globalAlpha = 0.78
        ctx.rotate(a + side * 0.39)
        disc.print(ctx, -260, -260)
        ctx.restore()
        wash(ctx, x, 416, 231, 47, p.light, 0.137, -1.07 + 0.061 * Math.cos(a))
      }
      if (!low) tonearm(s, f.progress)
    },
    dispose() { disc.dispose() },
  }
}
