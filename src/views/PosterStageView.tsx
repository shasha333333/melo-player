import type { LyricControls } from './LyricsEditor'
import { useContext } from 'react'
import { EditorContext } from './config/route'
import { DESIGNS } from '../config/options'
import { SHORTCUTS, shortcutLabel } from '../config/shortcuts'
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'

import type { AtmosphereAudio } from '../atmosphere/AtmosphereAudio'
import type { VerseProps } from '../atmosphere/studio'
import { GrainLayer, SceneLayer } from '../atmosphere/SceneLayer'
import { useInlineTiming } from '../atmosphere/inlineTiming'
import { useAlignment } from './alignmentContext'
import '../atmosphere/arrangements.css'
import { useAtmosphere } from '../atmosphere/useAtmosphere'
import { useStageTypesetting } from './useStageTypesetting'
import { useCoverExport } from './useCoverExport'
import { VinylRecord } from './VinylRecord'
import { PosterArtwork } from './PosterArtwork'
import type { GhostLineFrame } from '../motion/ghostLine'
import type { LyricDisplay, LyricsState } from '../lyrics/lyrics'
import { PAPER_GRAIN_HEIGHT, PAPER_GRAIN_WIDTH } from '../motion/paperGrainCanvas'
import type { PosterMotionFrame } from '../motion/posterMotion'
import type { AppearanceSettingsProps } from './AppearanceSettings'
import type { CoverEditorProps } from './CoverEditor'
import type { PresetSettingsProps } from './PresetSettings'
import type { SongQueueState } from '../queue/songQueue'
import type {
  LoadedSong,
  PlaybackStatus,
  TrackInfoField,
} from '../session/MeloPlayerSession'
import type { RecordingPlayback } from '../recording/recordingFlow'
import type { ObsRecordingMarkerTarget } from '../recording/obsRecordingFlow'
import { buildObsFileName } from '../recording/recordingFile'
import type { ResolvedTheme, ThemeTokens } from '../theme/posterTheme'
import { TITLE_FONT } from '../theme/posterTheme'
import { COVER_LAYOUT_DEFAULTS, needsArtwork, usesScene } from '../export/coverLayout'
import { CoverTuner } from './CoverTuner'
import { formatTimecode } from './formatTimecode'
import { LyricLineTransition } from './LyricLineTransition'
import { QueueDrawer } from './QueueDrawer'
import { SettingsDrawer } from './SettingsDrawer'
import { useFullscreenToggle } from './useFullscreenToggle'
import { TYPING_SHORTCUT_IGNORE_SELECTOR, usePosterShortcuts } from './usePosterShortcuts'
import { usePosterMotionRenderer } from './usePosterMotionRenderer'
import { useObsRecordingFlow } from './useObsRecordingFlow'
import { VerticalProgressBar } from './VerticalProgressBar'

interface PosterStageViewProps extends
  Omit<LyricControls, 'songDuration'>,
  Omit<AppearanceSettingsProps, 'themeStrategy'>,
  PresetSettingsProps,
  Pick<CoverEditorProps, 'onBrowseCovers' | 'onReplaceCover' | 'onRestoreCover' | 'onClearCoverError' | 'onRetryCoverStorage' | 'coverError'> {
  readonly song: LoadedSong
  readonly energy: number
  readonly atmosphereAudio: AtmosphereAudio
  readonly queue: SongQueueState
  readonly theme: ResolvedTheme
  readonly motionFrame: PosterMotionFrame
  readonly ghostLineFrame: GhostLineFrame
  readonly lyricDisplay: LyricDisplay
  readonly lyrics: LyricsState
  readonly lyricsError: string | null
  readonly errorMessage: string | null
  readonly onPlay: () => void
  readonly onPause: () => void
  readonly onSeek: (seconds: number) => void
  readonly onSelectQueueEntry: (index: number) => void
  readonly onRecordingActiveChange: (active: boolean) => void
  readonly recordingPlayback: RecordingPlayback
  readonly getObsRecordingMarkerTarget: () => ObsRecordingMarkerTarget | null
  readonly onSetTrackInfoField: (field: TrackInfoField, value: string) => void
  readonly onSearchLyrics: (mode: 'refresh' | 'enhanced') => Promise<void>
  readonly onApplyLyricsText: (rawText: string) => void
  readonly onReplaceLyricsFile: (file: File) => void
  readonly onClearLyricsError: () => void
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
      <path className="play-tri" d="M8 5.5v13l11-6.5z" />
    </svg>
  )
}

