import type { AtmosphereAudio } from './AtmosphereAudio'
import { FrameClock, type Tick } from './frameClock'
import type { Meter } from './meters'
import { HEIGHT, WIDTH, type Palette } from './painting'
import type { WaveSettings } from './preferences'
import type { EffectModule, EffectRenderer, Frame, ModeModule, Renderer, Studio } from './studio'
import { fitScale } from './surfaces'

export interface SceneOptions {
  definition: ModeModule | null
  audio: AtmosphereAudio
  palette: Palette
  title: string
  still: boolean
}

export interface SceneEffects {
  waveSettings?: WaveSettings
  coating: EffectModule | null
  visualizer: EffectModule | null
}

function attachment(isCoating = false) {
  let module: EffectModule | null = null
  let renderer: EffectRenderer | null = null
  function dispose() {
    renderer?.dispose()
    renderer = null
    module = null
  }
  return {
    dispose,
    sync(next: EffectModule | null, studio: Studio) {
      if (next === module) return false
      dispose()
      module = next
      if (next) {
        try {
          renderer = next.createEffect(studio)
        } catch {
          // An unavailable local surface must not interrupt the background.
          if (studio.coverHost && isCoating) {
            studio.coverHost.querySelector('canvas.atmo-lens')?.remove()
          }
        }
      }
      return true
    },
    setWaveSettings(settings: WaveSettings) {
      renderer?.setWaveSettings?.(settings)
    },
    get ready() { return !!renderer },
    draw(frame: Frame) {
      try { renderer?.draw(frame) } catch {
        renderer?.dispose()
        renderer = null
      }
    },
  }
}

export function mountScene(canvas: HTMLCanvasElement, options: SceneOptions) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const { definition, audio, palette, title, still } = options
  const { stereo = false, fps = 30 } = definition?.resources ?? {}
  const host = canvas.closest('.poster-stage')?.querySelector<HTMLElement>('.cover-frame') ?? null
  const coating = attachment(true)
  const visualizer = attachment()
  let studio: Studio | null = null
  let currentEffects: SceneEffects = { coating: null, visualizer: null }
  let stereoMeter = false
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
  let sampledUrl = ''
  let economy = navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 2

  function disposeRenderer() {
    coating.dispose()
    visualizer.dispose()
    studio = null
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
    canvas.width = definition ? Math.round(WIDTH * density) : 1
    canvas.height = definition ? Math.round(HEIGHT * density) : 1
    ctx.setTransform(density, 0, 0, density, 0, 0)
    const image = host?.querySelector<HTMLImageElement>('.cover-image')
    sampled = image?.complete && image.naturalWidth ? image : null
    sampledUrl = sampled?.currentSrc ?? ''
    studio = {
      ctx, p: palette, title, scale: density, low: economy, still,
      coverHost: host, cover: sampled,
    }
    try {
      renderer = definition?.create(studio) ?? null
    } catch {
      if (!economy) {
        economy = true
        rebuild()
      } else {
        // Keep the secondary effects usable if the primary scene cannot initialize.
        host?.querySelector('canvas.atmo-lens')?.remove()
      }
    }
  }

  function update(tick: Tick, effects = currentEffects, force = false) {
    if (disposed || !ctx) return
    latest = tick
    const previousWave = currentEffects.waveSettings
    currentEffects = effects
    if (!studio) return
    const changedCoating = coating.sync(effects.coating, studio)
    const changedVisualizer = visualizer.sync(effects.visualizer, studio)
    if (effects.waveSettings && (changedVisualizer || previousWave !== effects.waveSettings)) {
      visualizer.setWaveSettings(effects.waveSettings)
    }
    const hasOutput = !!renderer || coating.ready || visualizer.ready
    const requested = tick.playing && !still && hasOutput
    const wantsStereo = stereo || !!effects.visualizer?.resources?.stereo
    if (requested !== reading || wantsStereo !== stereoMeter) {
      meter?.close()
      meter = requested ? audio.openMeter(wantsStereo) : null
      reading = requested
      stereoMeter = wantsStereo
    }
    if (!hasOutput) return
    const frame = clock.next(tick, meter, economy ? Math.min(fps, 20) : fps,
      force || changedCoating || changedVisualizer)
    if (!frame) return
    coating.draw(frame)
    visualizer.draw(frame)
    if (!renderer) return
    ctx.clearRect(0, 0, WIDTH, HEIGHT)
    ctx.save()
    try {
      renderer.draw(frame)
    } catch {
      ctx.restore()
      if (!economy) {
        economy = true
        rebuild()
        update(tick, currentEffects, true)
      } else {
        renderer.dispose()
        renderer = null
        if (!coating.ready && !visualizer.ready) {
          meter?.close()
          meter = null
          reading = false
        }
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
    if (latest) update(latest, currentEffects, true)
  }

  function resize() {
    if (disposed || coverTimer !== undefined || fitScale(canvas) === scale) return
    window.clearTimeout(resizeTimer)
    resizeTimer = window.setTimeout(refresh, 115)
  }

  function onCover(event: Event) {
    const image = event.target
    if (!(image instanceof HTMLImageElement) || !image.classList.contains('cover-image')) return
    if (event.type === 'load' && image === sampled && image.currentSrc === sampledUrl) return
    if (event.type === 'error' && !sampled) return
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
