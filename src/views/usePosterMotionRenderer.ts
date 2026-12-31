import { useEffect, useLayoutEffect, useRef } from 'react'

import { clearGhostLine, drawGhostLine } from '../motion/ghostLineCanvas'
import type { GhostLineFrame } from '../motion/ghostLine'
import { drawPaperGrain } from '../motion/paperGrainCanvas'
import type { PosterMotionFrame } from '../motion/posterMotion'

/**
 * Imperative per-frame renderer for the four poster motion layers and the
 * decorative ghost line. Session state owns the authoritative values; this
 * hook only writes them to the DOM (styles, transforms, shadows and canvases).
 */
export function usePosterMotionRenderer(
  frame: PosterMotionFrame,
  ghostLineFrame: GhostLineFrame,
  spectrumColor: string,
) {
  const windowShadowRef = useRef<HTMLDivElement>(null)
  const coverFrameRef = useRef<HTMLDivElement>(null)
  const coverSheenRef = useRef<HTMLDivElement>(null)
  const grainCanvasRef = useRef<HTMLCanvasElement>(null)
  const ghostLineCanvasRef = useRef<HTMLCanvasElement>(null)
  const lastGrainRef = useRef<{ canvas: HTMLCanvasElement; tick: number } | null>(null)
  const latestGhostLineRef = useRef(ghostLineFrame)
  const latestSpectrumColorRef = useRef(spectrumColor)
  const lastGhostLineRef = useRef<GhostLineFrame | null>(null)
  const lastSpectrumColorRef = useRef<string | null>(null)

  useLayoutEffect(() => {
    const windowShadow = windowShadowRef.current
    if (windowShadow !== null) {
      windowShadow.style.opacity = frame.windowShadow.opacity.toFixed(3)
      windowShadow.style.transform = `translate3d(${frame.windowShadow.translateXPercent.toFixed(2)}%, ${frame.windowShadow.translateYPercent.toFixed(2)}%, 0) scale(${frame.windowShadow.scale.toFixed(3)})`
    }

    const coverFrame = coverFrameRef.current
    if (coverFrame !== null) {
      coverFrame.style.setProperty('--cover-motion-shadow', frame.coverShadowBreath.boxShadow)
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

    latestGhostLineRef.current = ghostLineFrame
    latestSpectrumColorRef.current = spectrumColor
    const ghostLineCanvas = ghostLineCanvasRef.current
    if (
      ghostLineCanvas !== null &&
      (ghostLineFrame !== lastGhostLineRef.current ||
        spectrumColor !== lastSpectrumColorRef.current)
    ) {
      lastGhostLineRef.current = ghostLineFrame
      lastSpectrumColorRef.current = spectrumColor
      if (ghostLineFrame.visible) {
        drawGhostLine(ghostLineCanvas, ghostLineFrame, spectrumColor)
      } else {
        clearGhostLine(ghostLineCanvas)
      }
    }
  }, [frame, ghostLineFrame, spectrumColor])

  useEffect(() => {
    const canvas = ghostLineCanvasRef.current
    if (canvas === null) {
      return
    }

    const redraw = () => {
      const ghostLine = latestGhostLineRef.current
      if (ghostLine.visible) {
        drawGhostLine(canvas, ghostLine, latestSpectrumColorRef.current)
      }
    }

    let observer: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(redraw)
      observer.observe(canvas)
    }
    window.addEventListener('resize', redraw)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', redraw)
    }
  }, [])

  return {
    windowShadowRef,
    coverFrameRef,
    coverSheenRef,
    grainCanvasRef,
    ghostLineCanvasRef,
  }
}