export function PosterStageView({
  song,
  energy,
  atmosphereAudio,
  queue,
  theme,
  motion,
  motionFrame,
  layout,
  ghostLineFrame,
  reducedMotion,
  lyricDisplay,
  lyrics,
  errorMessage,
  onPlay,
  onPause,
  onSeek,
  onSelectQueueEntry,
  onRecordingActiveChange,
  recordingPlayback,
  getObsRecordingMarkerTarget,
  ...settings
}: PosterStageViewProps) {
  const { poster, playback, cover, coverColorUnavailable } = song
  const identity = [poster.artist, poster.year].filter((part) => part !== undefined).join(' // ')
  const timecode = `${formatTimecode(playback.positionSeconds)} / ${formatTimecode(playback.durationSeconds)}`
  const actionLabel = playbackActionLabel(playback.status)
  const themeStyle = theme.tokens as CSSProperties & ThemeTokens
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
  useLayoutEffect(() => {
    trackInfoRef.current = song.trackInfo
  }, [song.trackInfo])
  const getObsOutputName = useCallback(() => {
    const { title, artist, album } = trackInfoRef.current
    return buildObsFileName({ title, artist, album })
  }, [])
  const displayedLyrics = settings.lyricTools.preview?.lyrics ?? lyrics
  const { actions: alignment, state: aligned } = useAlignment()
  const lyricSeconds = playback.positionSeconds - settings.lyricTools.offsetMs / 1000
  const words = useInlineTiming(
    displayedLyrics, lyricDisplay, playback.durationSeconds, lyricSeconds,
    settings.lyricTools.preview ? undefined : aligned?.timeline,
  )
  const {
    stageRef, togglePin, pinnedAt,
    previewSource, coverLayout, coverExportMessage, handleCoverLayoutChange, readCard,
    captureCoverExport, handleExportCover, handleChooseCoverFolder,
  } = useCoverExport(song, theme, motion, motionFrame, getObsOutputName, words.display.activeText)
  const hideUi = useCallback(() => {
    setOpenDrawer(null)
    setIsPureMode(true)
    setPureModeMessage(`已进入纯净模式，按 ${shortcutLabel('pureMode')} 键恢复控制界面。`)
  }, [])
  const recording = useObsRecordingFlow({
    playback: recordingPlayback,
    setPureMode: setRecordingPureMode,
    captureRecordingMarker: getObsRecordingMarkerTarget,
    outputName: getObsOutputName,
    captureCoverExport,
  })
  const recordingLocked = recording.locked
  useLayoutEffect(() => {
    alignment?.lock(recordingLocked)
    return () => { if (recordingLocked) alignment?.lock(false) }
  }, [alignment, recordingLocked])
  const editor = useContext(EditorContext)
  const editing = !!editor && !recordingLocked
  const atmosphere = useAtmosphere(
    song, theme.polarity, atmosphereAudio, recordingLocked || editing, TYPING_SHORTCUT_IGNORE_SELECTOR, editing ? editor.preview : null,
  )
  const { effects, finish } = atmosphere
  const waveVisible = atmosphere.visualizer === 'wave'
  const sweep = reducedMotion || navigator.hardwareConcurrency <= 2 ? 0.5
    : 0.5 + 0.5 * Math.sin(playback.positionSeconds * 0.139 +
      playback.positionSeconds / Math.max(1, playback.durationSeconds) * Math.PI * 2)
  const { parts, HeroVerse, NeighbourVerse, Highlight, Entrance } = atmosphere
  const mix = atmosphere.controls.preferences
  const sceneExport = usesScene(coverLayout)
  const exportMissing = needsArtwork(coverLayout) && !cover
  const sceneMissing = sceneExport && pinnedAt === null && !atmosphere.active && !effects.visualizer
  const previewArt = needsArtwork(coverLayout) ? cover : null
  const sceneKey = sceneExport && pinnedAt === null ? atmosphere.controls : null
  const previewLyric = coverLayout.design === 'still' && pinnedAt === null ? words.display.activeText : null
  const resetExport = useCallback(() => handleCoverLayoutChange(COVER_LAYOUT_DEFAULTS), [handleCoverLayoutChange])
  const exportDefault = useMemo(() => (Object.keys(COVER_LAYOUT_DEFAULTS) as (keyof typeof coverLayout)[])
    .every((key) => coverLayout[key] === COVER_LAYOUT_DEFAULTS[key]), [coverLayout])
  const coverTuner = useMemo(() => openDrawer === 'settings' && (
    <CoverTuner
      layout={coverLayout}
      onChange={handleCoverLayoutChange}
      contentKey={previewSource}
      sceneKey={sceneKey}
      sceneMissing={sceneMissing}
      lyric={previewLyric}
      pinnedAt={pinnedAt}
      onTogglePin={togglePin}
      readCard={readCard}
      cover={previewArt}
    />
  ), [openDrawer, coverLayout, handleCoverLayoutChange, previewSource, sceneKey, sceneMissing,
    previewLyric, pinnedAt, togglePin, readCard, previewArt])
  const verse: VerseProps = {
    ...words,
    entranceAmount: atmosphere.entranceAmount,
    highlightTiming: parts,
    seconds: lyricSeconds,
    duration: playback.durationSeconds,
    reducedMotion,
  }
  const text = verse.display.activeText
  const arrangement = layout.showLyrics ? mix.arrangement : 'original'
  // Leave room for neighbours and the audio strip when a long verse wraps.
  const length = text?.length ?? 0
  const lineSize = arrangement === 'split'
    ? Math.min(2.45, Math.max(1.05, 21 / Math.sqrt(length + 1)))
    : Math.min(3.55, Math.max(1.05, 24 / Math.sqrt(length + 1)))
  useStageTypesetting(stageRef, arrangement, poster.title, text, verse.display.previousText, mix)
  const highlighted = Highlight ? <Highlight {...verse} /> : text
  const textured = parts.texture === 'original' ? highlighted
    : <span className="verse-texture" data-texture={parts.texture}>{highlighted}</span>
  const caption = parts.strip
    ? <span className="verse-caption" data-backdrop={parts.backdrop}>{textured}</span>
    : textured
  const styled = Entrance ? <Entrance {...verse}>{caption}</Entrance> : caption
  const startRecording = () => {
    setOpenDrawer(null)
    recording.start()
  }
  const handleRandomQueueEntry = usePosterShortcuts({
    editing, recordingLocked, isPureMode, status: playback.status, openDrawer, queue,
    setOpenDrawer, setSearchQuery, setIsPureMode, setPureModeMessage,
    onPlay, onPause, onStartRecording: startRecording, onSelectQueueEntry,
  })

  return (
    <div
      className={`poster-experience${recording.cursorHidden ? ' is-recording' : ''}`}
      style={themeStyle}
    >
      <main
        ref={stageRef}
        className={`poster-stage ${theme.polarity}`}
        data-screen="poster"
        data-atmosphere={atmosphere.active?.id}
        data-lyric-style={mix.detail ? 'custom' : mix.lyrics}
        data-arrangement={arrangement}
        data-lines={parts.lines}
        data-entrance={parts.entrance}
        data-glow={parts.glow || undefined}
        data-highlight={parts.glow && !reducedMotion ? parts.highlight : undefined}
        data-strip={parts.strip || undefined}
        style={atmosphere.style}
        data-polarity={theme.polarity}
        data-theme-strategy={theme.strategy}
        data-title-font={TITLE_FONT}
        data-pure-mode={isPureMode ? 'true' : 'false'}
        aria-label="歌词海报舞台"
      >
        {(atmosphere.active || effects.coating || effects.visualizer) && (
          <SceneLayer
            active={atmosphere.active}
            effects={effects}
            palette={atmosphere.palette}
            song={song}
            energy={energy}
            amount={atmosphere.amount}
            audio={atmosphereAudio}
            verse={verse}
          />
        )}
        {finish.leak > 0 && (
          <div className="atmo-leak" aria-hidden="true"
            style={{ '--sweep-x': (5 + 11 * sweep) + '%' } as CSSProperties} />
        )}
        {finish.grain > 0 && <GrainLayer seed={atmosphere.palette.seed} />}
        {finish.matte > 0 && <div className="atmo-matte" aria-hidden="true" />}
        {atmosphere.cue && !isPureMode && !recordingLocked && !openDrawer && (
          <span key={atmosphere.cue} className="atmo-cue" role="status">{atmosphere.cue}</span>
        )}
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
            {arrangement === 'reverse' && (
              <VinylRecord status={playback.status} reducedMotion={reducedMotion} />
            )}
            {HeroVerse && layout.showLyrics && <HeroVerse {...verse} />}
            <div
              ref={coverFrameRef}
              className="cover-frame"
              data-cover={cover === null ? 'placeholder' : 'embedded'}
            >
              <PosterArtwork cover={cover} title={poster.title} />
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

          <footer className="bottom-area" style={arrangement !== 'split' && arrangement !== 'immersive' ? undefined :
            { '--line-size': 'calc(' + lineSize.toFixed(2) + ' * var(--u))' } as CSSProperties}>
            <div
              className={`lyric-slot${layout.showLyrics ? '' : ' hidden-el'}`}
              aria-hidden={layout.showLyrics ? undefined : true}
            >
              {NeighbourVerse && layout.showLyrics && <NeighbourVerse {...verse} />}
              <LyricLineTransition
                key={words.lyrics === lyrics ? 'previous' : 'previous-timed'}
                index={words.display.activeIndex - 1}
                kind="previous"
                reducedMotion={reducedMotion || parts.entrance === 'still'}
                text={verse.display.previousText}
              />
              <LyricLineTransition
                key={words.lyrics === lyrics ? 'active' : 'active-timed'}
                index={words.display.activeIndex}
                kind="active"
                reducedMotion={reducedMotion || parts.entrance === 'still'}
                text={text}
              >
                {layout.showLyrics && (Entrance || Highlight || parts.strip || parts.texture !== 'original') ? styled : null}
              </LyricLineTransition>
            </div>
            <div
              className={`ghost-line-wrap${waveVisible || layout.showGhostLine ? '' : ' hidden-el'}`}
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
          <button data-action="notice"
            className="recording-notice__dismiss"
            type="button"
            aria-label="关闭录制提示"
            onClick={recording.dismissNotice}
          >
            ×
          </button>
        </div>
      )}

      {editing && (
        <button data-action="playback" className="config-play" type="button" onClick={playback.status === 'playing' ? onPause : onPlay}
          aria-label={actionLabel}><PlaybackIcon status={playback.status} /> {actionLabel}</button>
      )}
      {!isPureMode && !editing && (
        <SettingsDrawer
          {...settings}
          atmosphere={atmosphere.controls}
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
              aria-keyshortcuts={SHORTCUTS.record.join(' ')}
              title={`使用 OBS 一键录制歌词海报视频（快捷键 ${shortcutLabel('record')}）`}
              aria-busy={
                recording.snapshot.phase === 'requesting-screen' ||
                recording.snapshot.phase === 'preparing'
              }
              disabled={recordingLocked}
              onClick={startRecording}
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
          trackSaveFailed={song.trackSaveFailed}
          trackInfo={song.trackInfo}
          themeStrategy={theme.strategy}
          motion={motion}
          layout={layout}
          coverMissing={cover === null}
          coverTrack={song.fileName}
          coverLink={song.coverLink ?? null}
          coverStorage={song.coverStorage ?? null}
          changingTrack={queue.loadingIndex !== null}
          coverColorUnavailable={coverColorUnavailable}
          reducedMotion={reducedMotion}
          songDuration={playback.durationSeconds}
          lyrics={lyrics}
          isFullscreen={isFullscreen}
          fullscreenError={fullscreenError}
          coverTuner={coverTuner}
          onResetExport={resetExport}
          exportDefault={exportDefault}
          exportDesign={DESIGNS[coverLayout.design]}
          exportDisabled={exportMissing || sceneMissing}
          coverExportMessage={coverExportMessage}
          onExportCover={handleExportCover}
          onChooseCoverFolder={handleChooseCoverFolder}
          onToggleFullscreen={toggleFullscreen}
          onHideUi={hideUi}
        />
      )}
      <p className="visually-hidden" role="status">
        {pureModeMessage}
      </p>
    </div>
  )
}
