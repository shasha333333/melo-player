import type { LoadedSong } from '../session/MeloPlayerSession'

interface PosterStageViewProps {
  readonly song: LoadedSong
}

export function PosterStageView({ song }: PosterStageViewProps) {
  const { poster } = song
  const identity = [poster.artist, poster.year].filter((part) => part !== undefined).join(' // ')

  return (
    <main className="poster-stage" data-screen="poster" aria-label="歌词海报舞台">
      <div className="poster-stage__content">
        <header className="poster-stage__meta">
          {identity !== '' && <p className="poster-stage__identity">{identity}</p>}
        </header>

        <section className="poster-stage__hero">
          <h1 className="poster-stage__title">{poster.title}</h1>
          {poster.subtitle !== undefined && (
            <p className="poster-stage__subtitle">{poster.subtitle}</p>
          )}
        </section>

        <footer className="poster-stage__footer">
          {poster.serial !== undefined && <p className="poster-stage__serial">{poster.serial}</p>}
        </footer>
      </div>
    </main>
  )
}
