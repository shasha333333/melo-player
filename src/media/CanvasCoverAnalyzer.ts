import type { CoverAnalyzer, CoverArtwork } from '../session/ports'
import { rec601Luminance, type CoverAnalysis } from '../theme/posterTheme'
import { coverToBlob } from './coverBlob'

const SAMPLE_SIZE = 32

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('The cover image could not be decoded.'))
    image.src = url
  })
}

/**
 * Browser adapter for the cover-analysis port: sample the artwork on a 32×32
 * canvas, average its RGB channels and summarise its Rec.601 luminance.
 */

/** Extracts a representative chromatic color while preserving overall cover luminance. */
export class CanvasCoverAnalyzer implements CoverAnalyzer {
  async analyze(cover: CoverArtwork): Promise<CoverAnalysis> {
    const url = URL.createObjectURL(coverToBlob(cover))

    try {
      const image = await loadImage(url)
      const canvas = document.createElement('canvas')
      canvas.width = SAMPLE_SIZE
      canvas.height = SAMPLE_SIZE

      const context = canvas.getContext('2d', {
        willReadFrequently: true,
      })

      if (context === null) {
        throw new Error('A 2D canvas is not available to sample the cover.')
      }

      context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE)

      const pixels = context.getImageData(
        0,
        0,
        SAMPLE_SIZE,
        SAMPLE_SIZE,
      ).data

      const hueBins = 36
      const bins = Array.from({ length: hueBins }, () => ({
        r: 0,
        g: 0,
        b: 0,
        count: 0,
        saturation: 0,
      }))

      let totalLuminance = 0
      let visibleCount = 0

      for (let index = 0; index < pixels.length; index += 4) {
        const alpha = pixels[index + 3] / 255

        if (alpha < 0.5) continue

        const r = pixels[index]
        const g = pixels[index + 1]
        const b = pixels[index + 2]

        const max = Math.max(r, g, b)
        const min = Math.min(r, g, b)
        const delta = max - min

        totalLuminance += rec601Luminance({ r, g, b }) * alpha
        visibleCount += alpha

        const saturation = max === 0 ? 0 : delta / max
        const brightness = max / 255

        // Ignore near-black and nearly neutral pixels for dominant color.
        if (brightness < 0.12 || saturation < 0.16) {
          continue
        }

        let hue = 0

        if (delta > 0) {
          if (max === r) {
            hue = ((g - b) / delta) % 6
          } else if (max === g) {
            hue = (b - r) / delta + 2
          } else {
            hue = (r - g) / delta + 4
          }
        }

        hue = ((hue * 60) % 360 + 360) % 360

        const binIndex = Math.floor((hue / 360) * hueBins)
        const bin = bins[binIndex]

        bin.r += r * alpha
        bin.g += g * alpha
        bin.b += b * alpha
        bin.count += alpha
        bin.saturation += saturation * alpha
      }

      if (visibleCount === 0) {
        throw new Error('The cover image produced no visible pixels to sample.')
      }

      // Select the most representative chromatic hue.
      // Saturation acts as a tie-breaker without allowing tiny vivid areas
      // to dominate large, moderately saturated areas.
      const dominantBin = bins.reduce((best, current) => {
        if (current.count === 0) return best
        if (best.count === 0) return current

        const currentScore =
          current.count * (1 + current.saturation / current.count * 0.15)

        const bestScore =
          best.count * (1 + best.saturation / best.count * 0.15)

        return currentScore > bestScore ? current : best
      })

      // Fall back to the overall average for neutral covers.
      const averageRgb =
        dominantBin.count === 0
          ? {
              r: Math.round(
                bins.reduce((sum, bin) => sum + bin.r, 0) /
                  Math.max(1, bins.reduce((sum, bin) => sum + bin.count, 0)),
              ),
              g: Math.round(
                bins.reduce((sum, bin) => sum + bin.g, 0) /
                  Math.max(1, bins.reduce((sum, bin) => sum + bin.count, 0)),
              ),
              b: Math.round(
                bins.reduce((sum, bin) => sum + bin.b, 0) /
                  Math.max(1, bins.reduce((sum, bin) => sum + bin.count, 0)),
              ),
            }
          : {
              r: Math.round(dominantBin.r / dominantBin.count),
              g: Math.round(dominantBin.g / dominantBin.count),
              b: Math.round(dominantBin.b / dominantBin.count),
            }

      return {
        averageRgb,
        luminance: totalLuminance / visibleCount,
      }
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}
