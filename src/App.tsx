import { useEffect, useSyncExternalStore } from 'react'

import './App.css'
import { HtmlAudioEngine } from './media/HtmlAudioEngine'
import { MusicMetadataInspector } from './media/MusicMetadataInspector'
import { MeloPlayerSession } from './session/MeloPlayerSession'
import { PosterStageView } from './views/PosterStageView'
import { StartView } from './views/StartView'

const session = new MeloPlayerSession({
  mediaInspector: new MusicMetadataInspector(),
  audioEngine: new HtmlAudioEngine(),
})

export function App() {
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const playbackStatus =
    snapshot.screen === 'poster' && snapshot.song !== null ? snapshot.song.playback.status : null

  useEffect(() => {
    if (playbackStatus !== 'playing') {
      return
    }

    let frame = requestAnimationFrame(function samplePlaybackClock() {
      session.samplePlaybackClock()
      frame = requestAnimationFrame(samplePlaybackClock)
    })

    return () => {
      cancelAnimationFrame(frame)
    }
  }, [playbackStatus])

  if (snapshot.screen === 'poster' && snapshot.song !== null) {
    return (
      <PosterStageView
        song={snapshot.song}
        errorMessage={snapshot.errorMessage}
        onPlay={() => {
          void session.play()
        }}
        onPause={() => {
          session.pause()
        }}
      />
    )
  }

  return (
    <StartView
      loadingFileName={snapshot.loadingFileName}
      errorMessage={snapshot.errorMessage}
      onFileSelected={(file) => {
        void session.selectAudioFile(file)
      }}
    />
  )
}
