import { blend, clamp, random, rule, tint, wash, type Palette } from '../painting'
import { Plate } from '../surfaces'
import type { Renderer, Studio } from '../studio'

export const defaults = {
  spacing: 11, lowSpacing: 21, intervals: 28, contourMajor: 5, erosion: 0.164,
  scale: 1.27, drift: 0.121, ridgeCount: 7, lift: 0.067,
  reliefHeight: 92, lightAngle: 0.81, elevation: 0.76, hillshade: 0.235,
}

export function mapPalette(p: Palette): Palette {
  const mineral = blend(p.main, p.ink, 0.23)
  return {
    ...p,
    main: mineral,
    accent: blend(p.accent, mineral, 0.48),
    shade: blend(p.shade, mineral, 0.095),
    light: blend(p.light, mineral, 0.117),
    ground: blend(p.ground, p.accent, 0.071),
  }
}

// Edge order is top, right, bottom, left. Split a saddle by the sign of the bilinear determinant.
const ordinary: readonly (readonly number[])[] = [
  [], [3, 0], [0, 1], [3, 1], [1, 2], [], [0, 2], [3, 2],
  [2, 3], [2, 0], [], [2, 1], [1, 3], [1, 0], [0, 3], [],
]
const firstSaddle = [0, 1, 2, 3]
const secondSaddle = [3, 0, 1, 2]

function interpolate(a: number, b: number, h: number) {
  return a === b ? 0.5 : clamp((h - a) / (b - a))
}

/** A relief print on the same sample lattice as the contour crossings. Its
 * normals come from the moving heights, so the highlights follow erosion. */
