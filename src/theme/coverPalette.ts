import { rec601Luminance, type CoverAnalysis, type RgbColor } from './posterTheme'

interface Swatch {
  r: number
  g: number
  b: number
  weight: number
}

const swatch = (): Swatch => ({ r: 0, g: 0, b: 0, weight: 0 })

function accumulate(color: Swatch, r: number, g: number, b: number, weight: number) {
  color.r += r * weight
  color.g += g * weight
  color.b += b * weight
  color.weight += weight
}

function average(color: Swatch): RgbColor {
  return {
    r: Math.round(color.r / color.weight),
    g: Math.round(color.g / color.weight),
    b: Math.round(color.b / color.weight),
  }
}

function hueBin(r: number, g: number, b: number, brightest: number, delta: number, bins: number) {
  const h = brightest === r ? (g - b) / delta
    : brightest === g ? 2 + (b - r) / delta
    : 4 + (r - g) / delta
  return Math.floor(((h * 60 + 360) % 360) * bins / 360)
}

/** Derive the poster polarity and four atmosphere pigments in a single sample traversal. */
export function analyzeCoverPixels(pixels: Uint8ClampedArray): CoverAnalysis {
  const bins = Array.from({ length: 36 }, () => ({ ...swatch(), saturation: 0 }))
  const shadow = swatch(), highlight = swatch()
  let totalLuminance = 0
  let visible = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255
    if (alpha < 0.5) continue
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2]
    const luminance = rec601Luminance({ r, g, b })
    totalLuminance += luminance * alpha
    visible += alpha
    // Never give pure white or pure black zero weight on a monochrome sleeve.
    accumulate(shadow, r, g, b, alpha * (1.001 - luminance) ** 5)
    accumulate(highlight, r, g, b, alpha * (luminance + 0.001) ** 5)

    const brightest = Math.max(r, g, b)
    const delta = brightest - Math.min(r, g, b)
    const saturation = brightest === 0 ? 0 : delta / brightest
    if (brightest / 255 < 0.12 || saturation < 0.16) continue
    const bin = bins[hueBin(r, g, b, brightest, delta, bins.length)]
    accumulate(bin, r, g, b, alpha)
    bin.saturation += saturation * alpha
  }
  if (!visible) throw new Error('The cover image produced no visible pixels to sample.')

  // Preserve the existing dominant hue rule and its small saturation tie-breaker.
  const score = (bin: (typeof bins)[number]) =>
    bin.weight ? bin.weight * (1 + bin.saturation / bin.weight * 0.15) : 0
  const dominant = bins.reduce((best, bin) => score(bin) > score(best) ? bin : best)
  const luminance = totalLuminance / visible
  const grey = Math.round(255 * luminance)
  // With no chromatic bin, keep a neutral theme while retaining the actual exposure.
  const primary = dominant.weight ? average(dominant) : { r: grey, g: grey, b: grey }
  const primaryIndex = bins.indexOf(dominant)
  let secondary: Swatch | undefined
  let bestScore = 0
  for (const [index, bin] of bins.entries()) {
    const offset = Math.abs(index - primaryIndex)
    const distance = Math.min(offset, bins.length - offset)
    if (distance < 4 || bin.weight < Math.max(2, visible * 0.008)) continue
    const relevance = (bin.weight + bin.saturation) * Math.min(1, distance / 9)
    if (relevance > bestScore) {
      bestScore = relevance
      secondary = bin
    }
  }
  return {
    averageRgb: primary,
    secondaryRgb: secondary ? average(secondary) : undefined,
    highlightRgb: average(highlight),
    shadowRgb: average(shadow),
    luminance,
  }
}
