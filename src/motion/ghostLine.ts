/** The prototype's decorative ghost line spans 84 segments sampled at i = 0..84. */
export const GHOST_LINE_SEGMENTS = 84

export interface GhostLinePoint {
  /** Horizontal position normalized to 0..1 across the canvas width. */
  readonly x: number
  /** Vertical offset from the midline in canvas-height units. */
  readonly y: number
}

export interface GhostLineFrame {
  readonly visible: boolean
  readonly points: ReadonlyArray<GhostLinePoint>
}

export interface GhostLineInput {
  readonly visible: boolean
  readonly timeSeconds: number
  readonly energy: number
  readonly reducedMotion: boolean
}

function buildGhostLinePoints(timeSeconds: number, energy: number): GhostLinePoint[] {
  const points: GhostLinePoint[] = []
  for (let index = 0; index <= GHOST_LINE_SEGMENTS; index += 1) {
    const norm = index / GHOST_LINE_SEGMENTS
    const envelope = Math.sin(norm * Math.PI)
    const wave =
      Math.sin(norm * 12 - timeSeconds * 2.0) * 0.6 + Math.sin(norm * 24 + timeSeconds * 1.3) * 0.4
    points.push({
      x: norm,
      y: wave * (0.16 + energy * 0.3) * envelope,
    })
  }
  return points
}

const HIDDEN_GHOST_LINE_FRAME: GhostLineFrame = { visible: false, points: [] }
const STATIC_GHOST_LINE_POINTS = buildGhostLinePoints(0, 0)
const STATIC_GHOST_LINE_FRAME: GhostLineFrame = {
  visible: true,
  points: STATIC_GHOST_LINE_POINTS,
}

/**
 * Decorative synthetic wave ported from the prototype. It is not a real
 * spectrum: two sine components are shaped by a symmetric envelope, the sole
 * audio clock and real playback energy. Hidden and reduced-motion frames reuse
 * stable objects so the renderer can skip redundant canvas work.
 */
export function resolveGhostLine(input: GhostLineInput): GhostLineFrame {
  if (!input.visible) {
    return HIDDEN_GHOST_LINE_FRAME
  }
  if (input.reducedMotion) {
    return STATIC_GHOST_LINE_FRAME
  }
  return { visible: true, points: buildGhostLinePoints(input.timeSeconds, input.energy) }
}
