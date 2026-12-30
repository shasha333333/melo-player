export interface StillFrame {
  readonly seconds: number
  readonly duration: number
  readonly lyric: string | null
  readonly scene: HTMLCanvasElement | null
}

// Copy pixels synchronously, before font loading, image decoding or the next playback tick.
// The live renderer owns the particle history. Do not advance it or allocate another audio graph.
export function captureScene(stage: HTMLElement | null): HTMLCanvasElement | null {
  if (!stage) return null
  const layer = stage.querySelector<HTMLElement>('.atmo-layer')
  const background = layer?.querySelector('canvas')
  const vu = stage.querySelector<HTMLCanvasElement>('.atmo-vu')
  const wave = stage.querySelector<HTMLCanvasElement>('.atmo-wave')
  if ((!background || background.width <= 1) && !vu && !wave) return null

  const canvas = document.createElement('canvas')
  canvas.width = 1440
  canvas.height = 810
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = getComputedStyle(stage).getPropertyValue('--atmo-ground').trim()
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  if (layer && background && background.width > 1) {
    ctx.globalAlpha = Number(getComputedStyle(layer).opacity)
    ctx.drawImage(background, 0, 0, 1440, 810)
  }
  if (vu) {
    ctx.globalAlpha = Number(getComputedStyle(vu).opacity)
    ctx.drawImage(vu, 0, 208, 1440, 351)
  }
  if (wave) {
    ctx.globalAlpha = Number(getComputedStyle(wave).opacity)
    ctx.drawImage(wave, 360, 715, 720, 27)
  }
  return canvas
}
