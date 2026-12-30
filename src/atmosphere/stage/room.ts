import { blend, random, rule, tint, wash, type Palette } from '../painting'
import { SoundNodes } from '../soundNodes'
import { Plate } from '../surfaces'
import type { Renderer, SoundFactory, Studio } from '../studio'

export const defaults = {
  decay: 1.58, predelay: 0.017, earlyGain: 0.34, diffusion: 3.16,
  dry: 0.922, send: 0.28, lowCut: 153, airLoss: 4510, seed: 5551,
  depth: 9, ceiling: 238, width: 664, pulse: 0.097,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, '#877c68', 0.19),
    accent: blend(p.accent, p.main, 0.16),
    shade: blend(p.shade, '#24272c', 0.21),
    light: blend(p.light, '#f9eed8', 0.26),
    ground: blend(p.ground, p.accent, 0.067),
  }
}

const taps = [defaults.predelay, 0.023, 0.034, 0.047, 0.061, 0.083]

function arrival(i: number, channel: number) {
  return taps[i] + channel * (i % 2 ? -0.0019 : 0.0027)
}

function impulse(ctx: AudioContext) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(2, Math.round(rate * defaults.decay), rate)
  for (let ch = 0; ch < 2; ch++) {
    const field = buffer.getChannelData(ch)
    const rnd = random(defaults.seed + ch * 1777)
    const onset = 0.032 + ch * 0.003
    const amp = defaults.diffusion / Math.sqrt(rate)
    let previous = 0
    for (let i = Math.round(onset * rate); i < field.length; i++) {
      const t = Math.max(0, i / rate - onset)
      const absorption = 0.065 + 0.82 * (1 - Math.exp(-2.4 * t))
      const white = rnd() * 2 - 1
      const damped = absorption * previous + (1 - absorption) * white
      previous = damped
      const envelope = Math.min(1, t * 118) * Math.exp(-t * 6.91 / defaults.decay)
      field[i] = damped * amp * envelope
    }
    for (let i = 0; i < taps.length; i++) {
      field[Math.round(arrival(i, ch) * rate)] += (i % 2 ? -1 : 1) * (defaults.earlyGain - i * 0.047)
    }
  }
  return buffer
}

export const prepareSound = true

export const createSound: SoundFactory = (ctx, source, output, _position, buffer) => {
  const patch = new SoundNodes(ctx)
  try {
    const walls = patch.filter('highpass', defaults.lowCut)
    const air = patch.filter('lowpass', defaults.airLoss)
    patch.input.gain.value = defaults.send
    patch.input.connect(walls)
    if (typeof ctx.createConvolver === 'function') {
      const convolver = patch.own(ctx.createConvolver())
      convolver.normalize = false
      convolver.buffer = buffer?.('room', () => impulse(ctx)) ?? impulse(ctx)
      walls.connect(convolver).connect(air)
    } else {
      // Finite early reflections only. No feedback loop, even on a reduced Web Audio implementation.
      for (const [i, seconds] of [0.019, 0.039, 0.068].entries()) {
        const delay = patch.own(ctx.createDelay(0.1))
        const gain = patch.own(ctx.createGain())
        gain.gain.value = 0.34 / (1 + i)
        delay.delayTime.value = seconds
        walls.connect(delay).connect(gain).connect(air)
      }
    }
    air.connect(output)
    return { ...patch.mount(source, defaults.dry), resetOnSeek: true }
  } catch (error) {
    patch.dispose()
    throw error
  }
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const hall = new Plate(1600, 900, low ? 0.7 : Math.min(s.scale, 1.49))
  const c = hall.ctx
  const n = low ? 4 : defaults.depth
  c.translate(800, 391)
  for (let i = 0; i < n; i++) {
    const z = 1 + i * 0.144
    const w = defaults.width / z, h = defaults.ceiling / z
    c.strokeStyle = tint(i % 2 ? p.main : p.accent, 0.29 / z)
    c.lineWidth = 1.72 / z
    c.beginPath()
    c.roundRect(-w, -h, w * 2, h * 2.39, [h * 0.39, h * 0.39, 4, 4])
    c.stroke()
    for (const side of [-1, 1]) {
      const x = side * (w - 14)
      c.strokeStyle = tint(p.ink, 0.14)
      for (let j = 0; j < 5; j++) rule(c, x - side * j * 5, -h * 0.57, x - side * j * 5, h * 1.33)
    }
  }
  let tail = 0
  // Keep just the last tenth of a second of the dry signal. Read the same tap
  // offsets as the stereo impulse and interpolate across the display cadence.
  const history: { time: number; intensity: number }[] = []
  function energyAt(time: number) {
    for (let i = history.length - 1; i >= 0; i--) {
      const a = history[i]
      if (a.time > time) continue
      const b = history[i + 1]
      if (!b) return a.intensity
      const mix = (time - a.time) / Math.max(0.001, b.time - a.time)
      return a.intensity + (b.intensity - a.intensity) * mix
    }
    return 0
  }
  return {
    draw(f) {
      tail = f.jump ? f.level : Math.max(f.level, tail * Math.exp(-f.dt / defaults.decay))
      wash(ctx, 800, 159, 878, 436, p.accent, 0.121 + tail * defaults.pulse)
      hall.print(ctx)
      if (!low) {
        if (f.jump) history.length = 0
        history.push({ time: f.t, intensity: f.level * 0.64 + f.impact * 0.36 })
        while (history.length > 2 && history[1].time < f.t - 0.11) history.shift()
        for (let i = 0; i < taps.length; i++) {
          const z = 1 + i * 0.144
          const distance = (defaults.width - 25) / z
          const h = defaults.ceiling / z
          for (const channel of [0, 1]) {
            const x = 800 + (channel === 0 ? -distance : distance)
            const energy = energyAt(f.t - arrival(i, channel))
            ctx.strokeStyle = tint(p.dark ? p.light : p.main, (0.048 + 0.23 * energy) / z)
            ctx.lineWidth = 1.5 + energy * 1.29
            rule(ctx, x, 391 - h * 0.57, x, 391 + h * 1.32)
          }
        }
      }
      for (const side of [-1, 1]) {
        wash(ctx, 800 + side * 554, 379, 169, 351, p.main, 0.135 + tail * 0.053, 0.05 * side)
      }
    },
    dispose() {
      hall.dispose()
      history.length = 0
      tail = 0
    },
  }
}
