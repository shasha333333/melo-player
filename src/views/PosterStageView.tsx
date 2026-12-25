import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'

import { renderCoverCard } from '../export/coverCard'
import { coverFileNameFor } from '../export/coverFileName'
import { chooseCoverFolder, saveCoverFile } from '../export/coverFolder'
import { loadCoverLayout, saveCoverLayout, type CoverLayout } from '../export/coverLayout'
import { coverToBlob } from '../media/coverBlob'
import type { GhostLineFrame } from '../motion/ghostLine'
import type { LyricDisplay, LyricsState } from '../lyrics/lyrics'
import { PAPER_GRAIN_HEIGHT, PAPER_GRAIN_WIDTH } from '../motion/paperGrainCanvas'
import type { MotionLayerId, PosterMotionFrame, PosterMotionSettings } from '../motion/posterMotion'
import type { LayoutToggleKey, PosterLayoutSettings } from '../layout/posterLayout'
import type { SongQueueState } from '../queue/songQueue'
import type {
  LoadedSong,
  PlaybackStatus,
  Preset,
  TrackInfoField,
} from '../session/MeloPlayerSession'
import type { CoverArtwork } from '../session/ports'
import type { RecordingPlayback } from '../recording/recordingFlow'
import type { ObsRecordingMarkerTarget } from '../recording/obsRecordingFlow'
import { buildObsFileName } from '../recording/recordingFile'
import type { ResolvedTheme, ThemeTokens, ThemeStrategy } from '../theme/posterTheme'
import { TITLE_FONT } from '../theme/posterTheme'
import { CoverTuner } from './CoverTuner'
import { formatTimecode } from './formatTimecode'
import { LyricLineTransition } from './LyricLineTransition'
import { QueueDrawer } from './QueueDrawer'
import { SettingsDrawer } from './SettingsDrawer'
import { useFullscreenToggle } from './useFullscreenToggle'
import { usePosterMotionRenderer } from './usePosterMotionRenderer'
import { useObsRecordingFlow } from './useObsRecordingFlow'
import { VerticalProgressBar } from './VerticalProgressBar'

interface PosterStageViewProps {
  readonly song: LoadedSong
  readonly queue: SongQueueState
  readonly theme: ResolvedTheme
  readonly motion: PosterMotionSettings
  readonly motionFrame: PosterMotionFrame
  readonly layout: PosterLayoutSettings
  readonly ghostLineFrame: GhostLineFrame
  readonly reducedMotion: boolean
  readonly lyricDisplay: LyricDisplay
  readonly lyrics: LyricsState
  readonly lyricsError: string | null
  readonly coverError: string | null
  readonly errorMessage: string | null
  readonly presets: readonly Preset[]
  readonly associatedPresetId: string | null
  readonly presetNotice: string | null
  readonly presetError: string | null
  readonly onPlay: () => void
  readonly onPause: () => void
  readonly onSeek: (seconds: number) => void
  readonly onSelectQueueEntry: (index: number) => void
  readonly onRecordingActiveChange: (active: boolean) => void
  readonly recordingPlayback: RecordingPlayback
  readonly getObsRecordingMarkerTarget: () => ObsRecordingMarkerTarget | null
  readonly onSelectTheme: (strategy: ThemeStrategy) => void
  readonly onSetTrackInfoField: (field: TrackInfoField, value: string) => void
  readonly onSetMotionEnabled: (layer: MotionLayerId, enabled: boolean) => void
  readonly onSetWindowShadowOpacity: (opacity: number) => void
  readonly onSetCoverShadowBreathAmplitude: (amplitude: number) => void
  readonly onSetPaperGrainOpacity: (opacity: number) => void
  readonly onSetLayoutVisibility: (key: LayoutToggleKey, visible: boolean) => void
  readonly onApplyLyricsText: (rawText: string) => void
  readonly onReplaceLyricsFile: (file: File) => void
  readonly onClearLyricsError: () => void
  readonly onReplaceCover: (file: File) => void
  readonly onApplyPreset: (presetId: string) => void
  readonly onSavePreset: () => void
  readonly onSavePresetAs: (name: string) => void
  readonly onRenamePreset: (presetId: string, name: string) => void
  readonly onDeletePreset: (presetId: string) => void
  readonly onRestoreDefaultAppearance: () => void
}

