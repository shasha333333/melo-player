import { blend, clamp, random, rule, tint, wash, type Palette } from '../painting'
import { Plate } from '../surfaces'
import type { Frame, Renderer, Studio } from '../studio'

export const resources = { fps: 45 }

export const defaults = {
  sampleCount: 468, height: 164, scan: 4, decay: 0.147, history: 0.66,
  trigger: 0.018, scanRate: 36, graticule: 80, luminance: 0.82, grille: 0.116,
  dwellBuckets: 5, focus: 1.42, retention: 0.069,
}

export function mapPalette(p: Palette): Palette {
  const phosphor = blend(p.main, p.dark ? '#91d5b1' : '#216a57', 0.28)
  return {
    ...p,
    main: blend(phosphor, p.ink, 0.17),
    accent: blend(p.accent, phosphor, 0.52),
    light: blend(p.light, phosphor, 0.32),
    shade: blend(p.shade, '#061812', 0.29),
    ground: blend(p.ground, p.shade, 0.11),
  }
}

function screen(s: Studio) {
  const { p, low } = s
  const plate = new Plate(1600, 900, low ? 1 : Math.min(s.scale, 1.75))
  const c = plate.ctx
  const rnd = random(p.seed ^ 0x1a5)
  c.fillStyle = tint(p.shade, defaults.grille)
  for (let y = 0; y < 900; y += defaults.scan) c.fillRect(0, y, 1600, 1.29)
  c.strokeStyle = tint(p.main, 0.22)
  c.lineWidth = 0.88
  c.setLineDash([1.6, 5.13])
  for (let x = 0; x <= 1600; x += defaults.graticule) rule(c, x, 0, x, 900)
  for (let y = 10; y < 900; y += defaults.graticule) rule(c, 0, y, 1600, y)
  c.setLineDash([])
  for (let x = 16; x < 1600; x += 16) rule(c, x, 406, x, 414)
  if (!low) {
    for (let i = 0; i < 4800; i++) {
      c.fillStyle = tint(i % 2 ? p.light : p.shade, 0.14)
      c.fillRect(rnd() * 1600, rnd() * 900, 0.85, 1.17)
    }
  }
  return plate
}

function trigger(samples: Float32Array) {
  const limit = Math.floor(samples.length * 0.41)
  // Align a rising, positive-slope crossing so successive frames do not slide sideways.
  let best = 0, slope = 0
  for (let i = 1; i < limit; i++) {
    const d = samples[i] - samples[i - 1]
    if (samples[i - 1] <= 0 && samples[i] > 0 && d > slope) {
      // Fractional crossing keeps the time base stable across sample boundaries.
      best = i - samples[i] / d
      slope = d
      if (slope > defaults.trigger) return best
    }
  }
  return best
}

function sweep(f: Frame, filtered: Float32Array, detailed: boolean) {
  const samples = f.wave
  const start = samples ? trigger(samples) : 0
  const retain = f.jump ? 0 : Math.exp(-f.dt / defaults.retention)
  const path = new Path2D()
  const dwell = Array.from({ length: detailed ? defaults.dwellBuckets : 0 }, () => new Path2D())
  const dx = 1600 / (filtered.length - 1)
  let previousY = 0, lastBin = -1
  for (let i = 0; i < filtered.length; i++) {
    const x = i / (filtered.length - 1)
    let y = 0
    if (samples) {
      const position = start + x * (samples.length * 0.54 - 3)
      const j = Math.floor(position)
      const mix = position - j
      const a = samples[j] + 2 * samples[j + 1] + samples[j + 2]
      const b = samples[j + 1] + 2 * samples[j + 2] + samples[j + 3]
      y = (a + mix * (b - a)) * 0.25
      y *= clamp(1.41 / (0.67 + f.level), 0.86, 1.79)
    } else if (f.synthetic || !f.playing) {
      const t = f.t * 1.52
      y = (0.25 + f.bass * 0.39) * (Math.sin(33 * x - t) + 0.37 * Math.sin(91 * x + t * 0.56))
    }
    filtered[i] = retain * filtered[i] + (1 - retain) * y
    const tube = (x - 0.5) ** 2
    const screenY = 410 + tube * 41 - Math.tanh(filtered[i] * 1.27) * defaults.height
    path.lineTo(x * 1600, screenY)
    if (i > 0 && detailed) {
      // The horizontal time base is fixed. A steep segment covers more phosphor
      // during that interval and deposits less energy per unit length.
      const exposure = dx / Math.hypot(dx, screenY - previousY)
      const bin = Math.min(dwell.length - 1, Math.floor(exposure * dwell.length))
      if (bin !== lastBin) dwell[bin].moveTo(x * 1600 - dx, previousY)
      dwell[bin].lineTo(x * 1600, screenY)
      lastBin = bin
    }
    previousY = screenY
  }
  return { path, dwell }
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const face = screen(s)
  const filtered = new Float32Array(low ? 218 : defaults.sampleCount)
  const traces: { t: number; path: Path2D }[] = []
  return {
    draw(f) {
      if (f.jump) traces.length = 0
      wash(ctx, 800, 407, 1179, 469, p.main, 0.23)
      face.print(ctx)
      const { path, dwell } = sweep(f, filtered, !low)
      while (traces.length && f.t - traces[0].t > defaults.history) traces.shift()
      ctx.lineJoin = 'round'
      for (const trace of traces) {
        const persistence = Math.exp(-(f.t - trace.t) / defaults.decay)
        ctx.lineWidth = 1.4 + 1.8 * (1 - persistence)
        ctx.strokeStyle = tint(p.accent, persistence * 0.32)
        ctx.stroke(trace.path)
      }
      for (const [width, opacity] of [[13, 0.052], [5.3, 0.13], [1.72, defaults.luminance]]) {
        ctx.lineWidth = width
        ctx.strokeStyle = tint(p.main, opacity * (0.84 + f.level * 0.29))
        ctx.stroke(path)
      }
      if (!low) {
        for (const [i, strokes] of dwell.entries()) {
          const exposure = (i + 0.5) / dwell.length
          ctx.strokeStyle = tint(p.dark ? p.light : p.ink, 0.26 * exposure * exposure)
          ctx.lineWidth = defaults.focus * (0.67 + 0.33 * exposure)
          ctx.stroke(strokes)
        }
        const scan = (f.t * defaults.scanRate + 237) % 1180 - 140
        wash(ctx, 800, scan, 1578, 89, p.main, 0.084)
        traces.push({ t: f.t, path })
      }
    },
    dispose() {
      face.dispose()
      traces.length = 0
      filtered.fill(0)
    },
  }
}
