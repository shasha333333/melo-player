export const PAPER_GRAIN_WIDTH = 480
export const PAPER_GRAIN_HEIGHT = 270

const grainImageDataCache = new WeakMap<HTMLCanvasElement, ImageData>()

/**
 * Draw the deterministic low-resolution paper grain for a clock-derived tick.
 * The seeded linear-congruential sequence matches the prototype: the same tick
 * always produces the same pixels, independent of refresh counts.
 */
export function drawPaperGrain(canvas: HTMLCanvasElement, tick: number): void {
  const context = canvas.getContext('2d')
  if (context === null) {
    return
  }

  const { width, height } = canvas
  if (width === 0 || height === 0) {
    return
  }

  let imageData = grainImageDataCache.get(canvas)
  if (imageData === undefined || imageData.width !== width || imageData.height !== height) {
    imageData = context.createImageData(width, height)
    grainImageDataCache.set(canvas, imageData)
  }
  const pixels = imageData.data
  let seed = (tick * 9301 + 49297) % 233280

  for (let index = 0; index < pixels.length; index += 4) {
    seed = (seed * 9301 + 49297) % 233280
    const value = Math.floor((seed / 233280) * 255)
    pixels[index] = value
    pixels[index + 1] = value
    pixels[index + 2] = value
    pixels[index + 3] = 255
  }

  context.putImageData(imageData, 0, 0)
}
