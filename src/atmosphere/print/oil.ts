import { blend, clamp, random, rule, tint, wash, type Brush, type Palette } from '../painting'
import { Plate, sampleArt } from '../surfaces'
import type { Renderer, Studio } from '../studio'

export const resources = { cover: true }

export const defaults = {
  underpaint: 2010, foreground: 1080, bristles: 8, weave: 9, knife: 1.65,
  displacement: 4.6, ridgeRelief: 0.36, fieldRadius: 219, sample: 48,
  facets: 11, grazingAngle: 0.49, shadowDepth: 1.74,
  followEdge: 0.68, detailFloor: 0.041, reliefContrast: 0.69,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.shade, p.dark ? 0.09 : 0.17),
    accent: blend(p.accent, p.light, 0.12),
    light: blend(p.light, '#fff6d7', 0.17),
    shade: blend(p.shade, p.main, 0.12),
    ground: blend(p.ground, p.accent, 0.067),
  }
}

/** Read the local tangent from the jacket, using the actual aspect of the stretched
 * ground. Orientation repeats at π, so opposite Sobel signs do not flip a stroke. */
function brushField(photo: Uint8ClampedArray, n: number) {
  const tone = new Float32Array(n * n)
  const direction = new Float32Array(tone.length)
  const influence = new Float32Array(tone.length)
  for (let i = 0; i < tone.length; i++) {
    const k = i * 4
    const alpha = photo[k + 3] / 255
    const value = (photo[k] + 2 * photo[k + 1] + photo[k + 2]) / 1020
    tone[i] = 0.48 + (value - 0.48) * alpha
  }
  for (let y = 1; y < n - 1; y++) {
    for (let x = 1; x < n - 1; x++) {
      const i = x + y * n
      const a = tone[i - n - 1], b = tone[i - n + 1]
      const c = tone[i + n - 1], d = tone[i + n + 1]
      const dx = (b + d - a - c + 2 * (tone[i + 1] - tone[i - 1])) * 900 / 1648
      const dy = c + d - a - b + 2 * (tone[i + n] - tone[i - n])
      const contrast = Math.hypot(dx, dy) * 0.25
      influence[i] = clamp((contrast - defaults.detailFloor) * 3.1)
      direction[i] = Math.atan2(-dx, dy)
    }
  }
  return { tone, direction, influence }
}

function makeLinen(p: Palette, scale: number) {
  const d = defaults.weave
  const linen = new Plate(d, d, Math.max(1, scale))
  const c = linen.ctx
  // Alternating raised warp and weft threads, each with a lit and a recessed edge.
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 2; col++) {
      c.save()
      c.translate((col + 0.5) * d / 2, (row + 0.5) * d / 2)
      if ((col + row) % 2) c.rotate(Math.PI / 2)
      const thread = c.createLinearGradient(-2, 0, 2, 0)
      thread.addColorStop(0, tint(p.shade, 0.105))
      thread.addColorStop(0.36, tint(p.light, 0.157))
      thread.addColorStop(0.77, tint(p.light, 0.016))
      thread.addColorStop(1, tint(p.shade, 0.062))
      c.fillStyle = thread
      c.fillRect(-2.25, -2.25, 4.5, 4.5)
      c.restore()
    }
  }
  return linen
}

