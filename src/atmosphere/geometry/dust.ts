import { blend, clamp, random, TAU, tint, wash, type Palette } from '../painting'
import type { Renderer, Studio } from '../studio'
import { Plate } from '../surfaces'

export const defaults = {
  count: 3570, economyCount: 640, mass: 420000, satellites: 3,
  softening: 126, depthLayers: 6, drag: 0.064, incline: -0.291,
  pulse: 3.1, parallax: 0.094, minorMass: 67000, aperture: 8.9,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.ink, 0.22),
    accent: blend(p.accent, p.light, 0.083),
    light: blend(p.light, p.main, 0.16),
    shade: blend(p.shade, '#101529', 0.25),
    ground: blend(p.ground, p.shade, 0.046),
  }
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const n = low ? defaults.economyCount : defaults.count
  const rnd = random(p.seed ^ 0x73746172)
  const px = new Float32Array(n), py = new Float32Array(n)
  const vx = new Float32Array(n), vy = new Float32Array(n)
  const r0 = new Float32Array(n), theta = new Float32Array(n)
  const z = new Float32Array(n), omega = new Float32Array(n)
  const satellites = Array.from({ length: defaults.satellites }, (_, i) => ({
    x: 0, y: 0, radius: 382 + 97 * i, phase: i * 2.093 + rnd() * 0.41, speed: 0.032 + 0.011 * i,
  }))
  for (let i = 0; i < n; i++) {
    r0[i] = 238 + (rnd() + rnd()) * 292
    theta[i] = i % 3 * TAU / 3 + 0.0084 * r0[i] + (rnd() + rnd() - 1) * 1.84
    z[i] = rnd() * 2 - 1
    omega[i] = Math.sqrt(defaults.mass / r0[i] ** 3)
  }
  function place(i: number, t: number) {
    const a = theta[i] + t * omega[i]
    px[i] = Math.cos(a) * r0[i]
    py[i] = Math.sin(a) * r0[i]
    vx[i] = -py[i] * omega[i]
    vy[i] = px[i] * omega[i]
  }
  for (let i = 0; i < n; i++) place(i, 0)
  // Defocused foreground particles use a tiny cached circle of confusion. No
  // full-frame filter is needed and the remote points retain their fine edges.
  const bokeh = low ? null : new Plate(32, 32, Math.min(2, s.scale))
  if (bokeh) {
    const c = bokeh.ctx
    const lens = c.createRadialGradient(16, 16, 0, 16, 16, 16)
    lens.addColorStop(0, tint(p.main, 0.31))
    lens.addColorStop(0.52, tint(p.accent, 0.23))
    lens.addColorStop(0.77, tint(p.ink, 0.22))
    lens.addColorStop(0.83, tint(p.light, 0.34))
    lens.addColorStop(1, tint(p.accent, 0))
    c.fillStyle = lens
    c.fillRect(0, 0, 32, 32)
  }
  const paths = Array.from({ length: defaults.depthLayers }, () => new Path2D())
  const colors = Array.from({ length: defaults.depthLayers }, (_, i) =>
    tint(i % 3 === 0 ? p.accent : p.main, 0.29 + i * 0.112))
  return {
    draw(f) {
      for (const sat of satellites) {
        const a = sat.phase + sat.speed * f.t
        sat.x = sat.radius * Math.cos(a)
        sat.y = sat.radius * Math.sin(a)
      }
      ctx.translate(800, 382)
      ctx.rotate(defaults.incline + Math.sin(f.t * 0.07) * 0.061)
      for (const side of [-1, 1]) {
        wash(ctx, 501 * side, 5, 431, 258, side === 1 ? p.accent : p.main, 0.19)
      }
      for (let i = 0; i < paths.length; i++) paths[i] = new Path2D()
      const dt = Math.min(f.dt, 0.085)
      const soft2 = defaults.softening ** 2
      for (let i = 0; i < n; i++) {
        if (low || f.jump) place(i, f.t)
        else {
          const r2 = px[i] * px[i] + py[i] * py[i]
          const radius = Math.sqrt(r2)
          const central = -defaults.mass / (r2 + soft2) ** 1.5
          // Soft central gravity, moving attractors and a weak radial restoring force.
          const radial = (r0[i] - radius) * 0.009 / Math.max(1, radius)
          let ax = px[i] * (central + radial)
          let ay = py[i] * (central + radial)
          for (const sat of satellites) {
            const dx = sat.x - px[i], dy = sat.y - py[i]
            const force = defaults.minorMass / (dx * dx + dy * dy + soft2) ** 1.5
            ax += dx * force
            ay += dy * force
          }
          vx[i] += (ax - defaults.drag * (vx[i] + py[i] * omega[i])) * dt
          vy[i] += (ay - defaults.drag * (vy[i] - px[i] * omega[i])) * dt
          px[i] += vx[i] * dt
          py[i] += vy[i] * dt
        }
        const layer = Math.floor(clamp((z[i] + 1) * 0.5, 0, 0.9999) * paths.length)
        const scale = 1 + z[i] * defaults.parallax + f.impact * defaults.pulse / 530
        const x = px[i] * scale
        const y = py[i] * (0.46 + z[i] * 0.078) * scale + z[i] * 46
        if (bokeh && z[i] > 0.93 && i % 2 === 0) {
          const blur = defaults.aperture * (0.48 + (z[i] - 0.93) * 6.8 + f.mid * 0.1)
          bokeh.print(ctx, x - blur, y - blur, 2 * blur, 2 * blur)
          continue
        }
        const size = (0.58 + layer * 0.179 + (i % 13 === 0 ? 0.7 : 0)) * (1 + f.bass * 0.1)
        paths[layer].moveTo(x + size, y)
        paths[layer].arc(x, y, size, 0, TAU)
      }
      for (const [layer, path] of paths.entries()) {
        ctx.fillStyle = colors[layer]
        ctx.fill(path)
        if (layer === paths.length - 1 && !low) {
          ctx.lineWidth = 2.3
          ctx.strokeStyle = tint(p.light, 0.13)
          ctx.stroke(path)
        }
      }
    },
    dispose() {
      for (const array of [px, py, vx, vy, z, r0, theta, omega]) array.fill(0)
      bokeh?.dispose()
      paths.length = 0
      satellites.length = 0
      colors.length = 0
    },
  }
}
