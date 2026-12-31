import { memo, useLayoutEffect, useRef } from 'react'
import type { PlaybackStatus } from '../session/MeloPlayerSession'

interface VinylProps {
  status: PlaybackStatus
  reducedMotion: boolean
}

// Use a slow display speed (5 rpm). Let the compositor handle steady
// rotation and only sample the motor speed while starting or braking.
export const VinylRecord = memo(function VinylRecord({ status, reducedMotion }: VinylProps) {
  const rotor = useRef<HTMLDivElement>(null)
  const motor = useRef<Animation | null>(null)
  const playing = status === 'playing'

  useLayoutEffect(() => {
    if (!rotor.current) return
    const spin = rotor.current.animate(
      [{ transform: 'rotate(0turn)' }, { transform: 'rotate(1turn)' }],
      { duration: 12_000, iterations: Infinity },
    )
    spin.playbackRate = 0
    motor.current = spin
    return () => {
      spin.cancel()
      motor.current = null
    }
  }, [])

  useLayoutEffect(() => {
    const spin = motor.current
    if (!spin) return
    if (reducedMotion) {
      spin.playbackRate = 0
      spin.pause()
      return
    }

    const from = spin.playbackRate
    const to = playing ? 1 : 0
    if (from === to) {
      if (!playing) spin.pause()
      return
    }
    if (playing) spin.play()
    const start = performance.now()
    const duration = (playing ? 720 : 460) * Math.abs(to - from)
    let frame: number
    const ramp = (now: number) => {
      const t = Math.min(1, Math.max(0, now - start) / duration)
      spin.playbackRate = from + (to - from) * t * t * (3 - 2 * t)
      if (t < 1) frame = requestAnimationFrame(ramp)
      else if (!playing) spin.pause()
    }
    frame = requestAnimationFrame(ramp)
    return () => cancelAnimationFrame(frame)
  }, [playing, reducedMotion])

  return (
    <div className="vinyl-record" aria-hidden="true" data-playing={playing} data-static={reducedMotion}>
      <div ref={rotor} className="vinyl-rotor">
        <div className="vinyl-label"><span>A</span><span>33⅓</span></div>
      </div>
    </div>
  )
})
