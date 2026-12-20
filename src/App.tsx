import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

import './App.css'
import { ReducedMotionMediaQuery } from './environment/ReducedMotionMediaQuery'
import { CanvasCoverAnalyzer } from './media/CanvasCoverAnalyzer'
import { BrowserAudioDirectory, type AudioDirectoryState } from './media/BrowserAudioDirectory'
import { ImageCoverFileReader } from './media/ImageCoverFileReader'
import { HtmlAudioEngine } from './media/HtmlAudioEngine'
import { MusicMetadataInspector } from './media/MusicMetadataInspector'
import { TextLyricsFileReader } from './media/TextLyricsFileReader'
import type { RecordingPlayback } from './recording/recordingFlow'
import { BrowserAppearanceStorage } from './storage/BrowserAppearanceStorage'
import { MeloPlayerSession, type PlaybackStatus } from './session/MeloPlayerSession'
import type { AudioFileSource } from './session/ports'
import type { ObsRecordingMarkerTarget } from './recording/obsRecordingFlow'
import { PosterStageView } from './views/PosterStageView'
import { StartView } from './views/StartView'

const lyricsFileReader = new TextLyricsFileReader()
const audioDirectory = new BrowserAudioDirectory(lyricsFileReader)
const audioEngine = new HtmlAudioEngine()
let currentAudioFileSource: AudioFileSource = 'file-picker'
const session = new MeloPlayerSession({
  mediaInspector: new MusicMetadataInspector(),
  audioEngine,
  coverAnalyzer: new CanvasCoverAnalyzer(),
  coverFileReader: new ImageCoverFileReader(),
  reducedMotion: new ReducedMotionMediaQuery(),
  lyricsFileReader,
  lyricsSidecar: audioDirectory,
  appearanceStorage: new BrowserAppearanceStorage(),
})

const getCurrentPlaybackStatus = (): PlaybackStatus | null => {
  const snapshot = session.getSnapshot()
  return snapshot.screen === 'poster' && snapshot.song !== null
    ? snapshot.song.playback.status
    : null
}

const recordingPlayback: RecordingPlayback = {
  replay: async () => {
    await session.replay()
    return getCurrentPlaybackStatus()
  },
  getStatus: getCurrentPlaybackStatus,
  subscribe: (listener) => session.subscribe(listener),
}

const getObsRecordingMarkerTarget = (): ObsRecordingMarkerTarget | null => {
  const snapshot = session.getSnapshot()
  if (snapshot.screen !== 'poster' || snapshot.song === null) {
    return null
  }
  const fileName = snapshot.song.fileName
  if (currentAudioFileSource !== 'directory') {
    return { fileName, write: null }
  }
  return {
    fileName,
    write: (outputPath) => audioDirectory.writeRecordingMarker(fileName, outputPath),
  }
}

export function App() {
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const [directoryState, setDirectoryState] = useState<AudioDirectoryState>(() =>
    audioDirectory.isSupported() ? { kind: 'none' } : { kind: 'unsupported' },
  )
  const [directoryLoadingFileName, setDirectoryLoadingFileName] = useState<string | null>(null)
  const [directoryFileError, setDirectoryFileError] = useState<string | null>(null)
  const directoryOperation = useRef(0)
  const directoryFileSelection = useRef(0)
  const playbackStatus =
    snapshot.screen === 'poster' && snapshot.song !== null ? snapshot.song.playback.status : null
  const handlePlay = useCallback(() => {
    void session.play()
  }, [])
  const handlePause = useCallback(() => {
    session.pause()
  }, [])
  useEffect(() => {
    const operation = ++directoryOperation.current
    void audioDirectory.restore().then((restoredState) => {
      if (operation === directoryOperation.current) {
        setDirectoryState(restoredState)
      }
    })

    return () => {
      directoryOperation.current += 1
    }
  }, [])

  const handleChooseDirectory = useCallback(async () => {
    const operation = ++directoryOperation.current
    const result = await audioDirectory.chooseDirectory()
    if (operation !== directoryOperation.current || result.kind === 'cancelled') {
      return
    }
    setDirectoryState(result)
    setDirectoryFileError(null)
  }, [])

  const handleRequestDirectoryAccess = useCallback(async () => {
    const operation = ++directoryOperation.current
    const result = await audioDirectory.requestAccess()
    if (operation === directoryOperation.current) {
      setDirectoryState(result)
      setDirectoryFileError(null)
    }
  }, [])

  const handleDirectoryAudioPicker = useCallback(async (): Promise<boolean> => {
    const selection = ++directoryFileSelection.current
    setDirectoryFileError(null)
    let result: Awaited<ReturnType<BrowserAudioDirectory['pickAudioFile']>>
    try {
      result = await audioDirectory.pickAudioFile()
    } catch {
      setDirectoryFileError('无法打开歌曲选择器，请检查浏览器目录授权后重试。')
      return true
    }

    if (result.kind === 'unsupported') {
      return false
    }
    if (result.kind === 'cancelled') {
      return true
    }
    if (result.kind === 'permission-required') {
      setDirectoryState(result)
      return true
    }
    if (result.kind === 'error') {
      setDirectoryFileError(result.message)
      return true
    }

    if (selection !== directoryFileSelection.current) {
      return true
    }

    setDirectoryLoadingFileName(result.file.name)
    currentAudioFileSource = result.source
    try {
      await session.selectAudioFile(result.file, result.source)
    } finally {
      if (selection === directoryFileSelection.current) {
        setDirectoryLoadingFileName(null)
      }
    }
    return true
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
        recordingPlayback={recordingPlayback}
        getObsRecordingMarkerTarget={getObsRecordingMarkerTarget}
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
      directoryLoadingFileName={directoryLoadingFileName}
      errorMessage={snapshot.errorMessage}
      directoryFileError={directoryFileError}
      directoryState={directoryState}
      onFileSelected={(file) => {
        directoryFileSelection.current += 1
        setDirectoryLoadingFileName(null)
        currentAudioFileSource = 'file-picker'
        void session.selectAudioFile(file)
      }}
      onChooseDirectory={() => {
        void handleChooseDirectory()
      }}
      onRequestDirectoryAccess={() => {
        void handleRequestDirectoryAccess()
      }}
      onDirectoryAudioPicker={handleDirectoryAudioPicker}
    />
  )
}
