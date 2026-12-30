import { SoundNodes } from '../soundNodes'
import type { SoundFactory } from '../studio'

const defaults = {
  lowCut: 47,
  top: 7380,
  shelf: 3280,
  shelfGain: -6.45,
  quietFloor: 0.49,
  detectorRate: 4.5,
  ratio: 20,
  peak: 0.391,
  softness: 1.68,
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
