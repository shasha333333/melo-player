import type { CoverAnalyzer, CoverArtwork } from '../session/ports'
import type { CoverAnalysis } from '../theme/posterTheme'
import { analyzeCoverPixels } from '../theme/coverPalette'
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

/** Decode one local image and release its backing store after the shared 32 × 32 sample. */
export class CanvasCoverAnalyzer implements CoverAnalyzer {
  async analyze(cover: CoverArtwork): Promise<CoverAnalysis> {
    const canvas = document.createElement('canvas')
    const url = URL.createObjectURL(coverToBlob(cover))
    try {
      const image = await loadImage(url)
      canvas.width = canvas.height = SAMPLE_SIZE
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('A 2D canvas is not available to sample the cover.')
      context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
      return analyzeCoverPixels(context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data)
    } finally {
      canvas.width = canvas.height = 0
      URL.revokeObjectURL(url)
    }
  }
}
