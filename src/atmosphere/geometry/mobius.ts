import { blend, clamp, TAU, tint, wash, type Palette } from '../painting'
import type { Renderer, Studio } from '../studio'

export const defaults = {
  segments: 132, strips: 9, radius: 517, halfWidth: 116, tilt: 1.12, lens: 1880,
  yaw: 0.089, rotation: 0.176, twist: 0.5, transverse: 4, gloss: 12,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.shade, 0.1),
    accent: blend(p.accent, p.light, 0.075),
    light: blend(p.light, p.accent, 0.13),
    shade: blend(p.shade, p.main, 0.17),
    ground: blend(p.ground, p.main, 0.037),
  }
}

interface Vertex { x: number; y: number; z: number; normal: number; glint: number }
interface Quad { a: Vertex; b: Vertex; c: Vertex; d: Vertex; i: number; j: number; depth: number }

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const n = low ? 68 : defaults.segments
  const m = low ? 4 : defaults.strips
  const vertices: Vertex[] = Array.from({ length: (n + 1) * (m + 1) }, () => ({ x: 0, y: 0, z: 0, normal: 0, glint: 0 }))
  const quads: Quad[] = []
  const pigment = Array.from({ length: 32 }, (_, i) => {
    const body = blend(p.main, p.accent, i / 31)
    return Array.from({ length: 12 }, (_, level) => blend(body, p.light, level * 0.048))
  })
  const node = (i: number, j: number) => vertices[i * (m + 1) + j]
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      quads.push({ a: node(i, j), b: node(i + 1, j), c: node(i + 1, j + 1), d: node(i, j + 1), i, j, depth: 0 })
    }
  }
  return {
    draw(f) {
      const lean = defaults.tilt + 0.15 * Math.sin(f.t * 0.094)
      const roll = Math.sin(f.t * 0.137) * 0.192 - 0.11
      const yaw = f.t * defaults.yaw + f.progress * 0.51
      const ca = Math.cos(lean), sa = Math.sin(lean)
      const cr = Math.cos(roll), sr = Math.sin(roll)
      for (let i = 0; i <= n; i++) {
        const u = i / n * TAU
        const phi = u * defaults.twist + Math.sin(f.t * defaults.rotation) * 0.28
        const co = Math.cos(u + yaw), si = Math.sin(u + yaw)
        const cp = Math.cos(phi), sp = Math.sin(phi)
        for (let j = 0; j <= m; j++) {
          // At u = 2π, v and -v meet. No second surface is added to conceal the twist.
          const v = (2 * j / m - 1) * defaults.halfWidth * (1 + f.bass * 0.056)
          const radius = defaults.radius + v * cp
          const x = radius * co
          const y = radius * si
          const z = v * sp
          const py = y * ca - z * sa
          const depth = y * sa + z * ca
          const projection = defaults.lens / (defaults.lens - depth)
          const q = node(i, j)
          q.x = 800 + projection * (x * cr - py * sr)
          q.y = 371 + projection * (x * sr + py * cr)
          q.z = depth
          // Cross the two surface derivatives in the radial/tangent basis.
          // N changes sign after one circuit. A two-sided response keeps the join invisible.
          const tangent = v * defaults.twist
          const inv = 1 / Math.sqrt(radius * radius + tangent * tangent)
          const nx = (radius * sp * co - tangent * si) * inv
          const ny = (radius * sp * si + tangent * co) * inv
          const nz = -radius * cp * inv
          const tilted = ny * ca - nz * sa
          const facing = ny * sa + nz * ca
          const hx = nx * cr - tilted * sr, hy = nx * sr + tilted * cr
          q.normal = Math.abs(facing)
          q.glint = clamp(Math.abs(-0.41 * hx - 0.56 * hy + 0.72 * facing)) ** defaults.gloss
        }
      }
      for (const quad of quads) quad.depth = (quad.a.z + quad.b.z + quad.c.z + quad.d.z) * 0.25
      quads.sort((a, b) => a.depth - b.depth)
      wash(ctx, 263, 396, 376, 319, p.main, 0.21, 0.37)
      wash(ctx, 1332, 336, 358, 309, p.accent, 0.22, -0.17)
      ctx.lineJoin = 'round'
      for (const q of quads) {
        const alpha = clamp(0.61 + q.depth / 1800, 0.18, 0.96)
        const tone = Math.round(clamp((q.a.normal + q.c.normal) * 0.5) * 31)
        const glint = (q.a.glint + q.b.glint + q.c.glint + q.d.glint) * 0.25
        const material = pigment[tone][Math.round(glint * 11)]
        if (!low || q.j === 0) {
          ctx.fillStyle = tint(material, alpha * (0.23 + q.a.normal * 0.22 + glint * 0.27))
          ctx.beginPath()
          ctx.moveTo(q.a.x, q.a.y)
          ctx.lineTo(q.b.x, q.b.y)
          ctx.lineTo(q.c.x, q.c.y)
          ctx.lineTo(q.d.x, q.d.y)
          ctx.closePath()
          ctx.fill()
        }
        const rim = q.j === 0 || q.j === m - 1
        ctx.strokeStyle = tint(rim && p.dark ? p.light : material, alpha * (rim ? 0.98 : 0.77))
        ctx.lineWidth = rim ? 1.83 : 0.87
        ctx.beginPath()
        ctx.moveTo(q.a.x, q.a.y)
        ctx.lineTo(q.b.x, q.b.y)
        if (q.i % defaults.transverse === 0) ctx.lineTo(q.c.x, q.c.y)
        if (q.j === m - 1) {
          ctx.moveTo(q.c.x, q.c.y)
          ctx.lineTo(q.d.x, q.d.y)
        }
        ctx.stroke()
      }
    },
    dispose() {
      quads.length = 0
      vertices.length = 0
      pigment.length = 0
    },
  }
}
