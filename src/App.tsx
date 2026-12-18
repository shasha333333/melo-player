import './App.css'
import { MeloPlayerSession } from './session/MeloPlayerSession'

const session = new MeloPlayerSession()

export function App() {
  const { screen } = session.getSnapshot()

  return (
    <main className="app-shell" data-screen={screen}>
      <p className="app-shell__eyebrow">Local-first lyric poster player</p>
      <h1 className="app-shell__title">Melo Player</h1>
      <span className="app-shell__rule" aria-hidden="true" />
      <p className="app-shell__tagline">本地优先的歌词海报播放器</p>
    </main>
  )
}
