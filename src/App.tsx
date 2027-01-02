import { EditorContext, useConfigRoute, type Preview } from './views/config/route'
import { ConfigPanel } from './views/config/ConfigPanel'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

import './App.css'
import { ReducedMotionMediaQuery } from './environment/ReducedMotionMediaQuery'
import { searchLyrics } from './media/searchLyrics'
import { searchCover } from './media/searchCover'
import { CanvasCoverAnalyzer } from './media/CanvasCoverAnalyzer'
import { BrowserAudioDirectory, type AudioDirectoryState } from './media/BrowserAudioDirectory'
import { ImageCoverFileReader } from './media/ImageCoverFileReader'
import { HtmlAudioEngine } from './media/HtmlAudioEngine'
import { MusicMetadataInspector } from './media/MusicMetadataInspector'
import { TextLyricsFileReader } from './media/TextLyricsFileReader'
import type { RecordingPlayback } from './recording/recordingFlow'
import { BrowserCoverMemory, trackMemory } from './storage/BrowserCoverMemory'
import { BrowserAppearanceStorage } from './storage/BrowserAppearanceStorage'
import { BrowserLastPlayedStorage } from './storage/BrowserLastPlayedStorage'
import { MeloPlayerSession, type PlaybackStatus } from './session/MeloPlayerSession'
import type { AudioFileSource } from './session/ports'
import type { ObsRecordingMarkerTarget } from './recording/obsRecordingFlow'
import { PosterStageView } from './views/PosterStageView'
import { StartView } from './views/StartView'
import { createBrowserAlignment } from './media/alignment/browser'
import { AlignmentContext } from './views/alignmentContext'

