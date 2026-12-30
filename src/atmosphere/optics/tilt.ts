import { blend, ellipse, random, rule, smooth, tint, wash, type Palette } from '../painting'
import { Plate } from '../surfaces'
import type { Renderer, Studio } from '../studio'

export const defaults = {
  angle: -0.135, aperture: 0.078, horizon: 421, travel: 75, focusDepth: 0.14,
  rearBlur: 7, frontBlur: 12, windowPitch: 8, structures: 83,
  cars: 3, carLength: 59, speed: 39, wirePitch: 145, wireSag: 3,
  rearOffset: -534, frontOffset: 125, focusY: 17, falloff: 316,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.ink, 0.13),
    accent: blend(p.accent, p.light, 0.18),
    light: blend(p.light, '#ffe3b6', 0.21),
    shade: blend(p.shade, '#142931', 0.24),
    ground: blend(p.ground, p.main, 0.056),
  }
}

function district(s: Studio, depth: number) {
  const { p, low } = s
  const rnd = random(p.seed + (depth + 2) * 167)
  const density = depth === 0 ? Math.min(1.75, s.scale) : low ? 0.5 : 0.83
  const source = new Plate(1920, 540, density)
  const c = source.ctx
  const baseline = depth < 0 ? 425 : depth > 0 ? 201 : 314
  let x = 0
  const unit = defaults.windowPitch * (depth > 0 ? 2 : 1)
  const direction = depth < 0 ? -1 : 1
  for (let i = 0; i < defaults.structures && x < 1920; i++) {
    const w = 19 + Math.floor(rnd() * (depth ? 60 : 33))
    const h = (30 + rnd() ** 2 * (depth === 0 ? 82 : 189)) * (depth > 0 ? 1.44 : 1)
    const y = baseline + (rnd() - 0.5) * (depth ? 97 : 23)
    const top = y - h
    const color = [p.main, p.accent, p.shade, p.ink][Math.floor(rnd() * 4)]
    c.fillStyle = tint(color, low && depth ? 0.18 : 0.28 + rnd() * 0.29)
    c.fillRect(x, top, w, h)
    c.fillStyle = tint(p.shade, 0.23)
    c.fillRect(x + w * 0.76, top, w * 0.24, h)
    c.fillStyle = tint(p.light, 0.6)
    c.fillRect(x, top - 1, w, 1.3)
    if (!low || depth === 0) {
      for (let row = top + unit; row < y - 4; row += unit) {
        for (let col = x + 4; col < x + w * 0.75 - 3; col += unit * 0.85) {
          if (rnd() > 0.58) continue
          c.fillStyle = tint(rnd() > 0.4 ? p.light : p.shade, rnd() * 0.56 + 0.21)
          c.fillRect(col, row, unit * 0.34, unit * 0.4)
        }
      }
    }
    if (depth === 0 && rnd() > 0.58) {
      c.strokeStyle = tint(p.ink, 0.44)
      rule(c, x + 8, top, x + 8, top - 13)
    }
    x += w + 2 + rnd() * 5
  }
  for (let i = 0; i < (low ? 47 : 125); i++) {
    const radius = (depth ? 11 + rnd() ** 2 * 41 : 0.89 + rnd() * 2.2)
    const color = i % 3 ? p.light : p.accent
    c.fillStyle = tint(color, depth ? 0.11 : 0.6)
    c.strokeStyle = tint(color, depth ? 0.23 : 0.67)
    c.lineWidth = 0.9 + radius * defaults.aperture
    ellipse(c, rnd() * 1920, baseline + direction * (depth ? rnd() * 310 : rnd() * 37), radius, radius * 0.94)
    c.fill()
    c.stroke()
  }
  if (!depth) return source
  const lens = new Plate(1920, 540, density)
  const blur = depth < 0 ? defaults.rearBlur : defaults.frontBlur
  if (low) {
    lens.ctx.filter = `blur(${blur * density}px)`
    source.print(lens.ctx)
  } else {
    // Combine three circles of confusion as a function of distance to the
    // tilted focal plane. The masks sum to one in premultiplied space.
    const layer = new Plate(1920, 540, density)
    const offset = depth < 0 ? defaults.rearOffset : defaults.frontOffset
    const sharp = defaults.focusDepth * 900
    lens.ctx.globalCompositeOperation = 'lighter'
    for (const [i, radius] of [0.086, 0.51, 1].entries()) {
      const g = layer.ctx
      g.clearRect(0, 0, 1920, 540)
      g.save()
      g.filter = `blur(${blur * density * radius}px)`
      source.print(g)
      g.restore()
      const mask = g.createLinearGradient(0, 0, 0, 540)
      for (let j = 0; j <= 24; j++) {
        const y = 540 * j / 24
        const distance = Math.abs(y + offset - defaults.focusY)
        const defocus = smooth(sharp * 0.54, sharp + defaults.falloff, distance)
        const weight = Math.max(0, 1 - Math.abs(2 * defocus - i))
        mask.addColorStop(j / 24, tint(p.ground, weight))
      }
      g.save()
      g.globalCompositeOperation = 'destination-in'
      g.fillStyle = mask
      g.fillRect(0, 0, 1920, 540)
      g.restore()
      layer.print(lens.ctx)
    }
    layer.dispose()
  }
  source.dispose()
  return lens
}

