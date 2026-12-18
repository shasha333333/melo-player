import type { CoverAnalysis, CoverAnalyzer, CoverArtwork } from '../session/ports'
import { rec601Luminance } from '../theme/posterTheme'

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
export class CanvasCoverAnalyzer implements CoverAnalyzer {
  async analyze(cover: CoverArtwork): Promise<CoverAnalysis> {
    const blob = new Blob([new Uint8Array(cover.data)], {
      type: cover.mimeType ?? 'application/octet-stream',
    })
    const url = URL.createObjectURL(blob)

    try {
      const image = await loadImage(url)
      const canvas = document.createElement('canvas')
      canvas.width = SAMPLE_SIZE
      canvas.height = SAMPLE_SIZE
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (context === null) {
        throw new Error('A 2D canvas is not available to sample the cover.')
      }

      context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
      const pixels = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data
      let red = 0
      let green = 0
      let blue = 0
      let count = 0

      for (let index = 0; index < pixels.length; index += 4) {
        red += pixels[index]
        green += pixels[index + 1]
        blue += pixels[index + 2]
        count += 1
      }

      if (count === 0) {
        throw new Error('The cover image produced no pixels to sample.')
      }

      const averageRgb = {
        r: Math.round(red / count),
        g: Math.round(green / count),
        b: Math.round(blue / count),
      }

      return { averageRgb, luminance: rec601Luminance(averageRgb) }
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}
