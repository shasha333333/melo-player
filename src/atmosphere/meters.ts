import { clamp } from './painting'
import type { Signals } from './studio'

export interface Meter {
  read(): Signals | null
  close(): void
}

function band(data: Uint8Array, width: number, hzA: number, hzB: number) {
  const first = Math.max(1, Math.round(hzA / width))
  const last = Math.min(data.length - 1, Math.max(first, Math.round(hzB / width)))
  if (last < first) return 0
  let power = 0
  for (let i = first; i <= last; i++) power += data[i] * data[i]
  return Math.sqrt(power / (last - first + 1)) / 255
}

function stereoPair(ctx: AudioContext, tap: AudioNode) {
  const splitter = ctx.createChannelSplitter(2)
  const a = ctx.createAnalyser(), b = ctx.createAnalyser()
  a.fftSize = b.fftSize = 2048
  const l = new Float32Array(a.fftSize), r = new Float32Array(b.fftSize)
  // Upmix actual mono sources before splitting so the two VU movements agree.
  const pair = ctx.createGain()
  pair.channelCount = 2
  pair.channelCountMode = 'explicit'
  pair.channelInterpretation = 'speakers'
  tap.connect(pair).connect(splitter)
  splitter.connect(a, 0)
  splitter.connect(b, 1)
  let direction = 1
  return {
    read() {
      a.getFloatTimeDomainData(l)
      b.getFloatTimeDomainData(r)
      let ll = 0, rr = 0, lr = 0
      let rotation = 0, variation = 0
      for (let i = 0; i < l.length; i++) {
        ll += l[i] * l[i]
        rr += r[i] * r[i]
        lr += l[i] * r[i]
        if (i === 0) continue
        const dl = l[i] - l[i - 1], dr = r[i] - r[i - 1]
        rotation += l[i] * dr - r[i] * dl
        variation += dl * dl + dr * dr
      }
      // Correlation supplies the opening angle. The signed swept area of the XY
      // trace distinguishes leading and lagging channels when the turn is coherent.
      const threshold = 0.042 * Math.sqrt((ll + rr) * variation)
      if (Math.abs(rotation) > Math.max(1e-8, threshold)) direction = Math.sign(rotation)
      const norm = Math.sqrt(ll * rr)
      const left = Math.sqrt(ll / l.length), right = Math.sqrt(rr / r.length)
      return {
        left, right,
        phase: norm < 1e-7 ? 0 : direction * Math.acos(clamp(lr / norm, -1, 1)) / Math.PI,
        pan: (right - left) / Math.max(1e-6, Math.hypot(left, right)),
      }
    },
    close() {
      pair.disconnect()
      splitter.disconnect()
      a.disconnect()
      b.disconnect()
    },
  }
}

/** All signals are measured before coloration. A valid all-zero frame is real silence. */
export function openMeter(ctx: AudioContext, source: AudioNode, stereo: boolean): Meter | null {
  let tap: GainNode | null = null
  let analyser: AnalyserNode | null = null
  let pair: ReturnType<typeof stereoPair> | null = null
  let closed = false

  function close() {
    if (closed) return
    closed = true
    if (tap) {
      try { source.disconnect(tap) } catch { /* already disconnected */ }
      tap.disconnect()
    }
    pair?.close()
    analyser?.disconnect()
    pair = null
    analyser = null
    tap = null
  }

  try {
    tap = ctx.createGain()
    analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    analyser.smoothingTimeConstant = 0.57
    analyser.maxDecibels = -8
    analyser.minDecibels = -84
    const bins = new Uint8Array(analyser.frequencyBinCount)
    const wave = new Float32Array(analyser.fftSize)
    const binWidth = ctx.sampleRate / analyser.fftSize
    // Retain the real mono signal if this context cannot split channels.
    if (stereo) {
      try { pair = stereoPair(ctx, tap) } catch { tap.disconnect() }
    }
    tap.connect(analyser)
    source.connect(tap)
    return {
      read() {
        if (!analyser || closed) return null
        try {
          analyser.getByteFrequencyData(bins)
          analyser.getFloatTimeDomainData(wave)
          let sum = 0
          for (let i = 0; i < wave.length; i++) sum += wave[i] * wave[i]
          const rms = Math.sqrt(sum / wave.length)
          const channel = pair?.read() ?? { left: rms, right: rms, phase: 0, pan: 0 }
          const level = clamp(Math.max(rms, (channel.left + channel.right) / 2) * 4.3)
          return {
            ...channel, level, wave,
            bass: band(bins, binWidth, 38, 154),
            mid: band(bins, binWidth, 180, 1620),
            high: band(bins, binWidth, 2100, 9700),
          }
        } catch {
          close()
          return null
        }
      },
      close,
    }
  } catch {
    close()
    return null
  }
}