// A single tram crosses the only sharply focused plane. Cache the tiny window
// mullions, highlights and contact shadow at device resolution.
function tram(s: Studio) {
  const { p } = s
  const step = defaults.carLength + 3
  const strip = new Plate(step * defaults.cars + 20, 37, Math.max(1, s.scale))
  const c = strip.ctx
  c.translate(10, 6)
  for (let i = 0; i < defaults.cars; i++) {
    const w = defaults.carLength
    c.fillStyle = tint(p.shade, 0.49)
    c.fillRect(1, 18, w, 3.7)
    c.fillStyle = tint(p.accent, 0.95)
    c.beginPath()
    c.roundRect(0, 1, w, 17, 3)
    c.fill()
    c.fillStyle = tint(p.light, 0.83)
    c.fillRect(3, 1, w - 6, 1.8)
    c.fillRect(0, 12, w, 1.4)
    c.fillStyle = tint(p.shade, 0.86)
    for (let x = 3; x < w - 4; x += 7) c.fillRect(x, 5, 5.2, 5.4)
    for (const x of [11, w - 11]) {
      ellipse(c, x, 18, 2.3)
      c.fill()
    }
    c.translate(step, 0)
  }
  wash(c, -4, 15, 10, 4.5, p.light, 0.79)
  return strip
}

function pantograph(ctx: Studio['ctx'], x: number, y: number, p: Palette) {
  const centre = x + 10 + (defaults.carLength + 3) + 29
  const u = ((centre + 1000) % defaults.wirePitch + defaults.wirePitch) % defaults.wirePitch / defaults.wirePitch
  // Evaluate the overhead wire's quadratic catenary at the moving contact shoe.
  const contact = 11 + 4 * defaults.wireSag * u * (1 - u)
  const roof = y + 7
  const half = Math.sqrt(Math.max(0, 10 ** 2 - (roof - contact) ** 2))
  ctx.strokeStyle = tint(p.ink, 0.81)
  ctx.lineWidth = 1.16
  rule(ctx, centre - half, roof, centre, contact)
  rule(ctx, centre, contact, centre + half, roof)
  rule(ctx, centre - 3.1, contact, centre + 3.1, contact)
}

export function create(s: Studio): Renderer {
  const { ctx, p } = s
  const rear = district(s, -1)
  const subject = district(s, 0)
  const front = district(s, 1)
  const carriage = s.low ? null : tram(s)
  return {
    draw(f) {
      const parallax = (smooth(0, 1, f.progress) - 0.5) * defaults.travel + Math.sin(f.t * 0.155) * 8.7
      ctx.translate(800, defaults.horizon)
      ctx.rotate(defaults.angle)
      wash(ctx, 0, -60, 1310, 269, p.main, 0.29)
      ctx.globalAlpha = 0.81
      rear.print(ctx, -960 - parallax * 0.34, defaults.rearOffset)
      ctx.globalAlpha = 0.91
      subject.print(ctx, -960 + parallax * 0.4, -290)
      ctx.globalAlpha = 0.72
      front.print(ctx, -960 + parallax * 1.63, defaults.frontOffset - f.bass * 3)
      const plane = ctx.createLinearGradient(0, -390, 0, 410)
      plane.addColorStop(0, tint(p.ground, 0.56))
      plane.addColorStop(0.5 - defaults.focusDepth, tint(p.ground, 0.075))
      plane.addColorStop(0.5, tint(p.ground, 0))
      plane.addColorStop(0.5 + defaults.focusDepth, tint(p.ground, 0.15))
      plane.addColorStop(1, tint(p.ground, 0.64))
      ctx.fillStyle = plane
      ctx.fillRect(-990, -600, 1980, 1200)
      ctx.save()
      ctx.translate(parallax * 0.4, 0)
      ruleFocus(ctx, p)
      if (carriage) {
        const x = ((f.t * defaults.speed + 594) % 2216) - 1178
        const y = 38 - 6 - 18 - 2.3
        carriage.print(ctx, x, y)
        pantograph(ctx, x, y, p)
        ctx.lineWidth = 0.74
        ctx.strokeStyle = tint(p.ink, 0.49)
        for (let post = -1000; post < 1000; post += defaults.wirePitch) {
          rule(ctx, post, 5, post, 58)
          ctx.beginPath()
          ctx.moveTo(post, 11)
          ctx.quadraticCurveTo(post + defaults.wirePitch / 2, 11 + 2 * defaults.wireSag, post + defaults.wirePitch, 11)
          ctx.stroke()
        }
      }
      ctx.restore()
    },
    dispose() {
      rear.dispose()
      subject.dispose()
      front.dispose()
      carriage?.dispose()
    },
  }
}

function ruleFocus(ctx: Studio['ctx'], p: Palette) {
  ctx.strokeStyle = tint(p.ink, 0.35)
  ctx.lineWidth = 1.25
  for (const y of [30, 38, 59]) rule(ctx, -980, y, 980, y)
}