const lyricsFileReader = new TextLyricsFileReader()
const audioDirectory = new BrowserAudioDirectory(lyricsFileReader)
const lastPlayedStorage = new BrowserLastPlayedStorage()
const audioEngine = new HtmlAudioEngine()
let currentAudioFileSource: AudioFileSource = 'file-picker'
const alignment = createBrowserAlignment()
const session = new MeloPlayerSession({
  alignment,
  mediaInspector: new MusicMetadataInspector(),
  audioEngine,
  coverAnalyzer: new CanvasCoverAnalyzer(),
  coverFileReader: new ImageCoverFileReader(),
  trackMemory,
  coverMemory: new BrowserCoverMemory(),
  searchCover,
  searchLyrics,
  reducedMotion: new ReducedMotionMediaQuery(),
  lyricsFileReader,
  lyricsSidecar: audioDirectory,
  audioDirectory,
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

// Session callbacks live for the lifetime of the player. A clock tick only changes view data.
const posterActions = {
  onPlay: () => { void session.play() },
  onPause: session.pause.bind(session),
  onSeek: session.seekTo.bind(session),
  onSelectQueueEntry: (index: number) => { void session.selectQueueEntry(index) },
  onRecordingActiveChange: session.setRecordingActive.bind(session),
  recordingPlayback,
  getObsRecordingMarkerTarget,
  onSelectTheme: session.setThemeStrategy.bind(session),
  onSetTrackInfoField: session.setTrackInfoField.bind(session),
  onSetMotionEnabled: session.setMotionLayerEnabled.bind(session),
  onSetWindowShadowOpacity: session.setWindowShadowOpacity.bind(session),
  onSetCoverShadowBreathAmplitude: session.setCoverShadowBreathAmplitude.bind(session),
  onSetPaperGrainOpacity: session.setPaperGrainOpacity.bind(session),
  onSetLayoutVisibility: session.setLayoutVisibility.bind(session),
  onSetLyricOffset: session.setLyricOffset.bind(session),
  onChooseLyric: session.chooseLyric.bind(session),
  onSearchLyrics: session.searchOnlineLyrics.bind(session),
  onApplyLyricsText: session.applyLyricsText.bind(session),
  onReplaceLyricsFile: (file: File) => { void session.replaceLyricsFile(file) },
  onClearLyricsError: session.clearLyricsError.bind(session),
  onBrowseCovers: session.stopAutomaticCoverSearch.bind(session),
  onReplaceCover: session.replaceCover.bind(session),
  onRestoreCover: session.restoreEmbeddedCover.bind(session),
  onClearCoverError: session.clearCoverError.bind(session),
  onRetryCoverStorage: () => { void session.retryCoverStorage() },
  onApplyPreset: session.applyPreset.bind(session),
  onSavePreset: session.savePreset.bind(session),
  onSavePresetAs: session.savePresetAs.bind(session),
  onRenamePreset: session.renamePreset.bind(session),
  onDeletePreset: session.deletePreset.bind(session),
  onRestoreDefaultAppearance: session.restoreDefaultAppearance.bind(session),
}

// Keep directory restoration and selection outside the presentation clock.
function appScreen() {
  const snapshot = session.getSnapshot()
  if (snapshot.screen === 'poster' && snapshot.song !== null) return 'poster' as const
  return snapshot
}

function PlayingPoster() {
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const playbackStatus =
    snapshot.screen === 'poster' && snapshot.song !== null ? snapshot.song.playback.status : null
  const currentSongFileName = snapshot.song?.fileName ?? null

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

  useEffect(() => {
    if (snapshot.screen !== 'poster' || currentSongFileName === null) {
      return
    }
    if (currentAudioFileSource === 'directory') {
      lastPlayedStorage.save(currentSongFileName)
    } else {
      lastPlayedStorage.clear()
    }
  }, [currentSongFileName, snapshot.screen])

  if (snapshot.screen === 'poster' && snapshot.song !== null) {
    return (
      <PosterStageView
        song={snapshot.song}
        energy={snapshot.energy}
        atmosphereAudio={audioEngine.atmosphere}
        queue={snapshot.queue}
        theme={snapshot.theme}
        motion={snapshot.motion}
        motionFrame={snapshot.motionFrame}
        layout={snapshot.layout}
        ghostLineFrame={snapshot.ghostLineFrame}
        reducedMotion={snapshot.reducedMotion}
        lyricDisplay={snapshot.lyricDisplay}
        lyricTools={snapshot.lyricTools}
        lyrics={snapshot.lyrics}
        lyricsError={snapshot.lyricsError}
        coverError={snapshot.coverError}
        errorMessage={snapshot.errorMessage}
        presets={snapshot.presets}
        associatedPresetId={snapshot.associatedPresetId}
        presetNotice={snapshot.presetNotice}
        presetError={snapshot.presetError}
        {...posterActions}
      />
    )
  }

  return null
}

export function App() {
  const loaded = useSyncExternalStore(session.subscribe, () => session.getSnapshot().screen === 'poster')
  const editing = useConfigRoute(loaded)
  const [preview, setPreview] = useState<Preview | null>(null)
  const theme = useSyncExternalStore(session.subscribe, () => session.getSnapshot().theme)
  if (!editing && preview) setPreview(null)
  return (
    <EditorContext.Provider value={editing ? { preview } : null}>
      <AlignmentContext.Provider value={alignment}><Player /></AlignmentContext.Provider>
      {editing && <ConfigPanel theme={theme} loaded={loaded} onPreview={setPreview} />}
    </EditorContext.Provider>
  )
}

function Player() {
  const snapshot = useSyncExternalStore(session.subscribe, appScreen)
  const [directoryState, setDirectoryState] = useState<AudioDirectoryState>(() =>
    audioDirectory.isSupported() ? { kind: 'none' } : { kind: 'unsupported' },
  )
  const [directoryLoadingFileName, setDirectoryLoadingFileName] = useState<string | null>(null)
  const [directoryFileError, setDirectoryFileError] = useState<string | null>(null)
  const [isRestoringLastPlayed, setIsRestoringLastPlayed] = useState(
    () => lastPlayedStorage.load() !== null,
  )
  const directoryOperation = useRef(0)
  const directoryFileSelection = useRef(0)

  useEffect(() => {
    const operation = ++directoryOperation.current
    void (async () => {
      try {
        let restoredState: AudioDirectoryState
        try {
          restoredState = await audioDirectory.restore()
        } catch {
          restoredState = {
            kind: 'error',
            message: '无法恢复上次的音乐目录，请重新选择音乐文件夹。',
          }
        }
        if (operation !== directoryOperation.current) {
          return
        }
        setDirectoryState(restoredState)

        if (restoredState.kind !== 'ready') {
          return
        }
        const lastPlayed = lastPlayedStorage.load()
        if (lastPlayed === null) {
          return
        }

        let lookup: Awaited<ReturnType<BrowserAudioDirectory['getAudioFile']>>
        try {
          lookup = await audioDirectory.getAudioFile(lastPlayed.fileName)
        } catch {
          return
        }
        if (operation !== directoryOperation.current || lookup.kind !== 'found') {
          return
        }

        const selection = ++directoryFileSelection.current
        setDirectoryLoadingFileName(lastPlayed.fileName)
        currentAudioFileSource = 'directory'
        try {
          await session.selectAudioFile(lookup.file, 'directory')
        } catch {
          // The session reports selection errors on the normal start screen; keep startup usable.
        } finally {
          if (selection === directoryFileSelection.current) {
            setDirectoryLoadingFileName(null)
          }
        }
      } finally {
        if (operation === directoryOperation.current) {
          setIsRestoringLastPlayed(false)
        }
      }
    })()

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

  if (snapshot === 'poster') return <PlayingPoster />

  if (isRestoringLastPlayed) {
    return (
      <main className="app-shell" data-screen="restoring" aria-busy="true">
        <p className="visually-hidden" role="status">
          正在恢复上次播放…
        </p>
      </main>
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
