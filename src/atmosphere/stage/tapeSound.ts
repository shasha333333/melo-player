import { SoundNodes } from '../soundNodes'
import type { SoundFactory } from '../studio'

const defaults = {
  head: 196,
  lowShelf: 1.76,
  shoulder: 4380,
  treble: -3.82,
  drive: 1.42,
  level: 0.696,
  bias: 0.048,
  flutter: 0.31,
  responseDrift: 0.28,
}

export const prepareSound = true

export const createSound: SoundFactory = (ctx, source, output) => {
  const patch = new SoundNodes(ctx)
  try {
    const shelf = patch.filter('highshelf', defaults.shoulder, defaults.treble)
    const bias = Math.tanh(defaults.bias)
    const saturation = patch.shape((x) => defaults.level * (Math.tanh(x * defaults.drive + defaults.bias) - bias))
    const drift = patch.own(ctx.createOscillator())
    const modulation = patch.own(ctx.createGain())
    modulation.gain.value = defaults.responseDrift
    drift.frequency.value = defaults.flutter
    drift.type = 'sine'
    // Modulate the tape's top-end response without adding a delayed copy of the dry music.
    drift.connect(modulation).connect(shelf.gain)
    patch.input.connect(patch.filter('lowshelf', defaults.head, defaults.lowShelf))
      .connect(shelf)
      .connect(saturation)
      .connect(patch.filter('highpass', 21))
      .connect(output)
    patch.start(drift)
    return patch.mount(source, 0)
  } catch (error) {
    patch.dispose()
    throw error
  }
}