function reliefPlate(s: Studio, cols: number, rows: number, pitch: number) {
  const plate = new Plate(cols, rows)
  const pixels = plate.ctx.createImageData(cols, rows)
  const steepness = defaults.reliefHeight / (2 * pitch)
  const a = defaults.lightAngle
  const horizontal = Math.cos(defaults.elevation)
  const lx = horizontal * Math.cos(a)
  const ly = horizontal * Math.sin(a)
  const lz = Math.sin(defaults.elevation)
  const { p } = s
  const light = parseInt(blend(p.light, p.accent, p.dark ? 0.37 : 0.12).slice(1), 16)
  const shadow = parseInt(blend(p.shade, p.main, p.dark ? 0.29 : 0.5).slice(1), 16)
  return {
    expose(heights: Float32Array) {
      for (let y = 0; y < rows; y++) {
        const up = y > 0 ? -cols : 0
        const down = y + 1 < rows ? cols : 0
        for (let x = 0; x < cols; x++) {
          const i = x + y * cols
          const dx = (heights[x + 1 < cols ? i + 1 : i] - heights[x > 0 ? i - 1 : i]) * steepness
          const dy = (heights[i + down] - heights[i + up]) * steepness
          const diffuse = (lx * dx + ly * dy + lz) / Math.sqrt(1 + dx * dx + dy * dy)
          const exposure = diffuse - lz
          const ink = exposure > 0 ? light : shadow
          const k = i * 4
          pixels.data[k] = ink >> 16
          pixels.data[k + 1] = (ink >> 8) & 255
          pixels.data[k + 2] = ink & 255
          pixels.data[k + 3] = Math.abs(exposure) * defaults.hillshade * (exposure > 0 ? 488 : 187)
        }
      }
      plate.ctx.putImageData(pixels, 0, 0)
      // A pixel at (0.5, 0.5) represents the field sample at (0, 0).
      plate.print(s.ctx, -pitch / 2, -pitch / 2, cols * pitch, rows * pitch)
    },
    dispose() { plate.dispose() },
  }
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const rnd = random(p.seed + 9921)
  const pitch = low ? defaults.lowSpacing : defaults.spacing
  const count = low ? 17 : defaults.intervals
  const cols = Math.ceil(1600 / pitch) + 1
  const rows = Math.ceil(900 / pitch) + 1
  const z = new Float32Array(cols * rows)
  const relief = low ? null : reliefPlate(s, cols, rows, pitch)
  const peaks = Array.from({ length: defaults.ridgeCount }, (_, i) => ({
    x: (i % 2 ? 1210 : 63) + rnd() * 311, cx: 0, cy: 0,
    y: 88 + rnd() * 695, width: 118 + rnd() * 141, height: 103 + rnd() * 172,
    sign: i % 3 ? 1 : -0.75, seed: rnd() * 6.28,
  }))
  const edges = new Float64Array(8)
  return {
    draw(f) {
      const t = f.t * defaults.drift
      for (const peak of peaks) {
        peak.cx = peak.x + 32 * Math.sin(t * 0.57 + peak.seed)
        peak.cy = peak.y + 31 * Math.cos(t + peak.seed)
      }
      for (let j = 0; j < rows; j++) {
        const y = j * pitch
        const bend = Math.sin(y / 95 + t) * 39 + 27 * Math.cos(y / 48 - 0.38 * t)
        for (let i = 0; i < cols; i++) {
          const x = i * pitch + bend
          const v = y + 49 * Math.sin(x / 119 + t * 0.63)
          let h = Math.sin(0.0081 * x + t + v / 178) * 0.36
          for (const peak of peaks) {
            const dx = (x - peak.cx) / peak.width
            const dy = (v - peak.cy) / peak.height
            h += peak.sign * Math.exp(-dx * dx - dy * dy) * defaults.scale
          }
          const wind = Math.sin(x / 51 - v / 79 + 0.61 * t)
          const furrow = low ? wind : wind + Math.cos((x + v) / 29 + wind + t * 0.39) * 0.34
          z[i + j * cols] = h + defaults.erosion * furrow + f.bass * defaults.lift + f.progress * 0.17
        }
      }
      wash(ctx, 149, 509, 507, 394, p.main, 0.16, -0.4)
      wash(ctx, 1433, 319, 455, 375, p.accent, 0.18, -0.36)
      relief?.expose(z)
      const lines = Array.from({ length: count }, () => new Path2D())
      const spacing = 3.7 / count
      const min = -1.39
      for (let y = 0; y < rows - 1; y++) {
        for (let x = 0; x < cols - 1; x++) {
          const i = x + y * cols
          const a = z[i], b = z[i + 1], c = z[i + cols + 1], d = z[i + cols]
          const first = Math.max(0, Math.ceil((Math.min(a, b, c, d) - min) / spacing))
          const last = Math.min(count - 1, Math.floor((Math.max(a, b, c, d) - min) / spacing))
          for (let k = first; k <= last; k++) {
            const h = min + k * spacing
            const code = +(a >= h) + 2 * +(b >= h) + 4 * +(c >= h) + 8 * +(d >= h)
            const links = code === 5 || code === 10
              ? (a - h) * (c - h) > (b - h) * (d - h) ? firstSaddle : secondSaddle
              : ordinary[code]
            edges[0] = x + interpolate(a, b, h); edges[1] = y
            edges[2] = x + 1; edges[3] = y + interpolate(b, c, h)
            edges[4] = x + interpolate(d, c, h); edges[5] = y + 1
            edges[6] = x; edges[7] = y + interpolate(a, d, h)
            for (let l = 0; l < links.length; l += 2) {
              const u = links[l] * 2
              const v = links[l + 1] * 2
              lines[k].moveTo(edges[u] * pitch, edges[u + 1] * pitch)
              lines[k].lineTo(edges[v] * pitch, edges[v + 1] * pitch)
            }
          }
        }
      }
      ctx.lineCap = 'round'
      for (const [i, path] of lines.entries()) {
        const major = i % defaults.contourMajor === 0
        ctx.lineWidth = major ? 2.1 : 0.91
        ctx.strokeStyle = tint(major ? p.accent : p.main, major ? 0.84 : 0.51)
        ctx.stroke(path)
      }
      ctx.strokeStyle = tint(p.ink, 0.48)
      for (let x = 80; x < 1600; x += 80) {
        if (Math.abs(x - 800) < 420) continue
        rule(ctx, x, 744, x, x % 320 ? 749 : 755)
      }
    },
    dispose() {
      relief?.dispose()
      z.fill(0)
      peaks.length = 0
      edges.fill(0)
    },
  }
}
