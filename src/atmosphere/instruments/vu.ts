import { blend, clamp, ellipse, rule, tint, wash, type Palette } from '../painting'
import { Plate } from '../surfaces'
import type { Renderer, Studio } from '../studio'

export const resources = { stereo: true, fps: 45 }

export const defaults = {
  mass: 0.087, spring: 25.8, damping: 1.96, referenceRms: 0.15,
  minAngle: -0.873, maxAngle: 0.873, radius: 236, hold: 0.88,
  returnRate: 0.59, maximumStep: 1 / 150, overshoot: 0.025,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.dark ? '#caaf80' : '#7a6845', 0.27),
    accent: blend(p.accent, p.dark ? '#db8564' : '#ac4731', 0.43),
    shade: blend(p.shade, '#261d14', 0.31),
    light: blend(p.light, '#ffe6ac', 0.31),
    ground: blend(p.ground, p.main, 0.081),
  }
}

interface Movement { x: number; speed: number; peak: number; releaseAt: number }
const angle = (fraction: number) => defaults.minAngle + (defaults.maxAngle - defaults.minAngle) * fraction
const scale = (db: number) => 10 ** ((db - 3) / 20)

function integrate(needle: Movement, rms: number, dt: number, t: number, reset: boolean) {
  const drive = clamp(rms / defaults.referenceRms * scale(0))
  if (reset) {
    needle.x = needle.peak = drive
    needle.speed = 0
    needle.releaseAt = t + defaults.hold
    return
  }
  const steps = Math.max(1, Math.ceil(dt / defaults.maximumStep))
  const step = dt / steps
  for (let i = 0; i < steps; i++) {
    const force = defaults.spring * (drive - needle.x) - defaults.damping * needle.speed
    needle.speed += force / defaults.mass * step
    needle.x += needle.speed * step
    if (needle.x < 0 || needle.x > 1 + defaults.overshoot) {
      needle.x = clamp(needle.x, 0, 1 + defaults.overshoot)
      needle.speed *= -0.13
    }
  }
  if (needle.x > needle.peak) {
    needle.peak = needle.x
    needle.releaseAt = t + defaults.hold
  } else if (t > needle.releaseAt) {
    needle.peak = Math.max(needle.x, needle.peak - dt * defaults.returnRate)
  }
}

