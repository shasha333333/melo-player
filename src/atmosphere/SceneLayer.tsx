import { useLayoutEffect, useRef } from 'react'
import type { LoadedSong } from '../session/MeloPlayerSession'
import type { AtmosphereAudio } from './AtmosphereAudio'
import type { Scene } from '../config/modes'
import { grainTile, type Palette } from './painting'
import { mountScene, type SceneEffects } from './sceneHost'
import type { ModeModule, VerseProps } from './studio'

interface SceneProps {
  active: { id: Scene; definition: ModeModule } | null
  effects: SceneEffects
  palette: Palette
  song: LoadedSong
  energy: number
  amount: number
  audio: AtmosphereAudio
  verse: VerseProps
}

export function SceneLayer({ active, effects, palette, audio, song, energy, amount, verse }: SceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const previousRef = useRef<HTMLCanvasElement>(null)
  const host = useRef<ReturnType<typeof mountScene>>(null)
  const definition = active?.definition ?? null
  const { fileName, cover, poster, playback } = song
  const title = definition?.resources?.title ? poster.title : ''
  const still = verse.reducedMotion

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    const previous = previousRef.current
    if (!canvas || !previous) return
    return () => {
      canvas.width = canvas.height = 0
      previous.width = previous.height = 0
    }
  }, [])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    const previous = previousRef.current
    if (!canvas || !previous) return
    let fade: Animation | undefined
    let emerge: Animation | undefined
    if (definition && canvas.width > 1 && !still && typeof canvas.animate === 'function') {
      // Retain one downsampled print for the dissolve, never a second live renderer.
      previous.width = Math.min(canvas.width, 1600)
      previous.height = Math.min(canvas.height, 900)
      previous.getContext('2d')?.drawImage(canvas, 0, 0, previous.width, previous.height)
      const timing = { duration: 460, easing: 'ease-in-out' }
      fade = previous.animate([{ opacity: 1 }, { opacity: 0 }], timing)
      emerge = canvas.animate([{ opacity: 0 }, { opacity: 1 }], timing)
      fade.onfinish = () => { previous.width = previous.height = 1 }
    }
    host.current = mountScene(canvas, { definition, palette, audio, title, still })
    return () => {
      host.current?.dispose()
      host.current = null
      if (fade) {
        fade.onfinish = null
        fade.cancel()
        previous.width = previous.height = 1
      }
      emerge?.cancel()
    }
  }, [definition, palette, audio, still, title, fileName, cover])

  // The session drives every frame. No second requestAnimationFrame loop is scheduled.
  useLayoutEffect(() => {
    host.current?.update({
      playing: playback.status === 'playing',
      positionRevision: audio.positionRevision,
      verse, strength: amount, energy,
    }, effects)
  })

  return (
    <div className={definition ? 'atmo-layer' : 'atmo-driver'} aria-hidden="true">
      <canvas ref={canvasRef} width={1} height={1} />
      <canvas ref={previousRef} className="atmo-dissolve" width={1} height={1} />
    </div>
  )
}

export function GrainLayer({ seed }: { seed: number }) {
  const layerRef = useRef<HTMLDivElement>(null)
  // The stationary paper grain is a single tiled texture, not another full-screen fill every tick.
  useLayoutEffect(() => {
    const layer = layerRef.current
    if (!layer) return
    const tile = grainTile(seed)
    let url: string | undefined
    let alive = true
    function density() {
      layer?.style.setProperty('--grain-pitch', 256 / Math.max(1, window.devicePixelRatio || 1) + 'px')
    }
    density()
    window.addEventListener('resize', density)
    tile.toBlob((blob) => {
      tile.width = tile.height = 0
      if (!alive || !blob) return
      url = URL.createObjectURL(blob)
      layer.style.setProperty('--grain-sheet', `url("${url}")`)
    }, 'image/png')
    return () => {
      alive = false
      window.removeEventListener('resize', density)
      layer.style.removeProperty('--grain-sheet')
      layer.style.removeProperty('--grain-pitch')
      if (url) URL.revokeObjectURL(url)
    }
  }, [seed])
  return <div ref={layerRef} className="atmo-grain" aria-hidden="true" />
}
