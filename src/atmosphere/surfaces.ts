import { trackAllocation } from './rendererSetup'
import { HEIGHT, WIDTH, type Brush } from './painting'
import type { Studio } from './studio'

/** A native backing store with logical dimensions. Free it as soon as a print is retired. */
export class Plate {
  readonly canvas: HTMLCanvasElement
  readonly ctx: Brush
  readonly width: number
  readonly height: number

  constructor(width = WIDTH, height = HEIGHT, density = 1, readback = false) {
    this.width = width
    this.height = height
    const canvas = document.createElement('canvas')
    this.canvas = canvas
    trackAllocation(this)
    canvas.width = Math.max(1, Math.round(width * density))
    canvas.height = Math.max(1, Math.round(height * density))
    const ctx = canvas.getContext('2d', { willReadFrequently: readback })
    if (!ctx) throw new Error('Canvas 2D unavailable')
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
    this.ctx = ctx
  }

  print(ctx: Brush, x = 0, y = 0, w = this.width, h = this.height) {
    ctx.drawImage(this.canvas, x, y, w, h)
  }

  dispose() {
    if (!this.canvas.width && !this.canvas.height) return
    this.canvas.remove()
    this.canvas.width = this.canvas.height = 0
  }
}

/** Same square crop as the player's object-fit cover. Only locally decoded pixels are used. */
export function drawCover(ctx: Brush, image: HTMLImageElement, x: number, y: number, size: number) {
  const side = Math.min(image.naturalWidth, image.naturalHeight)
  if (side <= 0) return
  ctx.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2,
    side, side, x, y, size, size)
}

export function sampleArt(image: HTMLImageElement | null, size: number) {
  if (!image?.naturalWidth) return null
  const sample = new Plate(size, size, 1, true)
  try {
    drawCover(sample.ctx, image, 0, 0, size)
    return sample.ctx.getImageData(0, 0, size, size).data
  } catch {
    return null
  } finally {
    sample.dispose()
  }
}

/** A removable optical coating, below the original sheen, serial number and bevel. */
export function coverSurface(s: Studio) {
  if (!s.cover || !s.coverHost) return null
  const lens = new Plate(400, 400, Math.min(2.5, s.scale))
  lens.canvas.className = 'atmo-lens'
  lens.canvas.setAttribute('aria-hidden', 'true')
  s.coverHost.appendChild(lens.canvas)
  return lens
}

export function fitScale(canvas: HTMLCanvasElement) {
  const bounds = canvas.getBoundingClientRect()
  const ratio = Math.max(1, window.devicePixelRatio || 1)
  const target = Math.max(bounds.width / WIDTH, bounds.height / HEIGHT) * ratio
  return Math.min(2.4, Math.max(0.5, Math.ceil(target * 20) / 20))
}
