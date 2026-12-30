import type { AtmosphereAudio } from './AtmosphereAudio'
import { FrameClock, type Tick } from './frameClock'
import type { Meter } from './meters'
import { HEIGHT, WIDTH, type Palette } from './painting'
import type { ModeModule, Renderer, Studio } from './studio'
import { fitScale } from './surfaces'

export interface SceneOptions {
  definition: ModeModule
  audio: AtmosphereAudio
  palette: Palette
  title: string
  still: boolean
}

export function mountScene(canvas: HTMLCanvasElement, options: SceneOptions) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const { definition, audio, palette, title, still } = options
  const { cover, stereo = false, fps = 30 } = definition.resources ?? {}
  const host = cover
    ? canvas.closest('.poster-stage')?.querySelector<HTMLElement>('.cover-frame') ?? null
    : null
  const clock = new FrameClock(palette.seed)
  let scale = 0
  let renderer: Renderer | null = null
  let meter: Meter | null = null
  let reading = false
  let disposed = false
  let latest: Tick | null = null
  let resizeTimer: number | undefined
  let coverTimer: number | undefined
  let sampled: HTMLImageElement | null = null
  let economy = navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 2

  function disposeRenderer() {
    renderer?.dispose()
    renderer = null
    // A processor may throw before returning its handle, e.g. if its backing store was lost.
    host?.querySelectorAll('canvas.atmo-lens').forEach((node) => node.remove())
  }

  function rebuild() {
    if (!ctx || disposed) return
    disposeRenderer()
    scale = fitScale(canvas)
    const density = economy ? Math.min(1, scale) : scale
    canvas.width = Math.round(WIDTH * density)
    canvas.height = Math.round(HEIGHT * density)
    ctx.setTransform(density, 0, 0, density, 0, 0)
    const image = host?.querySelector<HTMLImageElement>('.cover-image')
    sampled = image?.complete && image.naturalWidth ? image : null
    const studio: Studio = {
      ctx, p: palette, title, scale: density, low: economy, still,
      coverHost: host, cover: sampled,
    }
    try {
      renderer = definition.create(studio)
    } catch {
      if (!economy) {
        economy = true
        rebuild()
      } else disposeRenderer()
    }
  }

  function update(tick: Tick, force = false) {
    if (disposed || !ctx) return
    latest = tick
    const requested = tick.playing && !still && !!renderer
    if (requested !== reading) {
      meter?.close()
      meter = requested ? audio.openMeter(stereo) : null
      reading = requested
    }
    if (!renderer) return
    const frame = clock.next(tick, meter, economy ? Math.min(fps, 20) : fps, force)
    if (!frame) return
    ctx.clearRect(0, 0, WIDTH, HEIGHT)
    ctx.save()
    try {
      renderer.draw(frame)
    } catch {
      ctx.restore()
      if (!economy) {
        economy = true
        rebuild()
        update(tick, true)
      } else {
        disposeRenderer()
        ctx.clearRect(0, 0, WIDTH, HEIGHT)
      }
      return
    }
    ctx.restore()
  }

  function refresh() {
    if (disposed) return
    window.clearTimeout(resizeTimer)
    window.clearTimeout(coverTimer)
    coverTimer = undefined
    rebuild()
    if (latest) update(latest, true)
  }

  function resize() {
    if (disposed || coverTimer !== undefined || fitScale(canvas) === scale) return
    window.clearTimeout(resizeTimer)
    resizeTimer = window.setTimeout(refresh, 115)
  }

  function onCover(event: Event) {
    const image = event.target
    if (!(image instanceof HTMLImageElement) || !image.classList.contains('cover-image')) return
    if (image === sampled || (event.type === 'error' && renderer && !sampled)) return
    refresh()
  }

  // The sibling poster installs its blob URL in the same commit. Give it a chance
  // to decode before preparing thousands of strokes or compiling the GL passes.
  host?.addEventListener('load', onCover, true)
  host?.addEventListener('error', onCover, true)
  const art = host?.querySelector<HTMLImageElement>('.cover-image')
  if (art && (!art.hasAttribute('src') || !art.complete)) {
    canvas.width = canvas.height = 1
    coverTimer = window.setTimeout(refresh, 150)
  } else {
    rebuild()
  }
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null
  if (observer) {
    try { observer.observe(canvas, { box: 'device-pixel-content-box' }) }
    catch { observer.observe(canvas) }
  }
  window.addEventListener('resize', resize)
  canvas.addEventListener('contextrestored', refresh)

  return {
    update,
    dispose() {
      if (disposed) return
      disposed = true
      observer?.disconnect()
      window.clearTimeout(resizeTimer)
      window.clearTimeout(coverTimer)
      sampled = null
      window.removeEventListener('resize', resize)
      canvas.removeEventListener('contextrestored', refresh)
      host?.removeEventListener('load', onCover, true)
      host?.removeEventListener('error', onCover, true)
      meter?.close()
      meter = null
      latest = null
      disposeRenderer()
    },
  }
}
