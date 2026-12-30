import { memo, useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

interface LyricLineTransitionProps {
  readonly children?: ReactNode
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
  children,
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
  // Timed inline renderers animate their own entrance. Compositing an old
  // plain-text line over the new caption would obscure the first syllables.
  const allowExit = !reducedMotion && children == null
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
        return !allowExit && current.outgoing !== null ? { ...current, outgoing: null } : current
      }

      return {
        current: nextFrame,
        outgoing: allowExit && nextFrame !== null ? current.current : null,
        revision: current.revision + 1,
      }
    })
  }, [index, allowExit, text])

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
          {children ?? transition.current.text}
        </span>
      )}
    </div>
  )
})
