import type { LoadedSong, PlaybackStatus } from '../session/MeloPlayerSession'
import { formatTimecode } from './formatTimecode'

interface PosterStageViewProps {
  readonly song: LoadedSong
  readonly errorMessage: string | null
  readonly onPlay: () => void
  readonly onPause: () => void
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

export function PosterStageView({ song, errorMessage, onPlay, onPause }: PosterStageViewProps) {
  const { poster, playback } = song
  const identity = [poster.artist, poster.year].filter((part) => part !== undefined).join(' // ')
  const timecode = `${formatTimecode(playback.positionSeconds)} / ${formatTimecode(playback.durationSeconds)}`
  const actionLabel = playbackActionLabel(playback.status)

  return (
    <main className="poster-stage" data-screen="poster" aria-label="歌词海报舞台">
      <div className="poster-stage__content">
        <header className="poster-stage__meta">
          {identity !== '' && <p className="poster-stage__identity">{identity}</p>}
          <p className="poster-stage__time">{timecode}</p>
        </header>

        <section className="poster-stage__hero">
          <h1 className="poster-stage__title">{poster.title}</h1>
          {poster.subtitle !== undefined && (
            <p className="poster-stage__subtitle">{poster.subtitle}</p>
          )}
        </section>

        <footer className="poster-stage__footer">
          <div className="poster-stage__transport">
            {errorMessage !== null && (
              <p className="poster-stage__error" role="alert">
                {errorMessage}
              </p>
            )}
            <button
              className="poster-stage__play"
              type="button"
              onClick={playback.status === 'playing' ? onPause : onPlay}
            >
              <PlaybackIcon status={playback.status} />
              <span>{actionLabel}</span>
            </button>
          </div>
          {poster.serial !== undefined && <p className="poster-stage__serial">{poster.serial}</p>}
        </footer>
      </div>
    </main>
  )
}
