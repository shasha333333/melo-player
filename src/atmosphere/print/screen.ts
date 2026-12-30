import { blend, clamp, ellipse, random, rule, TAU, tint, type Palette } from '../painting'
import { Plate, sampleArt } from '../surfaces'
import type { Renderer, Studio } from '../studio'

export const resources = { cover: true }

export const defaults = {
  firstAngle: 15, secondAngle: 72, dots: 7.3, resolution: 96,
  crackCount: 54, plateSize: 552, misregister: 4.8, inkGain: 1.14, pores: 1291,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, '#247985', 0.21),
    accent: blend(p.accent, '#b54b62', 0.24),
    shade: blend(p.shade, p.main, 0.075),
    light: blend(p.light, '#f4e5c9', 0.22),
    ground: blend(p.ground, p.accent, 0.061),
  }
}

function separation(s: Studio, pixels: Uint8ClampedArray | null, plateIndex: number) {
  const { p, low } = s
  const rnd = random(p.seed + plateIndex * 1729)
  const { plateSize: side, resolution, crackCount } = defaults
  const plate = new Plate(side, side, low ? 0.74 : Math.min(1.6, s.scale))
  const c = plate.ctx
  const color = plateIndex === 0 ? p.main : p.accent
  const theta = (plateIndex ? defaults.secondAngle : defaults.firstAngle) * Math.PI / 180
  const step = low ? 12.7 : defaults.dots
  const co = Math.cos(theta)
  const si = Math.sin(theta)
  c.translate(side / 2, side / 2)
  c.beginPath()
  c.arc(0, 0, 246, 0, TAU)
  c.clip()
  c.fillStyle = tint(color, 0.092)
  c.fillRect(-250, -250, 500, 500)
  const dots = new Path2D()
  for (let j = -256; j <= 256; j += step) {
    for (let i = -256; i <= 256; i += step) {
      const x = i * co - j * si
      const y = i * si + j * co
      if (x * x + y * y > 250 ** 2) continue
      const u = Math.floor(clamp(0.5 + x / 500) * (resolution - 1))
      const v = Math.floor(clamp(0.5 + y / 500) * (resolution - 1))
      const index = (v * resolution + u) * 4
      const cover = pixels !== null && pixels[index + 3] > 70
      const red = cover ? pixels[index] : 114 + 88 * Math.cos((x + y) / 80)
      const green = cover ? pixels[index + 1] : 120 + 105 * Math.sin(y / 109 - x / 154)
      const blue = cover ? pixels[index + 2] : 154 + 61 * Math.sin(x / 34)
      const ink = plateIndex === 0 ? 1 - (red * 0.77 + green * 0.23) / 255
        : 1 - (green * 0.74 + blue * 0.26) / 255
      const r = step * Math.sqrt(clamp(ink * defaults.inkGain + (rnd() - 0.5) * 0.06)) * 0.56
      if (r < 0.15) continue
      dots.moveTo(x + r, y)
      dots.arc(x, y, r, 0, TAU)
    }
  }
  c.fillStyle = tint(color, 0.85)
  c.fill(dots)
  // Accumulated ink darkens the perimeters of large dots and the cut stencil.
  c.lineWidth = low ? 0.56 : 0.89
  c.strokeStyle = tint(blend(color, p.shade, 0.4), 0.61)
  c.stroke(dots)
  c.lineWidth = 2.7
  ellipse(c, 0, 0, 245)
  c.stroke()
  if (!low) {
    c.globalCompositeOperation = 'destination-out'
    const pores = new Path2D()
    for (let i = 0; i < defaults.pores; i++) {
      const angle = rnd() * TAU
      const radius = 245 * Math.sqrt(rnd())
      const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius
      const size = 0.31 + rnd() ** 3 * 1.34
      pores.moveTo(x + size, y)
      pores.arc(x, y, size, 0, TAU)
    }
    c.fillStyle = tint(p.ground, 0.67)
    c.fill(pores)
    for (let n = 0; n < crackCount; n++) {
      let x = rnd() * 470 - 235
      let y = rnd() * 470 - 235
      let direction = rnd() * TAU
      c.lineWidth = 0.45 + rnd() * 0.9
      for (let k = 0; k < 12; k++) {
        direction += (rnd() - 0.5) * 1.35
        const nx = x + 6 * Math.cos(direction)
        const ny = y + 6 * Math.sin(direction)
        rule(c, x, y, nx, ny)
        x = nx
        y = ny
      }
    }
  }
  return plate
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const pixels = low ? null : sampleArt(s.cover, defaults.resolution)
  const cyan = separation(s, pixels, 0)
  const magenta = separation(s, pixels, 1)
  return {
    draw(f) {
      const dx = defaults.misregister + Math.cos(f.t * 0.215) * 2.16 + f.mid * 3
      const dy = Math.sin(f.t * 0.22) * 3.25 - 2.4
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.translate(800 + side * 634, side < 0 ? 482 : 391)
        ctx.rotate(side * 0.132)
        ctx.globalAlpha = side === 1 ? 0.78 : 0.88
        const [a, b] = side < 0 ? [cyan, magenta] : [magenta, cyan]
        a.print(ctx, -276, -276)
        ctx.globalCompositeOperation = p.dark ? 'screen' : 'multiply'
        b.print(ctx, -276 + side * dx, -276 + dy)
        ctx.globalCompositeOperation = 'source-over'
        for (const i of [0, 1]) {
          const x = -side * 242 + i * side * dx
          const y = -227 + i * dy
          ctx.strokeStyle = i ? p.main : p.accent
          ellipse(ctx, x, y, 7)
          ctx.stroke()
          rule(ctx, x - 14, y, x + 14, y)
          rule(ctx, x, y - 14, x, y + 14)
        }
        ctx.restore()
      }
    },
    dispose() {
      cyan.dispose()
      magenta.dispose()
    },
  }
}
