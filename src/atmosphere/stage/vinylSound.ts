import { random, TAU } from '../painting'
import { SoundNodes } from '../soundNodes'
import type { SoundFactory } from '../studio'
import { vinylSpeed } from './timing'

const defaults = {
  seed: 8189,
  floor: 0.0064,
  click: 0.023,
  grainSeconds: 10.8,
  fleckSeconds: 16.11,
  crackles: 187,
  rumble: 0.0013,
  dry: 0.977,
}

function pressing(ctx: AudioContext, clicks: boolean) {
  // The top cut is below 6 kHz. A bounded noise rate also keeps 192 kHz devices light.
  const rate = Math.min(ctx.sampleRate, 32000)
  const length = Math.floor(rate * (clicks ? defaults.fleckSeconds : defaults.grainSeconds))
  const buffer = ctx.createBuffer(2, length, rate)
  const l = buffer.getChannelData(0), r = buffer.getChannelData(1)
  const rnd = random(defaults.seed + (clicks ? 34 : 0))
  if (clicks) {
    for (let n = 0; n < defaults.crackles; n++) {
      const onset = Math.floor(rnd() * (length - rate * 0.033))
      const level = 0.0025 + rnd() ** 3 * defaults.click
      const balance = 0.24 + rnd() * 0.52
      const decay = 0.00036 + rnd() * 0.0015
      const strike = 1900 + rnd() * 1740
      for (let i = 0; i < rate * 0.016; i++) {
        const t = i / rate
        const transient = level * Math.exp(-t / decay) *
          (0.64 * (rnd() - 0.5) * 2 + 0.36 * Math.sin(TAU * strike * t))
        l[onset + i] += transient * balance
        r[onset + i] += transient * (1 - balance)
      }
    }
  } else {
    let rumble = 0
    const memory = Math.exp(-TAU * 228 / rate)
    for (let i = 0; i < length; i++) {
      rumble = memory * rumble + (rnd() - 0.5) * defaults.rumble
      const edge = Math.min(1, i / 153, (length - i - 1) / 153)
      const grain = edge * (0.87 + 0.13 * Math.cos(TAU * i / rate * vinylSpeed / 60))
      l[i] = grain * (rumble + (rnd() - 0.5) * defaults.floor)
      r[i] = grain * (rumble + (rnd() - 0.5) * defaults.floor)
    }
  }
  return buffer
}

export const createSound: SoundFactory = (ctx, _source, output, position, buffer) => {
  const patch = new SoundNodes(ctx)
  try {
    const rumble = patch.filter('highpass', 92)
    rumble.connect(patch.filter('lowpass', 5810)).connect(output)
    for (const clicks of [false, true]) {
      const loop = patch.own(ctx.createBufferSource())
      const make = () => pressing(ctx, clicks)
      loop.buffer = buffer?.(clicks ? 'flecks' : 'grooves', make) ?? make()
      loop.connect(rumble)
      patch.startLoop(loop, position)
    }
    return { ...patch.mount(null, defaults.dry), resetOnSeek: true }
  } catch (error) {
    patch.dispose()
    throw error
  }
}
