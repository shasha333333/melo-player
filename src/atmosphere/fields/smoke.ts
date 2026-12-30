import { blend, random, tint, wash, type Palette } from '../painting'
import type { Renderer, Studio } from '../studio'

export const defaults = {
  ribbons: 4, strands: 24, ticks: 109, step: 0.123, decay: 0.0067,
  vorticity: 83, diffusion: 0.031, rise: 69, eddies: 5,
  octaveSize: 162, rollStrength: 24, fineStrength: 9.1,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.ink, 0.21),
    accent: blend(p.accent, p.ink, 0.27),
    light: blend(p.light, p.accent, 0.16),
    shade: blend(p.shade, p.main, 0.19),
    ground: blend(p.ground, p.main, 0.044),
  }
}

interface Eddy {
  x: number
  y: number
  width: number
  spin: number
}

// Store a periodic stream function, never a grid of arbitrary velocity vectors.
// The derivatives of the quintic interpolant vanish at the cell boundaries.
function curlNoise(seed: number) {
  const rnd = random(seed)
  const table = Float32Array.from({ length: 64 * 64 }, () => rnd() * 2 - 1)
  function add(flow: Float64Array, x: number, y: number, strength: number) {
    const i = Math.floor(x), j = Math.floor(y)
    const u = x - i, v = y - j
    const sx = u * u * u * (u * (6 * u - 15) + 10)
    const sy = v * v * v * (v * (6 * v - 15) + 10)
    const dx = 30 * u * u * (u - 1) * (u - 1)
    const dy = 30 * v * v * (v - 1) * (v - 1)
    const a = i & 63, b = (i + 1) & 63
    const c = (j & 63) * 64, d = ((j + 1) & 63) * 64
    const base = table[a + c]
    const east = table[b + c] - base, south = table[a + d] - base
    const cross = table[b + d] - base - east - south
    flow[0] += strength * dy * (south + sx * cross)
    flow[1] -= strength * dx * (east + sy * cross)
  }
  return { add, dispose() { table.fill(0) } }
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const rnd = random(p.seed + 940)
  const eddies: Eddy[] = Array.from({ length: low ? 0 : defaults.eddies }, (_, i) => ({
    x: 128 + rnd() * 247, y: 116 + i * 137, width: 77 + rnd() * 54, spin: (i % 2 ? 1 : -1) * (1 + rnd() * 0.38),
  }))
  const strands = low ? 9 : defaults.strands
  const ticks = low ? 54 : defaults.ticks
  const step = low ? 0.249 : defaults.step
  const sources = Array.from({ length: low ? 2 : defaults.ribbons }, (_, i) => ({
    side: i % 2 === 0 ? -1 : 1,
    origin: 137 + 131 * Math.floor(i / 2) + rnd() * 63,
    angle: rnd() * 6.28,
    ink: i === 0 || i === 3 ? p.main : p.accent,
  }))
  const velocity = new Float64Array(2)
  const field = low ? null : curlNoise(p.seed ^ 0x7a12)

  // v = (dψ/dy, -dψ/dx). Each Fourier mode and Gaussian vortex is divergence-free.
  function curl(x: number, y: number, time: number, falloff: number, breath: number) {
    const a = x / 135 + y / 104 + time
    const b = x / 77 - y / 168 + time * 0.64
    let u = 48 * Math.cos(a) - 22 * Math.sin(b)
    let v = -48 * 104 / 135 * Math.cos(a) - 22 * 168 / 77 * Math.sin(b)
    for (const e of eddies) {
      const dx = (x - e.x) / e.width
      const dy = (y - e.y) / e.width
      const force = e.spin * Math.exp(-(dx * dx + dy * dy)) * defaults.vorticity * 2.3
      u += dy * force
      v -= dx * force
    }
    velocity[0] = u * falloff
    velocity[1] = v * falloff - defaults.rise - breath * 12
    if (field) {
      const a = x / defaults.octaveSize, b = y / defaults.octaveSize
      field.add(velocity, a - time * 0.24, b + time * 0.51, defaults.rollStrength * falloff)
      field.add(velocity, a * 2.39 + time * 0.33 + 9.7, b * 2.39 + time * 0.87,
        defaults.fineStrength * falloff * (0.67 + 0.33 * breath))
    }
  }

  return {
    draw(f) {
      ctx.lineCap = 'round'
      for (const [i, e] of eddies.entries()) {
        e.x = 221 + Math.sin(f.t * 0.171 + i * 3.9 + e.width) * 112
        e.y = 141 + i * 137 + Math.cos(f.t * 0.119 + i) * 49
      }
      for (const ribbon of sources) {
        ctx.save()
        if (ribbon.side > 0) {
          ctx.translate(1600, 0)
          ctx.scale(-1, 1)
        }
        const time = f.t * 0.144 + ribbon.angle
        wash(ctx, ribbon.origin, 497, 226, 491, ribbon.ink, 0.17, -0.19)
        const gradient = ctx.createLinearGradient(0, 875, 0, 48)
        gradient.addColorStop(0, tint(p.shade, 0))
        gradient.addColorStop(0.22, tint(ribbon.ink, low ? 0.21 : 0.13))
        gradient.addColorStop(0.56, tint(blend(ribbon.ink, p.ink, 0.15), low ? 0.28 : 0.16))
        gradient.addColorStop(0.84, tint(ribbon.ink, 0.067))
        gradient.addColorStop(1, tint(ribbon.ink, 0))
        ctx.strokeStyle = gradient
        for (let j = 0; j < strands; j++) {
          const u = j / (strands - 1) - 0.5
          let x = ribbon.origin + Math.sin(time * 1.7) * 62 + u * 64
          let y = 842 + Math.sin(u * 4.8 + time) * 25
          ctx.lineWidth = (low ? 5.4 : 2.7) * (1.27 - Math.abs(u) * 1.13)
          ctx.beginPath()
          ctx.moveTo(x, y)
          let falloff = 0.86 + f.mid * 0.23
          for (let k = 0; k < ticks; k++) {
            // Midpoint advection keeps neighbouring fibres together around a tight roll.
            const t = time - k * step * 0.096
            curl(x, y, t, falloff, f.level)
            if (!low) curl(x + velocity[0] * step * 0.5, y + velocity[1] * step * 0.5, t, falloff, f.level)
            x += velocity[0] * step + u * defaults.diffusion * k
            y += velocity[1] * step
            ctx.lineTo(x, y)
            falloff *= 1 - defaults.decay * (low ? 2 : 1)
          }
          ctx.stroke()
        }
        ctx.restore()
      }
    },
    dispose() {
      field?.dispose()
      eddies.length = 0
      sources.length = 0
      velocity.fill(0)
    },
  }
}
