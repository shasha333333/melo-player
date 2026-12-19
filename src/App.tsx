import { useCallback, useEffect, useSyncExternalStore } from 'react'

import './App.css'
import { ReducedMotionMediaQuery } from './environment/ReducedMotionMediaQuery'
import { CanvasCoverAnalyzer } from './media/CanvasCoverAnalyzer'
import { ImageCoverFileReader } from './media/ImageCoverFileReader'
import { HtmlAudioEngine } from './media/HtmlAudioEngine'
import { MusicMetadataInspector } from './media/MusicMetadataInspector'
import { TextLyricsFileReader } from './media/TextLyricsFileReader'
import { BrowserAppearanceStorage } from './storage/BrowserAppearanceStorage'
import { MeloPlayerSession } from './session/MeloPlayerSession'
import { PosterStageView } from './views/PosterStageView'
import { StartView } from './views/StartView'

const session = new MeloPlayerSession({
  mediaInspector: new MusicMetadataInspector(),
  audioEngine: new HtmlAudioEngine(),
  coverAnalyzer: new CanvasCoverAnalyzer(),
  coverFileReader: new ImageCoverFileReader(),
  reducedMotion: new ReducedMotionMediaQuery(),
  lyricsFileReader: new TextLyricsFileReader(),
  appearanceStorage: new BrowserAppearanceStorage(),
})

export function App() {
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const playbackStatus =
    snapshot.screen === 'poster' && snapshot.song !== null ? snapshot.song.playback.status : null
  const handlePlay = useCallback(() => {
    void session.play()
  }, [])
  const handlePause = useCallback(() => {
    session.pause()
  }, [])
  const handleReplay = useCallback(() => {
    void session.replay()
  }, [])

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
        theme={snapshot.theme}
        motion={snapshot.motion}
        motionFrame={snapshot.motionFrame}
        layout={snapshot.layout}
        ghostLineFrame={snapshot.ghostLineFrame}
        reducedMotion={snapshot.reducedMotion}
        lyricDisplay={snapshot.lyricDisplay}
        lyrics={snapshot.lyrics}
        lyricsError={snapshot.lyricsError}
        coverError={snapshot.coverError}
        errorMessage={snapshot.errorMessage}
        presets={snapshot.presets}
        associatedPresetId={snapshot.associatedPresetId}
        presetNotice={snapshot.presetNotice}
        presetError={snapshot.presetError}
        onPlay={handlePlay}
        onPause={handlePause}
        onReplay={handleReplay}
        onSelectTheme={(strategy) => {
          session.setThemeStrategy(strategy)
        }}
        onSetTrackInfoField={(field, value) => {
          session.setTrackInfoField(field, value)
        }}
        onSetMotionEnabled={(layer, enabled) => {
          session.setMotionLayerEnabled(layer, enabled)
        }}
        onSetWindowShadowOpacity={(opacity) => {
          session.setWindowShadowOpacity(opacity)
        }}
        onSetCoverShadowBreathAmplitude={(amplitude) => {
          session.setCoverShadowBreathAmplitude(amplitude)
        }}
        onSetPaperGrainOpacity={(opacity) => {
          session.setPaperGrainOpacity(opacity)
        }}
        onSetLayoutVisibility={(key, visible) => {
          session.setLayoutVisibility(key, visible)
        }}
        onApplyLyricsText={(rawText) => {
          session.applyLyricsText(rawText)
        }}
        onReplaceLyricsFile={(file) => {
          void session.replaceLyricsFile(file)
        }}
        onClearLyricsError={() => {
          session.clearLyricsError()
        }}
        onReplaceCover={(file) => {
          void session.replaceCover(file)
        }}
        onApplyPreset={(presetId) => {
          session.applyPreset(presetId)
        }}
        onSavePreset={() => {
          session.savePreset()
        }}
        onSavePresetAs={(name) => {
          session.savePresetAs(name)
        }}
        onRenamePreset={(presetId, name) => {
          session.renamePreset(presetId, name)
        }}
        onDeletePreset={(presetId) => {
          session.deletePreset(presetId)
        }}
        onRestoreDefaultAppearance={() => {
          session.restoreDefaultAppearance()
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
