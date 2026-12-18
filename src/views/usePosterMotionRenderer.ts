import { useLayoutEffect, useRef } from 'react'

import { drawPaperGrain } from '../motion/paperGrainCanvas'
import type { PosterMotionFrame } from '../motion/posterMotion'

/**
 * Imperative per-frame renderer for the four poster motion layers. Session
 * state owns the authoritative values; this hook only writes them to the DOM
 * (transforms, opacity, box-shadow and the grain canvas).
 */
export function usePosterMotionRenderer(frame: PosterMotionFrame) {
  const windowShadowRef = useRef<HTMLDivElement>(null)
  const coverFrameRef = useRef<HTMLDivElement>(null)
  const coverSheenRef = useRef<HTMLDivElement>(null)
  const grainCanvasRef = useRef<HTMLCanvasElement>(null)
  const lastGrainRef = useRef<{ canvas: HTMLCanvasElement; tick: number } | null>(null)

  useLayoutEffect(() => {
    const windowShadow = windowShadowRef.current
    if (windowShadow !== null) {
      windowShadow.style.opacity = frame.windowShadow.opacity.toFixed(3)
      windowShadow.style.transform = `translate3d(${frame.windowShadow.translateXPercent.toFixed(2)}%, ${frame.windowShadow.translateYPercent.toFixed(2)}%, 0) scale(${frame.windowShadow.scale.toFixed(3)})`
    }

    const coverFrame = coverFrameRef.current
    if (coverFrame !== null) {
      coverFrame.style.boxShadow = frame.coverShadowBreath.boxShadow
    }

    const coverSheen = coverSheenRef.current
    if (coverSheen !== null) {
      coverSheen.style.opacity = frame.embossedSheen.opacity.toFixed(3)
      if (frame.embossedSheen.translateXPercent !== null) {
        coverSheen.style.transform = `translateX(${frame.embossedSheen.translateXPercent.toFixed(2)}%)`
      }
    }

    const grainCanvas = grainCanvasRef.current
    if (grainCanvas !== null) {
      grainCanvas.style.opacity = frame.paperGrain.opacity.toFixed(3)
      const tick = frame.paperGrain.tick
      if (tick !== null) {
        const lastGrain = lastGrainRef.current
        if (lastGrain === null || lastGrain.canvas !== grainCanvas || lastGrain.tick !== tick) {
          drawPaperGrain(grainCanvas, tick)
          lastGrainRef.current = { canvas: grainCanvas, tick }
        }
      }
    }
  }, [frame])

  return { windowShadowRef, coverFrameRef, coverSheenRef, grainCanvasRef }
}
