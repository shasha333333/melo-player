import { useRef, useState, type PointerEvent } from 'react'

import { formatTimecode } from './formatTimecode'

interface VerticalProgressBarProps {
  readonly positionSeconds: number
  readonly durationSeconds: number
  readonly onSeek: (seconds: number) => void
}

interface DragState {
  readonly pointerId: number
  readonly ratio: number
}

function clampRatio(ratio: number): number {
  return Math.min(1, Math.max(0, ratio))
}

function resolveRatio(track: HTMLElement | null, clientY: number): number | null {
  if (track === null) {
    return null
  }
  const bounds = track.getBoundingClientRect()
  if (bounds.height <= 0) {
    return null
  }
  return clampRatio((clientY - bounds.top) / bounds.height)
}

export function VerticalProgressBar({
  positionSeconds,
  durationSeconds,
  onSeek,
}: VerticalProgressBarProps) {
  const [drag, setDrag] = useState<DragState | null>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const ratio = durationSeconds > 0 ? positionSeconds / durationSeconds : 0
  const playbackProgress = Number.isFinite(ratio) ? clampRatio(ratio) : 0
  const progress = drag === null ? playbackProgress : drag.ratio
  const progressPercent = `${progress * 100}%`

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || drag !== null) {
      return
    }
    const nextRatio = resolveRatio(trackRef.current, event.clientY)
    if (nextRatio === null) {
      return
    }
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({ pointerId: event.pointerId, ratio: nextRatio })
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag === null || event.pointerId !== drag.pointerId) {
      return
    }
    const nextRatio = resolveRatio(trackRef.current, event.clientY)
    if (nextRatio !== null) {
      setDrag({ pointerId: event.pointerId, ratio: nextRatio })
    }
  }

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (drag === null || event.pointerId !== drag.pointerId) {
      return
    }
    const finalRatio = resolveRatio(trackRef.current, event.clientY) ?? drag.ratio
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    setDrag(null)
    onSeek(finalRatio * durationSeconds)
  }

  const handlePointerCancel = (event: PointerEvent<HTMLDivElement>) => {
    if (drag === null || event.pointerId !== drag.pointerId) {
      return
    }
    setDrag(null)
  }

  return (
    <div
      className={`vertical-progress-wrap${drag === null ? '' : ' is-dragging'}`}
      aria-hidden="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
    >
      <div ref={trackRef} className="vertical-track">
        <div className="vertical-fill" style={{ height: progressPercent }} />
        {drag !== null && (
          <span className="vertical-progress-label" style={{ top: progressPercent }}>
            {formatTimecode(progress * durationSeconds)}
          </span>
        )}
        <div className="vertical-thumb" style={{ top: progressPercent }} />
      </div>
    </div>
  )
}
