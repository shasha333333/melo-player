import { Plate } from '../surfaces'
import type { Renderer, Studio } from '../studio'

/** Fit the existing ghost-line slot without changing the height of the lyric area. */
export function createEffect(s: Studio): Renderer | null {
  const slot = s.coverHost?.closest('.poster-stage')?.querySelector('.ghost-line-wrap')
  if (!slot) return null
  const width = 640
  const height = 24
  const strip = new Plate(width, height, Math.max(1, s.scale))
  const c = strip.ctx
  strip.canvas.className = 'atmo-wave'
  slot.appendChild(strip.canvas)
  c.lineWidth = 1.35
  c.lineCap = 'round'
  c.strokeStyle = s.p.ink
  return {
    draw(frame) {
      c.clearRect(0, 0, width, height)
      c.beginPath()
      const samples = frame.wave
      // Align on a rising zero crossing. Silence and unavailable input stay flat.
      let start = 0
      if (samples) {
        for (let i = 1; i < samples.length / 3; i++) {
          if (samples[i - 1] <= 0 && samples[i] > 0) {
            start = i
            break
          }
        }
      }
      for (let i = 0; i <= width; i++) {
        const t = i / width
        const value = samples ? samples[start + Math.floor(t * samples.length * 0.6)] : 0
        const taper = Math.min(1, t * 9, (1 - t) * 9)
        c.lineTo(i, height / 2 - 11 * Math.tanh(value * 4) * taper)
      }
      c.stroke()
    },
    dispose() { strip.dispose() },
  }
}
