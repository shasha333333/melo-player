import { random } from '../painting'
import { SoundNodes } from '../soundNodes'
import type { SoundFactory } from '../studio'
import { arrival, taps, roomDecay } from './timing'

const defaults = {
  earlyGain: 0.34,
  diffusion: 3.16,
  dry: 0.922,
  send: 0.28,
  lowCut: 153,
  airLoss: 4510,
  seed: 5551,
}

function impulse(ctx: AudioContext) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(2, Math.round(rate * roomDecay), rate)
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
      const envelope = Math.min(1, t * 118) * Math.exp(-t * 6.91 / roomDecay)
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
