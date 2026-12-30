import { blend, ellipse, random, rule, smooth, TAU, tint, wash, type Palette } from '../painting'
import { Plate } from '../surfaces'
import type { Renderer, Studio } from '../studio'

export const defaults = {
  perforations: 15, dust: 736, hairs: 11, leaderSeconds: 7, baseFog: 0.128,
  sweepRate: 0.139, gateWidth: 48, weave: 1.75, burn: 0.45,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, '#c76535', 0.46),
    accent: blend(p.accent, '#ae3854', 0.42),
    shade: blend(p.shade, '#2e181f', 0.21),
    light: blend(p.light, '#ffdba0', 0.31),
    ground: blend(p.ground, '#865440', 0.107),
  }
}

function gate(s: Studio) {
  const { p, low } = s
  const film = new Plate(1660, 972, low ? 0.6 : Math.min(s.scale, 1.5))
  const c = film.ctx
  const rnd = random(p.seed ^ 3541)
  const pitch = 900 / defaults.perforations
  for (const x of [11, 1601]) {
    c.fillStyle = tint(p.shade, 0.67)
    c.fillRect(x, 0, defaults.gateWidth, 972)
    for (let y = 8; y < 972; y += pitch) {
      c.fillStyle = tint(p.light, 0.4)
      c.beginPath()
      c.roundRect(x + 12, y, 22, 31, 5)
      c.fill()
    }
  }
  for (let i = 0; i < (low ? 204 : defaults.dust); i++) {
    const r = 0.47 + rnd() ** 4 * 1.71
    c.fillStyle = tint(i % 2 ? p.light : p.shade, 0.08 + rnd() * 0.29)
    c.fillRect(rnd() * 1660, rnd() * 972, r, r * (0.75 + rnd() * 0.47))
  }
  const xs = [76, 88, 144, 298, 333, 465, 1202, 1369, 1450, 1554, 1573]
  for (let i = 0; i < (low ? 4 : defaults.hairs); i++) {
    const x = xs[i]
    const gradient = c.createLinearGradient(x, 0, x, 972)
    gradient.addColorStop(0, tint(p.light, 0))
    gradient.addColorStop(0.09 + rnd() * 0.83, tint(i % 2 ? p.light : p.shade, 0.41))
    gradient.addColorStop(1, tint(p.light, 0))
    c.strokeStyle = gradient
    c.lineWidth = 0.52 + rnd() * 0.79
    rule(c, x, 0, x + rnd() * 2.4, 972)
  }
  return film
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const strip = gate(s)
  const ring = new Path2D()
  for (const r of [102, 111, 134]) {
    ring.moveTo(r, 0)
    ring.arc(0, 0, r, 0, TAU)
  }
  return {
    draw(f) {
      const sweep = 0.5 + 0.5 * Math.sin(f.t * defaults.sweepRate + f.progress * TAU)
      const jitter = Math.sin(f.t * 1.34) * defaults.weave
      ctx.fillStyle = tint(p.shade, defaults.baseFog)
      ctx.fillRect(0, 0, 1600, 900)
      wash(ctx, 88 + sweep * 166, 320, 405, 997, p.main, defaults.burn + f.bass * 0.055, 0.16)
      wash(ctx, 1489 + sweep * 131, 368, 476, 782, p.accent, 0.44, -0.2)
      wash(ctx, -45 + 184 * sweep, 481, 91, 867, p.light, 0.17 + sweep * 0.16, 0.14)
      if (!low) {
        wash(ctx, 1304, 809, 503, 119, p.main, 0.29, -0.39)
        wash(ctx, 124 + sweep * 250, 141, 422, 124, p.accent, 0.24, -0.26)
      }
      ctx.save()
      ctx.translate(1305 + jitter, 408)
      ctx.lineWidth = 1.4
      ctx.strokeStyle = tint(p.light, 0.27)
      ctx.stroke(ring)
      rule(ctx, -157, 0, 157, 0)
      rule(ctx, 0, -157, 0, 157)
      if (f.t < defaults.leaderSeconds && !s.still) {
        const countdown = defaults.leaderSeconds - Math.floor(f.t)
        const a = f.t % 1
        ctx.globalAlpha = 0.22 * smooth(0, 0.13, a) * (1 - smooth(0.59, 1, a))
        ctx.fillStyle = p.light
        ctx.font = '500 154px Georgia, serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(String(countdown), 1.7, 7)
        ctx.globalAlpha *= 0.64
        ctx.fillText(String(countdown + 1), -1.7, 10)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.arc(0, 0, 130, -Math.PI / 2, TAU * a - Math.PI / 2)
        ctx.fill()
      } else {
        ctx.fillStyle = tint(p.light, 0.09)
        ellipse(ctx, 0, 0, 95)
        ctx.fill()
      }
      ctx.restore()
      strip.print(ctx, -30 + jitter, -36 + Math.sin(f.t * 0.72) * 7)
    },
    dispose() {
      strip.dispose()
    },
  }
}