function dial(s: Studio, label: string) {
  const { p, low } = s
  const plate = new Plate(514, 376, low ? 0.82 : Math.min(2, s.scale))
  const c = plate.ctx
  c.translate(257, 303)
  const r = defaults.radius
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const face = c.createLinearGradient(0, -289, 0, 52)
  face.addColorStop(0, tint(p.light, p.dark ? 0.12 : 0.58))
  face.addColorStop(0.79, tint(p.main, 0.14))
  face.addColorStop(1, tint(p.shade, 0.16))
  c.fillStyle = face
  c.strokeStyle = tint(p.ink, 0.31)
  c.lineWidth = 1.16
  c.beginPath()
  c.roundRect(-234, -292, 468, 337, 12)
  c.fill()
  c.stroke()
  for (const [db, end, color] of [[-40, 0, p.ink], [0, 3, p.accent]] as const) {
    c.beginPath()
    c.arc(0, 0, r, angle(scale(db)) - Math.PI / 2, angle(scale(end)) - Math.PI / 2)
    c.lineWidth = db === 0 ? 6 : 2.1
    c.strokeStyle = tint(color, 0.83)
    c.stroke()
  }
  c.font = '500 13px ui-monospace, monospace'
  const marks = [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3]
  for (const db of marks) {
    const a = angle(scale(db))
    const x = Math.sin(a), y = -Math.cos(a)
    c.lineWidth = db === 0 ? 2.7 : 1.38
    c.strokeStyle = c.fillStyle = db > 0 ? p.accent : p.ink
    rule(c, x * (r - 14), y * (r - 14), x * (r + 3), y * (r + 3))
    c.fillText(db > 0 ? '+' + db : String(db), x * (r + 22), y * (r + 22))
  }
  if (!low) {
    for (let i = 0; i <= 28; i++) {
      const a = angle(i / 28)
      c.lineWidth = 0.79
      c.strokeStyle = tint(p.ink, 0.59)
      rule(c, Math.sin(a) * (r - 33), -Math.cos(a) * (r - 33),
        Math.sin(a) * (r - 27), -Math.cos(a) * (r - 27))
    }
  }
  if (!low) {
    c.save()
    c.beginPath()
    c.roundRect(-232, -290, 464, 333, 11)
    c.clip()
    const reflection = c.createLinearGradient(-147, -277, 41, -81)
    reflection.addColorStop(0, tint(p.light, 0.12))
    reflection.addColorStop(0.52, tint(p.light, 0.014))
    reflection.addColorStop(0.62, tint(p.light, 0.11))
    reflection.addColorStop(0.66, tint(p.light, 0))
    c.fillStyle = reflection
    c.fillRect(-234, -292, 468, 337)
    c.restore()
  }
  c.fillStyle = tint(p.ink, 0.82)
  c.font = '500 32px Georgia, serif'
  c.fillText('VU', 0, -131)
  c.font = '500 15px ui-monospace, monospace'
  c.fillText(label, 0, -90)
  for (const side of [-1, 1]) {
    c.strokeStyle = tint(p.shade, 0.69)
    ellipse(c, side * 204, 15, 5.5)
    c.stroke()
    rule(c, side * 204 - 3, 18, side * 204 + 3, 12)
  }
  return plate
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const movements = ['L', 'R'].map((channel) => ({
    needle: { x: 0, speed: 0, peak: 0, releaseAt: 0 },
    face: dial(s, channel),
  }))
  return {
    draw(f) {
      for (const [index, { needle, face }] of movements.entries()) {
        const x = index ? 1292 : 308
        const y = 555
        integrate(needle, index ? f.right : f.left, f.dt, f.t, f.jump)
        wash(ctx, x, y - 124, 371, 299, p.main, 0.21 + f.level * 0.045)
        face.print(ctx, x - 257, y - 303)
        ctx.save()
        ctx.translate(x, y)
        if (!low && needle.peak > 0.05) {
          ctx.save()
          ctx.rotate(angle(needle.peak))
          ctx.fillStyle = tint(p.accent, 0.83)
          ctx.fillRect(-2.2, -221, 4.4, 10)
          ctx.restore()
        }
        ctx.fillStyle = tint(p.shade, 0.33)
        ellipse(ctx, 0, 3.5, 17.4, 15.8)
        ctx.fill()
        ctx.rotate(angle(needle.x))
        ctx.lineWidth = 3
        ctx.strokeStyle = tint(p.shade, 0.26)
        rule(ctx, 3, 12, 3, -236)
        ctx.fillStyle = p.ink
        ctx.beginPath()
        ctx.moveTo(-2.55, 18)
        ctx.lineTo(-0.83, -239)
        ctx.lineTo(0.83, -239)
        ctx.lineTo(2.55, 18)
        ctx.fill()
        ctx.fillStyle = p.main
        ellipse(ctx, 0, 0, 13)
        ctx.fill()
        ctx.fillStyle = p.ink
        ellipse(ctx, 0, 0, 6)
        ctx.fill()
        ctx.restore()
      }
    },
    dispose() {
      for (const { face } of movements) face.dispose()
      movements.length = 0
    },
  }
}

// Only the horizontal band containing the two dials needs a backing surface.
export function createEffect(s: Studio): Renderer | null {
  const stage = s.coverHost?.closest('.poster-stage')
  if (!stage) return null
  const strip = new Plate(1600, 390, s.low ? 0.75 : Math.min(1.5, s.scale))
  const ctx = strip.ctx
  ctx.translate(0, -231)
  const dials = create({ ...s, ctx })
  strip.canvas.className = 'atmo-vu'
  strip.canvas.setAttribute('aria-hidden', 'true')
  stage.appendChild(strip.canvas)
  return {
    draw(frame) {
      ctx.clearRect(0, 231, 1600, 390)
      dials.draw(frame)
    },
    dispose() {
      dials.dispose()
      strip.dispose()
    },
  }
}
