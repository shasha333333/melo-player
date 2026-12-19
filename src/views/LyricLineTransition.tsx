import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'

interface LyricLineTransitionProps {
  readonly index: number
  readonly kind: 'active' | 'previous'
  readonly reducedMotion: boolean
  readonly text: string | null
}

interface LyricLineFrame {
  readonly index: number
  readonly text: string
}

interface LyricTransitionState {
  readonly current: LyricLineFrame | null
  readonly outgoing: LyricLineFrame | null
  readonly revision: number
}

function createFrame(index: number, text: string | null): LyricLineFrame | null {
  return index < 0 || text === null ? null : { index, text }
}

function sameFrame(left: LyricLineFrame | null, right: LyricLineFrame | null): boolean {
  return (
    left === right ||
    (left !== null && right !== null && left.index === right.index && left.text === right.text)
  )
}

export const LyricLineTransition = memo(function LyricLineTransition({
  index,
  kind,
  reducedMotion,
  text,
}: LyricLineTransitionProps) {
  const [transition, setTransition] = useState<LyricTransitionState>(() => ({
    current: createFrame(index, text),
    outgoing: null,
    revision: 0,
  }))
  const outgoingRef = useRef<HTMLSpanElement>(null)
  const rowClassName = kind === 'active' ? 'lyric-active' : 'lyric-prev'

  const clearOutgoingForRevision = useCallback((targetRevision: number) => {
    setTransition((current) =>
      current.revision === targetRevision && current.outgoing !== null
        ? { ...current, outgoing: null }
        : current,
    )
  }, [])

  useLayoutEffect(() => {
    const nextFrame = createFrame(index, text)
    setTransition((current) => {
      if (sameFrame(current.current, nextFrame)) {
        return reducedMotion && current.outgoing !== null ? { ...current, outgoing: null } : current
      }

      return {
        current: nextFrame,
        outgoing: reducedMotion || nextFrame === null ? null : current.current,
        revision: current.revision + 1,
      }
    })
  }, [index, reducedMotion, text])

  useLayoutEffect(() => {
    const outgoingElement = outgoingRef.current
    if (outgoingElement === null) {
      return
    }

    const handleAnimationCancel = () => {
      clearOutgoingForRevision(transition.revision)
    }
    outgoingElement.addEventListener('animationcancel', handleAnimationCancel)
    return () => {
      outgoingElement.removeEventListener('animationcancel', handleAnimationCancel)
    }
  }, [clearOutgoingForRevision, transition.outgoing, transition.revision])

  return (
    <div className={`lyric-line ${rowClassName}`}>
      {transition.outgoing !== null && (
        <span
          ref={outgoingRef}
          key={`out-${transition.revision}-${transition.outgoing.index}`}
          className={`${rowClassName}__line lyric-line__outgoing`}
          aria-hidden="true"
          onAnimationEnd={() => clearOutgoingForRevision(transition.revision)}
        >
          {transition.outgoing.text}
        </span>
      )}
      {transition.current !== null && (
        <span
          key={`in-${transition.revision}-${transition.current.index}`}
          className={`${rowClassName}__line ${rowClassName}__line--incoming`}
        >
          {transition.current.text}
        </span>
      )}
    </div>
  )
})
