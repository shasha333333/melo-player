import { blend, ellipse, random, tint, wash, type Palette } from '../painting'
import { SoundNodes } from '../soundNodes'
import { Plate } from '../surfaces'
import type { Renderer, SoundFactory, Studio } from '../studio'

export const defaults = {
  lowCut: 47, top: 7380, shelf: 3280, shelfGain: -6.45,
  quietFloor: 0.49, detectorRate: 4.5, ratio: 20, peak: 0.391,
  softness: 1.68, stars: 91, moonRadius: 64, tide: 0.064,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, '#34435e', 0.32),
    accent: blend(p.accent, '#616887', 0.23),
    shade: blend(p.shade, '#0a101e', 0.48),
    light: blend(p.light, '#d3d9df', 0.34),
    ground: blend(p.ground, p.shade, p.dark ? 0.31 : 0.107),
  }
}

export const prepareSound = true

export const createSound: SoundFactory = (ctx, source, output) => {
  const patch = new SoundNodes(ctx)
  try {
    const signal = patch.input.connect(patch.filter('highpass', defaults.lowCut))
      .connect(patch.filter('highshelf', defaults.shelf, defaults.shelfGain))
      .connect(patch.filter('lowpass', defaults.top))
    if (typeof ctx.createWaveShaper === 'function') {
      const detector = patch.shape((x) => Math.min(1, Math.abs(x) * 16))
      const mono = patch.own(ctx.createGain())
      mono.channelCount = 1
      mono.channelCountMode = 'explicit'
      const curve = patch.shape((x) => defaults.quietFloor +
        (1 - defaults.quietFloor) * (1 - Math.exp(-Math.max(0, x) * defaults.ratio)))
      const gain = patch.own(ctx.createGain())
      gain.gain.value = 0
      // Rectify before mixing to mono, so out-of-phase stereo material cannot close the gate.
      signal.connect(detector)
        .connect(mono)
        .connect(patch.filter('lowpass', defaults.detectorRate))
        .connect(curve)
        .connect(gain.gain)
      signal.connect(patch.shape((x) => defaults.peak * Math.tanh(defaults.softness * x)))
        .connect(gain)
        .connect(output)
    } else {
      const quiet = patch.own(ctx.createGain())
      quiet.gain.value = 0.56
      signal.connect(quiet).connect(output)
    }
    return patch.mount(source, 0)
  } catch (error) {
    patch.dispose()
    throw error
  }
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const sky = new Plate(1600, 900, low ? 0.74 : Math.min(1.5, s.scale))
  const c = sky.ctx
  const rnd = random(p.seed ^ 8171)
  const dark = c.createLinearGradient(0, 0, 0, 900)
  dark.addColorStop(0, tint(p.shade, 0.36))
  dark.addColorStop(0.71, tint(p.main, 0.089))
  dark.addColorStop(1, tint(p.shade, 0.28))
  c.fillStyle = dark
  c.fillRect(0, 0, 1600, 900)
  if (!low) {
    for (let i = 0; i < defaults.stars; i++) {
      const x = i % 2 ? 1152 + rnd() * 405 : 53 + rnd() * 369
      const y = 121 + rnd() * 441
      c.fillStyle = tint(i % 3 ? p.light : p.accent, 0.16 + rnd() * 0.36)
      ellipse(c, x, y, 0.46 + rnd() * 1.04)
      c.fill()
    }
  }
  const moon = new Plate(174, 174, s.scale)
  moon.ctx.fillStyle = tint(p.light, 0.71)
  ellipse(moon.ctx, 87, 87, defaults.moonRadius)
  moon.ctx.fill()
  moon.ctx.globalCompositeOperation = 'destination-out'
  ellipse(moon.ctx, 63, 73, defaults.moonRadius + 1)
  moon.ctx.fill()
  return {
    draw(f) {
      sky.print(ctx)
      const x = 1360 - f.progress * 92
      const y = 246 - Math.sin(f.progress * Math.PI) * 46
      const breath = Math.cos(f.t * defaults.tide)
      wash(ctx, x, y, 361, 354, p.main, 0.21 + breath * 0.032)
      wash(ctx, x, y, 138, 138, p.light, 0.084)
      moon.print(ctx, x - 87, y - 87)
      for (let j = 0; j < (low ? 2 : 6); j++) {
        ctx.beginPath()
        for (let i = 0; i <= 1600; i += 10) {
          const elevation = Math.sin(i / 222 + breath + 0.46 * j) * 56 +
            16 * Math.sin(i / 119 + j * 0.87 + f.t * 0.041)
          ctx.lineTo(i, 591 + j * 37 + elevation)
        }
        ctx.lineTo(1600, 900)
        ctx.lineTo(0, 900)
        ctx.fillStyle = tint(j % 2 ? p.shade : p.accent, 0.072)
        ctx.fill()
      }
    },
    dispose() {
      moon.dispose()
      sky.dispose()
    },
  }
}
