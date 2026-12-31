import { DEFAULT_WAVE, type WaveSettings } from '../preferences'
import { Plate } from '../surfaces'
import type { EffectRenderer, Studio } from '../studio'

const width = 640
const height = 24
const referenceRms = 0.15
const fixedGain = 3

/** Fit the existing ghost-line slot without changing the height of the lyric area. */
export function createEffect(s: Studio): EffectRenderer | null {
  const slot = s.coverHost?.closest('.poster-stage')?.querySelector('.ghost-line-wrap')
  if (!slot) return null
  const strip = new Plate(width, height, Math.max(1, s.scale))
  const c = strip.ctx
  strip.canvas.className = 'atmo-wave'
  slot.appendChild(strip.canvas)
  c.lineWidth = 1.35
  c.lineCap = 'round'
  c.strokeStyle = s.p.ink

  let settings: WaveSettings = DEFAULT_WAVE
  let loudness = referenceRms
  const curve = new Float32Array(width + 1)

  function paint() {
    // Limit the correction in both directions so a quiet passage stays quiet.
    const correction = settings.autoGain
      ? Math.max(0.5, Math.min(1.8, referenceRms / loudness))
      : 1
    const gain = fixedGain * correction
    const amplitude = (height / 2 - 1) * settings.amplitude / 100
    c.clearRect(0, 0, width, height)
    c.beginPath()
    for (let i = 0; i <= width; i++) {
      const t = i / width
      const taper = Math.min(1, t * 9, (1 - t) * 9)
      c.lineTo(i, height / 2 - amplitude * Math.tanh(curve[i] * gain) * taper)
    }
    c.stroke()
  }

  return {
    setWaveSettings(next) {
      settings = next
      // Redraw the frozen trace without advancing the audio clock or reopening the meter.
      paint()
    },
    draw(frame) {
      const samples = frame.wave
      if (frame.jump) {
        curve.fill(0)
        loudness = referenceRms
      }
      const dt = frame.dt > 0 ? frame.dt : 1 / 30
      let start = 0
      if (samples?.length) {
        let power = 0
        for (let i = 0; i < samples.length; i++) {
          const sample = samples[i]
          power += sample * sample
          // Align successive traces on a rising zero crossing.
          if (!start && i > 0 && i < samples.length / 3 && samples[i - 1] <= 0 && sample > 0) {
            start = i
          }
        }
        const rms = Math.sqrt(power / samples.length)
        // Follow sustained loudness, not individual drum hits. Freeze gain during silence.
        if (rms > 0.005) {
          const seconds = rms > loudness ? 1.6 : 4
          loudness += (rms - loudness) * (1 - Math.exp(-dt / seconds))
        }
      }

      // Smooth across nearby samples and across frames without throttling the renderer.
      const smoothing = settings.smoothing / 100
      const spatial = 1 / (1 + 3 * smoothing * smoothing)
      const response = smoothing === 0 ? 1 : 1 - Math.exp(-dt / (0.2 * smoothing * smoothing))
      let filtered = 0
      for (let i = 0; i <= width; i++) {
        const sample = samples?.length ? samples[start + Math.floor(i / width * samples.length * 0.6)] : 0
        filtered += spatial * (sample - filtered)
        curve[i] += response * (filtered - curve[i])
      }
      paint()
    },
    dispose() { strip.dispose() },
  }
}