const TYPING_SHORTCUT_IGNORE_SELECTOR =
  'input, select, textarea, [contenteditable], [role="textbox"], [role="combobox"], [role="searchbox"]'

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
      <path className="play-tri" d="M8 5.5v13l11-6.5z" />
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
  queue,
  theme,
  motion,
  motionFrame,
  layout,
  ghostLineFrame,
  reducedMotion,
  lyricDisplay,
  lyrics,
  lyricsError,
  coverError,
  errorMessage,
  presets,
  associatedPresetId,
  presetNotice,
  presetError,
  onPlay,
  onPause,
  onSeek,
  onSelectQueueEntry,
  onRecordingActiveChange,
  recordingPlayback,
  getObsRecordingMarkerTarget,
  onSelectTheme,
  onSetTrackInfoField,
  onSetMotionEnabled,
  onSetWindowShadowOpacity,
  onSetCoverShadowBreathAmplitude,
  onSetPaperGrainOpacity,
  onSetLayoutVisibility,
  onApplyLyricsText,
  onReplaceLyricsFile,
  onClearLyricsError,
  onReplaceCover,
  onApplyPreset,
  onSavePreset,
  onSavePresetAs,
  onRenamePreset,
  onDeletePreset,
  onRestoreDefaultAppearance,
}: PosterStageViewProps) {
  const { poster, playback, cover, coverColorUnavailable } = song
  const identity = [poster.artist, poster.year].filter((part) => part !== undefined).join(' // ')
  const timecode = `${formatTimecode(playback.positionSeconds)} / ${formatTimecode(playback.durationSeconds)}`
  const actionLabel = playbackActionLabel(playback.status)
  const themeStyle: CSSProperties & ThemeTokens = { ...theme.tokens }
  const [isPureMode, setIsPureMode] = useState(false)
  const [openDrawer, setOpenDrawer] = useState<'settings' | 'queue' | null>(null)
  const [searchQuery, setSearchQuery] = useState<string | null>(null)
  if (openDrawer !== 'queue' && searchQuery !== null) {
    setSearchQuery(null)
  }
  const [pureModeMessage, setPureModeMessage] = useState('')
  const { isFullscreen, fullscreenError, toggleFullscreen } = useFullscreenToggle()
  const { windowShadowRef, coverFrameRef, coverSheenRef, grainCanvasRef, ghostLineCanvasRef } =
    usePosterMotionRenderer(motionFrame, ghostLineFrame, theme.tokens['--spectrum-color'])
  const setRecordingPureMode = useCallback(
    (pure: boolean) => {
      if (pure) {
        setOpenDrawer(null)
      }
      setIsPureMode(pure)
      onRecordingActiveChange(pure)
      setPureModeMessage(pure ? '正在录制歌词海报。按 Esc 可取消录制。' : '已退出纯净模式。')
    },
    [onRecordingActiveChange],
  )
  // 用 ref 读取当前歌曲信息,保持回调稳定,避免录制流程被重建
  const trackInfoRef = useRef(song.trackInfo)
  useEffect(() => {
    trackInfoRef.current = song.trackInfo
  }, [song.trackInfo])
  const getObsOutputName = useCallback(() => {
    const { title, artist, album } = trackInfoRef.current
    return buildObsFileName({ title, artist, album })
  }, [])
  // 封面导出读取最新的歌名、封面、主题与颗粒设置
  const coverSourceRef = useRef({
      title: poster.title,
      subtitle: poster.artist ?? song.trackInfo.album,
      cover,
      theme,
      motion,
      motionFrame,
    })
  useEffect(() => {
    coverSourceRef.current = {
      title: poster.title,
      subtitle: poster.artist ?? song.trackInfo.album,
      cover,
      theme,
      motion,
      motionFrame,
    }
  }, [poster.title, poster.artist, song.trackInfo.album, cover, theme, motion, motionFrame])
  const [coverExportMessage, setCoverExportMessage] = useState<string | null>(null)
  const [coverLayout, setCoverLayout] = useState(loadCoverLayout)
  const coverLayoutRef = useRef(coverLayout)
  const handleCoverLayoutChange = (next: CoverLayout) => {
    coverLayoutRef.current = next
    setCoverLayout(next)
    saveCoverLayout(next)
  }
  const renderCover = useCallback(async (options: CoverLayout) => {
    const source = coverSourceRef.current
    if (source.cover === null) {
      return null
    }
    return renderCoverCard({
      title: source.title,
      subtitle: source.subtitle,
      cover: source.cover,
      theme: source.theme,
      grainOpacity: source.motion.paperGrain.enabled ? source.motion.paperGrain.opacity : 0,
      layout: { ...options, mode: 'mobile' },
      motionFrame: source.motionFrame,
    })
  }, [])
  const snapshotCoverExport = useCallback(() => {
    // 开录时固定内容与版式，录制中途的改动不影响这次导出
    const rendered = renderCover(coverLayoutRef.current)
    rendered.catch(() => {})
    return async (fileName: string) => {
      const blob = await rendered
      return blob === null ? null : saveCoverFile(fileName, blob)
    }
  }, [renderCover])
  const captureCoverExport = useCallback(() => {
    const exportCover = snapshotCoverExport()
    return async (outputPath: string) => {
      const result = await exportCover(coverFileNameFor(outputPath))
      if (result === null) {
        return '当前歌曲没有封面，未导出封面图。'
      }
      return result.kind === 'download'
        ? '封面已走浏览器下载（封面文件夹未选择或未授权）。'
        : null
    }
  }, [snapshotCoverExport])
  const handleExportCover = () => {
    setCoverExportMessage('正在导出…')
    void snapshotCoverExport()(`${getObsOutputName()}.png`).then(
      (result) => {
        setCoverExportMessage(
          result === null
            ? '当前歌曲没有封面。'
            : result.kind === 'folder'
              ? `已保存到「${result.directoryName}」。`
              : '已通过浏览器下载。',
        )
      },
      () => {
        setCoverExportMessage('封面导出失败。')
      },
    )
  }
  const handleChooseCoverFolder = () => {
    void chooseCoverFolder().then(
      (name) => {
        if (name !== null) {
          setCoverExportMessage(`封面将保存到「${name}」。`)
        }
      },
      () => {
        setCoverExportMessage('无法选择封面文件夹。')
      },
    )
  }
  const recording = useObsRecordingFlow({
    playback: recordingPlayback,
    setPureMode: setRecordingPureMode,
    captureRecordingMarker: getObsRecordingMarkerTarget,
    outputName: getObsOutputName,
    captureCoverExport,
  })
  const recordingLocked = recording.locked
  const handleRandomQueueEntry = useCallback(() => {
    const currentIndex = queue.loadingIndex ?? queue.currentIndex
    const candidates = queue.entries
      .map((_, index) => index)
      .filter((index) => index !== currentIndex)

    if (candidates.length === 0) {
      return
    }

    const randomIndex = candidates[Math.floor(Math.random() * candidates.length)]
    onSelectQueueEntry(randomIndex)
  }, [onSelectQueueEntry, queue.currentIndex, queue.entries, queue.loadingIndex])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (recordingLocked) {
        if (event.key.toLowerCase() === 'h') {
          event.preventDefault()
        }
        return
      }
      if (
        event.repeat ||
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.key.toLowerCase() !== 'h'
      ) {
        return
      }

      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }

      const nextPure = !isPureMode
      if (nextPure) {
        setOpenDrawer(null)
      }
      setIsPureMode(nextPure)
      setPureModeMessage(nextPure ? '已进入纯净模式，按 H 键恢复控制界面。' : '已退出纯净模式。')
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isPureMode, recordingLocked])

  useEffect(() => {
    const handlePlaybackKeyDown = (event: KeyboardEvent) => {
      const isSpace = event.code === 'Space'
      const isRecord = event.key.toLowerCase() === 'v'
      if (recordingLocked) {
        if (isSpace || isRecord) {
          event.preventDefault()
        }
        return
      }
      if (
        (!isSpace && !isRecord) ||
        event.repeat ||
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (isSpace && event.shiftKey)
      ) {
        return
      }

      const target = event.target
      if (target instanceof Element && target.closest(TYPING_SHORTCUT_IGNORE_SELECTOR) !== null) {
        return
      }

      event.preventDefault()
      if (isRecord) {
        setOpenDrawer(null)
        recording.start()
      } else if (playback.status === 'playing') {
        onPause()
      } else {
        onPlay()
      }
    }

    window.addEventListener('keydown', handlePlaybackKeyDown)
    return () => {
      window.removeEventListener('keydown', handlePlaybackKeyDown)
    }
  }, [onPause, onPlay, playback.status, recording, recordingLocked])

  useEffect(() => {
    const handleQueueKeyDown = (event: KeyboardEvent) => {
      if (recordingLocked || isPureMode) {
        return
      }
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        return
      }
      const isSearch = event.key === '/'
      const isRandom = event.key.toLowerCase() === 'r'
      const isQueueToggle = event.key.toLowerCase() === 'l' || event.key.toLowerCase() === 'q'
      const isQueueNavigation =
        openDrawer === 'queue' && (event.key === 'ArrowUp' || event.key === 'ArrowDown')
      const isQueueClose = openDrawer === 'queue' && event.key === 'Escape'
      if (!isSearch && !isRandom && !isQueueToggle && !isQueueNavigation && !isQueueClose) {
        return
      }
      if (event.repeat) {
        return
      }
      if (isSearch || isRandom || isQueueToggle || isQueueNavigation) {
        const target = event.target
        if (target instanceof Element && target.closest(TYPING_SHORTCUT_IGNORE_SELECTOR) !== null) {
          return
        }
      }
      event.preventDefault()
      if (isRandom) {
        handleRandomQueueEntry()
      } else if (isSearch) {
        setOpenDrawer('queue')
        setSearchQuery((current) => current ?? '')
        document.querySelector<HTMLInputElement>('.queue-search')?.focus()
      } else if (isQueueToggle) {
        setOpenDrawer((current) => (current === 'queue' ? null : 'queue'))
      } else if (isQueueClose) {
        setOpenDrawer(null)
      } else if (isQueueNavigation) {
        const anchorIndex = queue.loadingIndex ?? queue.currentIndex
        const nextIndex = event.key === 'ArrowUp' ? anchorIndex - 1 : anchorIndex + 1
        if (nextIndex >= 0 && nextIndex < queue.entries.length) {
          onSelectQueueEntry(nextIndex)
        }
      }
    }

    window.addEventListener('keydown', handleQueueKeyDown)
    return () => {
      window.removeEventListener('keydown', handleQueueKeyDown)
    }
  }, [handleRandomQueueEntry, isPureMode, onSelectQueueEntry, openDrawer, queue, recordingLocked])

  return (
    <div
      className={`poster-experience${recording.cursorHidden ? ' is-recording' : ''}`}
      style={themeStyle}
    >
      <main
        className={`poster-stage ${theme.polarity}`}
        data-screen="poster"
        data-polarity={theme.polarity}
        data-theme-strategy={theme.strategy}
        data-title-font={TITLE_FONT}
        data-pure-mode={isPureMode ? 'true' : 'false'}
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
          <header
            className={`top-meta${layout.showTopMeta ? '' : ' hidden-el'}`}
            aria-hidden={layout.showTopMeta ? undefined : true}
          >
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
              {poster.subtitle !== undefined && (
                <p
                  className={`track-subtitle${layout.showSubtitle ? '' : ' hidden-el'}`}
                  aria-hidden={layout.showSubtitle ? undefined : true}
                >
                  {poster.subtitle}
                </p>
              )}
            </div>
          </section>

          <footer className="bottom-area">
            <div
              className={`lyric-slot${layout.showLyrics ? '' : ' hidden-el'}`}
              aria-hidden={layout.showLyrics ? undefined : true}
            >
              <LyricLineTransition
                index={lyricDisplay.activeIndex - 1}
                kind="previous"
                reducedMotion={reducedMotion}
                text={lyricDisplay.previousText}
              />
              <LyricLineTransition
                index={lyricDisplay.activeIndex}
                kind="active"
                reducedMotion={reducedMotion}
                text={lyricDisplay.activeText}
              />
            </div>
            <div
              className={`ghost-line-wrap${layout.showGhostLine ? '' : ' hidden-el'}`}
              aria-hidden="true"
            >
              <canvas ref={ghostLineCanvasRef} className="ghost-line-canvas" aria-hidden="true" />
            </div>
            {errorMessage !== null && !isPureMode && (
              <p className="poster-error" role="alert">
                {errorMessage}
              </p>
            )}
          </footer>
        </div>
      </main>

      {!isPureMode && recording.snapshot.notice !== null && (
        <div
          className={`recording-notice recording-notice--${recording.snapshot.notice.kind}`}
          role={recording.snapshot.notice.kind === 'error' ? 'alert' : 'status'}
        >
          <span>
            {recording.snapshot.notice.message}
            {recording.snapshot.notice.warning !== undefined && (
              <span className="recording-notice__warning">
                警告：{recording.snapshot.notice.warning}
              </span>
            )}
          </span>
          <button
            className="recording-notice__dismiss"
            type="button"
            aria-label="关闭录制提示"
            onClick={recording.dismissNotice}
          >
            ×
          </button>
        </div>
      )}

      {!isPureMode && (
        <SettingsDrawer
          isOpen={openDrawer === 'settings'}
          onToggleOpen={() => {
            setOpenDrawer((current) => (current === 'settings' ? null : 'settings'))
          }}
          queueDrawer={
            <QueueDrawer
              queue={queue}
              isOpen={openDrawer === 'queue' && !recordingLocked}
              controlsLocked={recordingLocked}
              onSelectEntry={onSelectQueueEntry}
              onRandomSelect={handleRandomQueueEntry}
              query={searchQuery}
              onQueryChange={setSearchQuery}
            />
          }
          playbackControl={
            <button
              className="poster-play"
              type="button"
              aria-label={actionLabel}
              title={actionLabel}
              disabled={recordingLocked}
              onClick={playback.status === 'playing' ? onPause : onPlay}
            >
              <PlaybackIcon status={playback.status} />
            </button>
          }
          recordingControl={
            <button
              className="poster-record"
              type="button"
              aria-label="录制视频"
              aria-keyshortcuts="V"
              title="使用 OBS 一键录制歌词海报视频（快捷键 V）"
              aria-busy={
                recording.snapshot.phase === 'requesting-screen' ||
                recording.snapshot.phase === 'preparing'
              }
              disabled={recordingLocked}
              onClick={() => {
                setOpenDrawer(null)
                recording.start()
              }}
            >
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
                <rect x="3" y="6.5" width="12" height="11" rx="2.5" />
                <path d="m15 10.5 6-3.5v10l-6-3.5" />
                <circle cx="9" cy="12" r="2.2" fill="currentColor" stroke="none" />
              </svg>
            </button>
          }
          progressControl={
            <VerticalProgressBar
              positionSeconds={playback.positionSeconds}
              durationSeconds={playback.durationSeconds}
              onSeek={onSeek}
            />
          }
          controlsLocked={recordingLocked}
          trackInfo={song.trackInfo}
          themeStrategy={theme.strategy}
          motion={motion}
          layout={layout}
          coverMissing={cover === null}
          coverColorUnavailable={coverColorUnavailable}
          coverError={coverError}
          reducedMotion={reducedMotion}
          lyrics={lyrics}
          lyricsError={lyricsError}
          isFullscreen={isFullscreen}
          fullscreenError={fullscreenError}
          presets={presets}
          associatedPresetId={associatedPresetId}
          presetNotice={presetNotice}
          presetError={presetError}
          onSelectTheme={onSelectTheme}
          onSetTrackInfoField={onSetTrackInfoField}
          onSetMotionEnabled={onSetMotionEnabled}
          onSetWindowShadowOpacity={onSetWindowShadowOpacity}
          onSetCoverShadowBreathAmplitude={onSetCoverShadowBreathAmplitude}
          onSetPaperGrainOpacity={onSetPaperGrainOpacity}
          onSetLayoutVisibility={onSetLayoutVisibility}
          onApplyLyricsText={onApplyLyricsText}
          onReplaceLyricsFile={onReplaceLyricsFile}
          onClearLyricsError={onClearLyricsError}
          onReplaceCover={onReplaceCover}
          coverTuner={
            openDrawer === 'settings' && cover !== null ? (
              <CoverTuner
                layout={coverLayout}
                onChange={handleCoverLayoutChange}
                contentKey={JSON.stringify([
                  song.fileName,
                  poster.title,
                  poster.artist,
                  song.trackInfo.album,
                  cover.data.length,
                  theme.polarity,
                  theme.tokens['--bg-center'],
                  motion.paperGrain,
                  motionFrame.paperGrain?.tick ?? 0,
                  Math.round(motionFrame.coverShadowBreath?.lift * 100) / 100,
                  Math.round((motionFrame.embossedSheen?.opacity ?? 0) * 100) / 100,
                ])}
                render={renderCover}
              />
            ) : null
          }
          coverExportMessage={coverExportMessage}
          onExportCover={handleExportCover}
          onChooseCoverFolder={handleChooseCoverFolder}
          onToggleFullscreen={() => {
            void toggleFullscreen()
          }}
          onHideUi={() => {
            setOpenDrawer(null)
            setIsPureMode(true)
            setPureModeMessage('已进入纯净模式，按 H 键恢复控制界面。')
          }}
          onApplyPreset={onApplyPreset}
          onSavePreset={onSavePreset}
          onSavePresetAs={onSavePresetAs}
          onRenamePreset={onRenamePreset}
          onDeletePreset={onDeletePreset}
          onRestoreDefaultAppearance={onRestoreDefaultAppearance}
        />
      )}
      <p className="visually-hidden" role="status">
        {pureModeMessage}
      </p>
    </div>
  )
}