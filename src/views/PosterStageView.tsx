import { useEffect, useRef, useState, type CSSProperties } from 'react'

import { coverToBlob } from '../media/coverBlob'
import { PAPER_GRAIN_HEIGHT, PAPER_GRAIN_WIDTH } from '../motion/paperGrainCanvas'
import type { MotionLayerId, PosterMotionFrame, PosterMotionSettings } from '../motion/posterMotion'
import type { LoadedSong, PlaybackStatus } from '../session/MeloPlayerSession'
import type { CoverArtwork } from '../session/ports'
import type { ResolvedTheme, ThemeTokens, ThemeStrategy } from '../theme/posterTheme'
import { formatTimecode } from './formatTimecode'
import { SettingsDrawer } from './SettingsDrawer'
import { usePosterMotionRenderer } from './usePosterMotionRenderer'

interface PosterStageViewProps {
  readonly song: LoadedSong
  readonly theme: ResolvedTheme
  readonly motion: PosterMotionSettings
  readonly motionFrame: PosterMotionFrame
  readonly errorMessage: string | null
  readonly onPlay: () => void
  readonly onPause: () => void
  readonly onSelectTheme: (strategy: ThemeStrategy) => void
  readonly onSetMotionEnabled: (layer: MotionLayerId, enabled: boolean) => void
  readonly onSetWindowShadowOpacity: (opacity: number) => void
  readonly onSetCoverShadowBreathAmplitude: (amplitude: number) => void
  readonly onSetPaperGrainOpacity: (opacity: number) => void
}

function playbackActionLabel(status: PlaybackStatus): string {
  switch (status) {
    case 'playing':
      return '暂停'
    case 'paused':
      return '继续播放'
    case 'ended':
      return '重播'
    case 'error':
      return '重试播放'
    case 'ready':
      return '播放'
  }
}

function PlaybackIcon({ status }: { readonly status: PlaybackStatus }) {
  if (status === 'playing') {
    return (
      <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
        <rect x="6" y="5" width="4" height="14" rx="1" />
        <rect x="14" y="5" width="4" height="14" rx="1" />
      </svg>
    )
  }

  if (status === 'ended' || status === 'error') {
    return (
      <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20 11a8 8 0 1 0-2.34 6.66" />
        <path d="M20 4v7h-7" />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
      <path d="M8 5.5v13l11-6.5z" />
    </svg>
  )
}

function EmbeddedCoverImage({
  cover,
  title,
}: {
  readonly cover: CoverArtwork
  readonly title: string
}) {
  const imageRef = useRef<HTMLImageElement>(null)
  const [undecodableCover, setUndecodableCover] = useState<CoverArtwork | null>(null)

  useEffect(() => {
    if (imageRef.current === null || undecodableCover === cover) {
      return
    }

    const objectUrl = URL.createObjectURL(coverToBlob(cover))
    imageRef.current.src = objectUrl

    return () => {
      URL.revokeObjectURL(objectUrl)
    }
  }, [cover, undecodableCover])

  if (undecodableCover === cover) {
    return <CoverPlaceholder />
  }

  return (
    <img
      ref={imageRef}
      className="cover-image"
      alt={`${title} 的封面`}
      draggable={false}
      onError={() => {
        setUndecodableCover(cover)
      }}
    />
  )
}

function CoverPlaceholder() {
  return (
    <div className="cover-placeholder" role="img" aria-label="暂无封面">
      <svg className="cover-placeholder__art" viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="43" fill="none" stroke="currentColor" strokeWidth="1" />
        <circle
          cx="60"
          cy="60"
          r="30"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="2 6"
        />
        <circle cx="60" cy="60" r="15" fill="none" stroke="currentColor" strokeWidth="1" />
        <circle cx="60" cy="60" r="3.5" fill="currentColor" />
      </svg>
      <span className="cover-placeholder__caption">暂无封面</span>
    </div>
  )
}

export function PosterStageView({
  song,
  theme,
  motion,
  motionFrame,
  errorMessage,
  onPlay,
  onPause,
  onSelectTheme,
  onSetMotionEnabled,
  onSetWindowShadowOpacity,
  onSetCoverShadowBreathAmplitude,
  onSetPaperGrainOpacity,
}: PosterStageViewProps) {
  const { poster, playback, cover, coverColorUnavailable } = song
  const identity = [poster.artist, poster.year].filter((part) => part !== undefined).join(' // ')
  const timecode = `${formatTimecode(playback.positionSeconds)} / ${formatTimecode(playback.durationSeconds)}`
  const actionLabel = playbackActionLabel(playback.status)
  const themeStyle: CSSProperties & ThemeTokens = { ...theme.tokens }
  const { windowShadowRef, coverFrameRef, coverSheenRef, grainCanvasRef } =
    usePosterMotionRenderer(motionFrame)

  return (
    <div className="poster-experience" style={themeStyle}>
      <main
        className={`poster-stage ${theme.polarity}`}
        data-screen="poster"
        data-polarity={theme.polarity}
        data-theme-strategy={theme.strategy}
        aria-label="歌词海报舞台"
      >
        <div ref={windowShadowRef} className="window-shadow-layer" aria-hidden="true" />
        <div className="vignette-overlay" aria-hidden="true" />
        <canvas
          ref={grainCanvasRef}
          className="grain-canvas"
          width={PAPER_GRAIN_WIDTH}
          height={PAPER_GRAIN_HEIGHT}
          aria-hidden="true"
        />

        <div className="poster-content">
          <header className="top-meta">
            {identity !== '' && <span className="top-meta__identity">{identity}</span>}
            <span className="top-meta__time">{timecode}</span>
          </header>

          <section className="center-hero">
            <div
              ref={coverFrameRef}
              className="cover-frame"
              data-cover={cover === null ? 'placeholder' : 'embedded'}
            >
              {cover === null ? (
                <CoverPlaceholder />
              ) : (
                <EmbeddedCoverImage cover={cover} title={poster.title} />
              )}
              {poster.serial !== undefined && (
                <span className="serial-number">{poster.serial}</span>
              )}
              <div ref={coverSheenRef} className="cover-sheen" aria-hidden="true" />
              <div className="cover-bevel" aria-hidden="true" />
            </div>

            <div className="title-block">
              <h1 className="track-title">{poster.title}</h1>
              {poster.subtitle !== undefined && <p className="track-subtitle">{poster.subtitle}</p>}
            </div>
          </section>

          <footer className="bottom-area">
            <div className="lyric-slot">
              <div className="lyric-prev" />
              <div className="lyric-active" />
            </div>
            <div className="poster-transport">
              {errorMessage !== null && (
                <p className="poster-error" role="alert">
                  {errorMessage}
                </p>
              )}
              <button
                className="poster-play"
                type="button"
                onClick={playback.status === 'playing' ? onPause : onPlay}
              >
                <PlaybackIcon status={playback.status} />
                <span>{actionLabel}</span>
              </button>
            </div>
          </footer>
        </div>
      </main>

      <SettingsDrawer
        themeStrategy={theme.strategy}
        motion={motion}
        coverMissing={cover === null}
        coverColorUnavailable={coverColorUnavailable}
        onSelectTheme={onSelectTheme}
        onSetMotionEnabled={onSetMotionEnabled}
        onSetWindowShadowOpacity={onSetWindowShadowOpacity}
        onSetCoverShadowBreathAmplitude={onSetCoverShadowBreathAmplitude}
        onSetPaperGrainOpacity={onSetPaperGrainOpacity}
      />
    </div>
  )
}
