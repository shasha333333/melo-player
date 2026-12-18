import { useSyncExternalStore } from 'react'

import './App.css'
import { MusicMetadataInspector } from './media/MusicMetadataInspector'
import { MeloPlayerSession } from './session/MeloPlayerSession'
import { PosterStageView } from './views/PosterStageView'
import { StartView } from './views/StartView'

const session = new MeloPlayerSession({
  mediaInspector: new MusicMetadataInspector(),
})

export function App() {
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot)

  if (snapshot.screen === 'poster' && snapshot.song !== null) {
    return <PosterStageView song={snapshot.song} />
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
