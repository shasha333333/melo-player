import { blend, ellipse, rule, TAU, tint, wash, type Palette } from '../painting'
import { SoundNodes } from '../soundNodes'
import type { Renderer, SoundFactory, Studio } from '../studio'
import { Plate } from '../surfaces'

export const defaults = {
  head: 196, lowShelf: 1.76, shoulder: 4380, treble: -3.82,
  drive: 1.42, level: 0.696, bias: 0.048, flutter: 0.31, responseDrift: 0.28,
  core: 58, spool: 197, radius: 221, spokes: 6, guide: 8, tapeSpeed: 55.5,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, '#986842', 0.27),
    accent: blend(p.accent, '#b4875e', 0.24),
    light: blend(p.light, '#ffd7aa', 0.31),
    shade: blend(p.shade, '#211912', 0.33),
    ground: blend(p.ground, p.main, 0.056),
  }
}

export const prepareSound = true

export const createSound: SoundFactory = (ctx, source, output) => {
  const patch = new SoundNodes(ctx)
  try {
    const shelf = patch.filter('highshelf', defaults.shoulder, defaults.treble)
    const bias = Math.tanh(defaults.bias)
    const saturation = patch.shape((x) => defaults.level * (Math.tanh(x * defaults.drive + defaults.bias) - bias))
    const drift = patch.own(ctx.createOscillator())
    const modulation = patch.own(ctx.createGain())
    modulation.gain.value = defaults.responseDrift
    drift.frequency.value = defaults.flutter
    drift.type = 'sine'
    // Modulate the tape's top-end response without adding a delayed copy of the dry music.
    drift.connect(modulation).connect(shelf.gain)
    patch.input.connect(patch.filter('lowshelf', defaults.head, defaults.lowShelf))
      .connect(shelf)
      .connect(saturation)
      .connect(patch.filter('highpass', 21))
      .connect(output)
    patch.start(drift)
    return patch.mount(source, 0)
  } catch (error) {
    patch.dispose()
    throw error
  }
}

function reel(s: Studio) {
  const face = new Plate(488, 488, s.low ? 0.69 : Math.min(1.6, s.scale))
  const c = face.ctx
  const p = s.p
  c.translate(244, 244)
  c.strokeStyle = tint(p.ink, 0.63)
  c.lineWidth = 1.65
  for (const r of [20, 45, defaults.core - 1, defaults.radius - 12, defaults.radius - 2]) {
    ellipse(c, 0, 0, r)
    c.stroke()
  }
  for (let i = 0; i < defaults.spokes; i++) {
    c.rotate(TAU / defaults.spokes)
    const g = c.createLinearGradient(0, -218, 0, -49)
    g.addColorStop(0, tint(p.light, 0.52))
    g.addColorStop(0.5, tint(p.ground, 0.84))
    g.addColorStop(1, tint(p.accent, 0.42))
    c.fillStyle = g
    c.beginPath()
    c.moveTo(-18, -209)
    c.lineTo(23, -209)
    c.lineTo(11, -48)
    c.lineTo(-13, -48)
    c.closePath()
    c.fill()
    c.lineWidth = 1.4
    c.strokeStyle = tint(p.main, 0.68)
    rule(c, 23, -209, 11, -48)
    if (!s.low) {
      ellipse(c, 0, -35, 4)
      c.stroke()
    }
  }
  return face
}

function tapeGuide(s: Studio, x: number, sign: number, radius: number, t: number) {
  const { ctx, p } = s
  const gx = 126, gy = 249, guide = defaults.guide
  const slope = Math.atan2(gy, gx) - Math.acos((radius - guide) / Math.hypot(gx, gy))
  const nx = Math.cos(slope), ny = Math.sin(slope)
  ctx.save()
  ctx.translate(x, 389)
  ctx.scale(sign, 1)
  ctx.strokeStyle = tint(p.dark ? p.main : p.shade, 0.72)
  ctx.lineWidth = 2.17
  ctx.beginPath()
  // A common external tangent keeps the tape from floating off either reel.
  ctx.moveTo(nx * radius, ny * radius)
  ctx.lineTo(gx + nx * guide, gy + ny * guide)
  ctx.arc(gx, gy, guide, slope, Math.PI / 2)
  ctx.lineTo(-Math.abs(x - 800), gy + guide)
  ctx.stroke()
  ctx.translate(gx, gy)
  ctx.fillStyle = p.accent
  ellipse(ctx, 0, 0, guide)
  ctx.fill()
  ctx.rotate(-sign * t * defaults.tapeSpeed / guide)
  ctx.strokeStyle = tint(p.ink, 0.69)
  ctx.lineWidth = 1.3
  rule(ctx, -4, 0, 4, 0)
  ctx.fillStyle = tint(p.light, 0.67)
  ellipse(ctx, 0, 0, 2)
  ctx.fill()
  ctx.restore()
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const wheel = reel(s)
  const core2 = defaults.core ** 2
  const stock = defaults.spool ** 2 - core2
  const rollers = [312, 1288]
  return {
    draw(f) {
      for (const [i, x] of rollers.entries()) {
        const amount = i ? f.progress : 1 - f.progress
        const radius = Math.sqrt(core2 + amount * stock)
        // Integrate constant tape velocity with r² linear in elapsed time.
        const a = -2 * f.t * defaults.tapeSpeed / (radius + (i ? defaults.core : defaults.spool))
        wash(ctx, x, 390, 352, 375, i ? p.accent : p.main, 0.24)
        ctx.save()
        ctx.translate(x, 389)
        ctx.fillStyle = tint(p.shade, 0.35)
        ellipse(ctx, 0, 0, radius)
        ctx.fill()
        ctx.lineWidth = low ? 0.77 : 0.53
        ctx.strokeStyle = tint(p.light, 0.18)
        for (let r = defaults.core; r < radius; r += low ? 8 : 3.7) {
          ellipse(ctx, 0, 0, r)
          ctx.stroke()
        }
        ctx.rotate(a)
        wheel.print(ctx, -244, -244)
        ctx.restore()
        if (!low) tapeGuide(s, x, i ? 1 : -1, radius, f.t)
      }
    },
    dispose() {
      rollers.length = 0
      wheel.dispose()
    },
  }
}
