import { blend, clamp, TAU, tint, wash, type Palette } from '../painting'
import type { Renderer, Studio } from '../studio'

export const resources = { stereo: true }

export const defaults = {
  xFrequency: 3, yFrequency: 2, xRadius: 619, yRadius: 262,
  decay: 0.59, memory: 2.55, spacing: 0.086, precision: 821,
  lag: 0.6, phosphor: 0.28, sweep: 0.49,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.ink, 0.26),
    accent: blend(p.accent, p.ink, 0.163),
    light: blend(p.light, p.main, 0.27),
    shade: blend(p.shade, p.main, 0.117),
    ground: blend(p.ground, p.shade, 0.064),
  }
}

interface Trace {
  path: Path2D
  t: number
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const traces: Trace[] = []
  const gradient = ctx.createLinearGradient(165, 0, 1435, 0)
  gradient.addColorStop(0, p.main)
  gradient.addColorStop(0.46, p.ink)
  gradient.addColorStop(1, p.accent)
  let delta = 0
  let shift = 0
  const count = low ? 316 : defaults.precision
  const xy = new Float32Array(count * 2)
  function point(path: Path2D, index: number) {
    const k = (index + count) % count
    path.lineTo(xy[k * 2], xy[k * 2 + 1])
  }
  return {
    draw(f) {
      if (f.jump) traces.length = 0
      const phase = f.synthetic ? 0.42 + Math.sin(f.t * 0.21) * 0.19 : f.phase
      const pan = f.synthetic ? 0.22 * Math.sin(f.t * 0.43) : f.pan
      const slow = f.jump ? 0 : Math.exp(-f.dt / defaults.lag)
      delta = delta * slow + phase * (1 - slow)
      shift = shift * slow + pan * (1 - slow)
      const a = 0.37 + delta * 0.81 + Math.sin(f.t * 0.159) * 0.46
      const b = shift * 0.43 + Math.cos(f.t * 0.116) * 0.19
      const w = defaults.xRadius + 22 * f.left
      const h = defaults.yRadius + 18 * f.right
      const spin = 0.089 * Math.cos(f.t * 0.123)
      const co = Math.cos(spin), si = Math.sin(spin)
      wash(ctx, 228, 384, 351, 379, p.main, 0.17)
      wash(ctx, 1372, 420, 356, 354, p.accent, 0.17)
      const path = new Path2D()
      for (let i = 0; i < count; i++) {
        const t = i / count * TAU
        const x = Math.sin(t * defaults.xFrequency + a) * w
        const y = Math.sin(t * defaults.yFrequency + b) * h
        xy[i * 2] = 800 + x * co - y * si
        xy[i * 2 + 1] = 389 + x * si + y * co
        point(path, i)
      }
      path.closePath()
      while (traces.length && f.t - traces[0].t > defaults.memory) traces.shift()
      ctx.strokeStyle = gradient
      ctx.lineCap = 'round'
      for (const trace of traces) {
        const age = f.t - trace.t
        ctx.globalAlpha = defaults.phosphor * Math.exp(-age / defaults.decay)
        ctx.lineWidth = 1.1 + age * 0.65
        ctx.stroke(trace.path)
      }
      ctx.globalAlpha = 0.076
      ctx.lineWidth = 10
      ctx.stroke(path)
      ctx.globalAlpha = 0.98
      ctx.lineWidth = 2.13
      ctx.stroke(path)
      const head = Math.floor((f.t * defaults.sweep / TAU % 1) * count)
      const highlight = new Path2D()
      const length = Math.round(count * clamp(0.035 + f.high * 0.036, 0.03, 0.072))
      for (let i = head - length; i <= head; i++) point(highlight, i)
      ctx.strokeStyle = tint(p.dark ? p.light : p.ink, 0.86)
      ctx.lineWidth = 2.6
      ctx.stroke(highlight)
      if (!low && (!traces.length || f.t - traces[traces.length - 1].t >= defaults.spacing)) {
        traces.push({ path, t: f.t })
      }
    },
    dispose() {
      traces.length = 0
      xy.fill(0)
    },
  }
}