function impasto(ctx: Brush, length: number, thickness: number, pigment: string,
  p: Palette, rnd: () => number, simple: boolean) {
  const end = length * 0.5
  const bend = -thickness * (0.28 + rnd() * 0.59)
  ctx.lineWidth = thickness
  ctx.lineCap = 'round'
  ctx.strokeStyle = pigment
  ctx.beginPath()
  ctx.moveTo(-end, 0)
  ctx.quadraticCurveTo(-end * 0.32, bend, end, 0)
  ctx.stroke()
  if (simple) {
    ctx.strokeStyle = tint(p.light, 0.33)
    ctx.lineWidth = 1.25
    rule(ctx, -end * 0.67, bend, end * 0.9, -thickness * 0.36)
    return
  }
  // Taper each bristle independently. The reverse edge casts a contact shadow.
  for (let i = 0; i < defaults.bristles; i++) {
    const lift = thickness * (i / (defaults.bristles - 1) - 0.47)
    ctx.lineWidth = 0.44 + rnd() * 1.38
    ctx.strokeStyle = tint(i % 3 ? p.shade : p.light, 0.125 + rnd() * 0.21)
    ctx.beginPath()
    ctx.moveTo(-end * (0.67 + rnd() * 0.55), lift)
    ctx.quadraticCurveTo(-end * 0.27, bend + lift, end * (0.66 + rnd() * 0.53), lift + rnd())
    ctx.stroke()
  }
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const rnd = random(p.seed ^ 0x4f494c)
  const n = defaults.sample
  const photo = !low ? sampleArt(s.cover, n) : null
  const field = photo ? brushField(photo, n) : null
  const darkStroke = blend(p.shade, p.main, p.dark ? 0.56 : 0.29)
  const lightStroke = blend(p.accent, p.light, p.dark ? 0.33 : 0.16)
  const density = low ? 0.7 : Math.min(1.45, s.scale)
  const base = new Plate(1640, 940, density)
  const raised = !low ? new Plate(1640, 940, density) : null
  // Bucket the knife marks by surface normal, so a rake of light picks out only
  // the ridges facing the window at that instant.
  const ridges = Array.from({ length: low ? 0 : defaults.facets }, (_, i) => ({
    normal: Math.PI * ((i + 0.5) / defaults.facets - 0.5),
    path: new Path2D(),
  }))
  const linen = makeLinen(p, s.scale)
  const weave = ctx.createPattern(linen.canvas, 'repeat')
  weave?.setTransform(new DOMMatrix().scale(defaults.weave / linen.canvas.width))
  const count = low ? 470 : defaults.underpaint + defaults.foreground
  for (let i = 0; i < count; i++) {
    const isRaised = i >= defaults.underpaint
    const c = isRaised && raised ? raised.ctx : base.ctx
    const x = rnd() * 1660 - 30
    const dir = x < 800 ? 1 : -1
    const distance = Math.min(x, 1600 - x)
    const v = distance / defaults.fieldRadius + dir * 0.73
    const y0 = (rnd() + rnd() - 1) * (isRaised ? 236 : 511)
    const y = 435 + dir * (188 * Math.sin(v) + y0 + (isRaised ? -41 : 27))
    let theta = Math.atan(0.88 * Math.cos(v)) + Math.sin(y0 / 84) * 0.58 + (rnd() - 0.5) * 0.65
    const px = Math.floor(clamp((x + 24) / 1648) * (n - 1))
    const py = Math.floor(clamp(y / 900) * (n - 1))
    const k = py * n + px
    const detail = field?.influence[k] ?? 0
    const value = field?.tone[k] ?? clamp(0.48 + y0 / 726)
    if (field && detail > 0) {
      const diff = 2 * (field.direction[k] - theta)
      theta += Math.atan2(Math.sin(diff), Math.cos(diff)) * 0.5 * detail * defaults.followEdge
    }
    const length = (21 + rnd() * (isRaised ? 55 : 84)) * (1 - 0.34 * detail)
    const thickness = length * (0.095 + rnd() * 0.179) * (1 + detail * defaults.reliefContrast)
    const color = value < 0.48 ? blend(darkStroke, p.main, value / 0.48) :
      blend(p.main, lightStroke, (value - 0.48) / 0.52)
    c.save()
    c.translate(x + 20, y + 20)
    c.rotate(theta)
    c.globalAlpha = (0.33 + rnd() * 0.54) * Math.max(0.07, 1 - distance / 766)
    impasto(c, length, thickness, color, p, rnd, low)
    c.restore()
    if (ridges.length && isRaised && distance < 556) {
      const u = Math.cos(theta)
      const v = Math.sin(theta)
      const w = thickness * 0.53
      const direction = theta / Math.PI + 0.5
      const index = Math.floor((direction - Math.floor(direction)) * ridges.length)
      const glint = ridges[index].path
      glint.moveTo(x - u * length * 0.39 + v * w, y - v * length * 0.39 - u * w)
      glint.quadraticCurveTo(x + v * w * 1.46, y - u * w * 1.46,
        x + u * length * 0.19 + v * w, y + v * length * 0.19 - u * w)
    }
  }
  return {
    draw(f) {
      wash(ctx, 168, 529, 640, 397, p.main, 0.31, -0.35)
      wash(ctx, 1413, 269, 575, 368, p.accent, 0.33, -0.22)
      const shift = Math.sin(f.t * 0.28) * 2 + f.bass * defaults.displacement
      base.print(ctx, -20 - shift * 0.43, -20 - shift * 0.28)
      if (raised) {
        const y = Math.cos(f.t * 0.29) * 1.46 + f.level * 2.2
        raised.print(ctx, -20 + shift, -20 + y)
        ctx.save()
        ctx.translate(shift, y)
        const rake = Math.sin(f.t * 0.19 + f.progress) * defaults.grazingAngle + 0.21 * f.mid
        const depth = defaults.shadowDepth * (0.76 + f.bass * 0.38)
        ctx.lineCap = 'round'
        for (const { normal, path } of ridges) {
          const facing = Math.max(0, Math.cos(normal - rake)) ** 5
          ctx.lineWidth = defaults.knife * (0.7 + 0.32 * facing) + f.bass * 0.57
          ctx.save()
          ctx.translate(-Math.sin(normal) * depth, Math.cos(normal) * depth)
          ctx.strokeStyle = tint(p.shade, 0.088 + (1 - facing) * 0.12)
          ctx.stroke(path)
          ctx.restore()
          ctx.strokeStyle = tint(p.light, 0.074 + facing * (0.26 + f.bass * defaults.ridgeRelief))
          ctx.stroke(path)
        }
        ctx.restore()
      }
      if (weave) {
        ctx.fillStyle = weave
        ctx.fillRect(0, 0, 1600, 900)
      }
    },
    dispose() {
      ridges.length = 0
      linen.dispose()
      base.dispose()
      raised?.dispose()
    },
  }
}
