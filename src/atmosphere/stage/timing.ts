// Shared physical and timing parameters for matching visual and audio or lyric effects.
export const endingHold = 0.15

export const taps = [0.017, 0.023, 0.034, 0.047, 0.061, 0.083]

export function arrival(i: number, channel: number) {
  return taps[i] + channel * (i % 2 ? -0.0019 : 0.0027)
}

export const roomDecay = 1.58

export function response(age: number) {
  const t = Math.min(2.4, age)
  const f = 14.2, d = 6.9
  return Math.exp(-t * d) * (Math.cos(t * f) + d / f * Math.sin(t * f))
}

export const vinylSpeed = 33 + 1 / 3
