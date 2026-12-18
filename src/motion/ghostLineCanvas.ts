import type { GhostLineFrame } from './ghostLine'

/**
 * Draw the decorative ghost line as a smooth stroked polyline sized to the
 * canvas CSS box and device pixel ratio. The frame carries normalized points
 * from the pure resolver; this function only paints them.
 */
export function drawGhostLine(canvas: HTMLCanvasElement, frame: GhostLineFrame): void {
  const context = canvas.getContext('2d')
  if (context === null) {
    return
  }

  const rect = canvas.getBoundingClientRect()
  const dpr = window.devicePixelRatio || 1
  const width = Math.max(1, Math.round(rect.width * dpr))
  const height = Math.max(1, Math.round(rect.height * dpr))

  if (canvas.width !== width) {
    canvas.width = width
  }
  if (canvas.height !== height) {
    canvas.height = height
  }

  context.clearRect(0, 0, width, height)
  if (!frame.visible || frame.points.length === 0) {
    return
  }

  context.beginPath()
  context.strokeStyle =
    getComputedStyle(canvas).getPropertyValue('--spectrum-color').trim() || 'rgba(42, 40, 37, 0.26)'
  context.lineWidth = Math.max(1, dpr * 0.85)
  const midY = height / 2

  for (const point of frame.points) {
    const x = point.x * width
    const y = midY + point.y * height
    if (point.x === 0) {
      context.moveTo(x, y)
    } else {
      context.lineTo(x, y)
    }
  }

  context.stroke()
}
