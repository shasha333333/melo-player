import { blend, clamp, fract, TAU, tint, wash, type Palette } from '../painting'
import type { Renderer, Studio } from '../studio'

export const resources = { fps: 45 }

export const defaults = {
  ribs: 31, facets: 5, focalLength: 1240, speed: 0.097,
  sweep: 0.31, phosphor: 0.17, thickness: 1.14, strokeTail: 0.087,
  dwell: 5.6, decaySteps: 7, flyback: 13,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.dark ? p.light : p.shade, 0.34),
    accent: blend(p.accent, p.dark ? p.light : p.shade, 0.27),
    shade: blend(p.shade, '#080c14', 0.48),
    light: blend(p.light, p.main, 0.125),
    ground: blend(p.ground, p.shade, p.dark ? 0.36 : 0.055),
  }
}

interface BeamPoint { x: number; y: number; z: number }

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const ribs = low ? 14 : defaults.ribs
  const sides = defaults.facets
  const points: BeamPoint[] = Array.from({ length: ribs * sides }, () => ({ x: 0, y: 0, z: 0 }))
  const segments: [number, number, number][] = []
  // A continuous traversal winds around the ribs. Blanked return moves have no segment.
  for (let i = 0; i < ribs; i++) {
    for (let j = 0; j < sides; j++) {
      segments.push([i * sides + j, i * sides + (j + 1) % sides, i % 5 ? 0 : 1])
    }
    if (i < ribs - 1) segments.push([i * sides, (i + 1) * sides, 1])
  }
  for (let j = 1; j < sides; j++) {
    for (let i = 0; i < ribs - 1; i++) {
      const u = (j % 2 ? ribs - 1 - i : i) * sides + j
      segments.push([u, u + (j % 2 ? -sides : sides), 1])
    }
  }
  const starts = new Float32Array(segments.length)
  const lengths = new Float32Array(segments.length)
  const bins = low ? 2 : defaults.decaySteps
  return {
    draw(f) {
      const time = f.t * defaults.speed
      const scan = fract(f.t * defaults.sweep + 0.14)
      for (let i = 0; i < ribs; i++) {
        const u = i / (ribs - 1)
        const x = (u - 0.5) * 1250
        const middle = Math.cos(u * TAU + time) * 87
        const radius = 93 + 71 * (0.5 + 0.5 * Math.sin(u * 10.6 - 1.42 * time)) + f.bass * 15
        for (let j = 0; j < sides; j++) {
          const a = j / sides * TAU + u * 3.81 + time
          const y = middle + radius * Math.cos(a)
          const z = radius * Math.sin(a) + 29 * Math.cos(u * 8.3)
          const zoom = defaults.focalLength / (defaults.focalLength - z)
          const q = points[i * sides + j]
          q.x = 800 + x * zoom
          q.y = 411 + (y - x * 0.093) * zoom
          q.z = z
        }
      }
      for (const side of [-1, 1]) {
        wash(ctx, 800 + side * 504, 409, 482, 308, side > 0 ? p.main : p.accent, p.dark ? 0.13 : 0.17)
      }
      ctx.lineCap = 'round'
      const trails = [new Path2D(), new Path2D(), new Path2D(), new Path2D()]
      const tail = Array.from({ length: bins }, () => new Path2D())
      // Advance by actual projected distance. A corner requires a short dwell and
      // a blanked reposition takes time, but it must not draw a diagonal return line.
      let distance = 0
      for (let i = 0; i < segments.length; i++) {
        const [a, b] = segments[i]
        if (i && segments[i - 1][1] !== a) distance += defaults.flyback
        starts[i] = distance
        const dx = points[a].x - points[b].x
        const dy = points[a].y - points[b].y
        lengths[i] = Math.max(0.01, Math.sqrt(dx * dx + dy * dy))
        distance += lengths[i] + defaults.dwell
      }
      distance += defaults.flyback
      const memory = distance * defaults.strokeTail
      const cell = memory / bins
      for (let i = 0; i < segments.length; i++) {
        const [a, b, channel] = segments[i]
        const from = points[a], to = points[b]
        const travelled = distance * fract(scan - starts[i] / distance)
        const id = channel + (from.z + to.z > 0 ? 2 : 0)
        trails[id].moveTo(from.x, from.y)
        trails[id].lineTo(to.x, to.y)
        // Split long projected edges at every phosphor-age boundary. The head,
        // afterglow and blanking travel continuously, including across scan wrap.
        const nearest = Math.max(0, travelled - lengths[i])
        const oldest = Math.min(memory, travelled)
        if (nearest >= oldest) continue
        const dx = to.x - from.x, dy = to.y - from.y
        for (let k = Math.floor(nearest / cell); k < bins && k * cell < oldest; k++) {
          const end = clamp((travelled - Math.max(nearest, k * cell)) / lengths[i])
          const start = clamp((travelled - Math.min(oldest, (k + 1) * cell)) / lengths[i])
          tail[k].moveTo(from.x + start * dx, from.y + start * dy)
          tail[k].lineTo(from.x + end * dx, from.y + end * dy)
        }
      }
      for (const [i, path] of trails.entries()) {
        ctx.lineWidth = i > 1 ? defaults.thickness * 1.24 : defaults.thickness * 0.81
        ctx.strokeStyle = tint(i % 2 ? p.accent : p.main, i > 1 ? 0.71 : 0.34)
        ctx.stroke(path)
      }
      for (let i = bins - 1; i >= 0; i--) {
        const persistence = Math.exp(-2.67 * i / bins)
        if (!low) {
          ctx.lineWidth = 6.2
          ctx.strokeStyle = tint(p.accent, defaults.phosphor * persistence)
          ctx.stroke(tail[i])
        }
        ctx.lineWidth = 1.34 + 0.62 * persistence + f.high * 0.34
        ctx.strokeStyle = tint(p.dark ? p.light : p.ink, 0.94 * persistence)
        ctx.stroke(tail[i])
      }
    },
    dispose() {
      points.length = 0
      segments.length = 0
      starts.fill(0)
      lengths.fill(0)
    },
  }
}
