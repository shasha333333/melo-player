import { memo, useId, type ReactNode } from 'react'
import type { LyricsState } from '../lyrics/lyrics'
import type { TrackInfo, TrackInfoField } from '../session/MeloPlayerSession'
import { AppearanceSettings, type AppearanceSettingsProps } from './AppearanceSettings'
import { CoverEditor, type CoverEditorProps } from './CoverEditor'
import { LyricsEditor } from './LyricsEditor'
import { PresetSettings, type PresetSettingsProps } from './PresetSettings'
import { SettingsSection } from './SettingsSection'
import { TrackInfoEditor } from './TrackInfoEditor'
import './settings.css'

interface SettingsDrawerProps extends SettingsFormProps {
  readonly isOpen: boolean
  readonly onToggleOpen: () => void
  readonly queueDrawer: ReactNode
  readonly playbackControl: ReactNode
  readonly recordingControl: ReactNode
  readonly progressControl: ReactNode
}

interface SettingsFormProps extends AppearanceSettingsProps, PresetSettingsProps, Omit<CoverEditorProps, 'locked'> {
  readonly coverTrack: string
  readonly changingTrack: boolean
  readonly controlsLocked: boolean
  readonly trackInfo: TrackInfo
  readonly lyrics: LyricsState
  readonly lyricsError: string | null
  readonly isFullscreen: boolean
  readonly fullscreenError: string | null
  readonly onSetTrackInfoField: (field: TrackInfoField, value: string) => void
  readonly onApplyLyricsText: (rawText: string) => void
  readonly onReplaceLyricsFile: (file: File) => void
  readonly onClearLyricsError: () => void
  readonly coverTuner: ReactNode
  readonly exportDesign: string
  readonly exportDisabled: boolean
  readonly coverExportMessage: string | null
  readonly onExportCover: () => void
  readonly onChooseCoverFolder: () => void
  readonly onToggleFullscreen: () => void
  readonly onHideUi: () => void
}

export function SettingsDrawer(props: SettingsDrawerProps) {
  const {
    isOpen, onToggleOpen, queueDrawer, playbackControl, recordingControl, progressControl,
    ...settings
  } = props
  const panelId = useId()
  return (
    <div className="ui-control-anchor">
      <button
        className="floating-toggle-btn"
        type="button"
        aria-label="设置"
        aria-expanded={isOpen}
        aria-controls={panelId}
        disabled={settings.controlsLocked}
        title="展开/收起设置"
        onClick={onToggleOpen}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>
      {playbackControl}
      {recordingControl}
      {progressControl}
      {queueDrawer}

      <aside
        id={panelId}
        className="control-panel settings-panel"
        aria-label="设置面板"
        hidden={!isOpen}
        inert={settings.controlsLocked}
      >
        <SettingsForm {...settings} />
      </aside>
    </div>
  )
}

// The progress bar advances every frame. The editing subtree only needs its own data.
const SettingsForm = memo(function SettingsForm(props: SettingsFormProps) {
  const {
    controlsLocked, trackInfo, onSetTrackInfoField, coverMissing, coverTuner, coverExportMessage,
    onExportCover, onChooseCoverFolder, lyrics, lyricsError, onApplyLyricsText, onReplaceLyricsFile,
    onClearLyricsError, isFullscreen, fullscreenError, onToggleFullscreen, onHideUi,
  } = props
  return (
    <>
      <TrackInfoEditor
        key={`track-${props.coverTrack}`}
        trackInfo={trackInfo}
        onSetField={onSetTrackInfoField}
      />

      <AppearanceSettings
        atmosphere={props.atmosphere}
        themeStrategy={props.themeStrategy}
        motion={props.motion}
        layout={props.layout}
        reducedMotion={props.reducedMotion}
        onSelectTheme={props.onSelectTheme}
        onSetMotionEnabled={props.onSetMotionEnabled}
        onSetWindowShadowOpacity={props.onSetWindowShadowOpacity}
        onSetCoverShadowBreathAmplitude={props.onSetCoverShadowBreathAmplitude}
        onSetPaperGrainOpacity={props.onSetPaperGrainOpacity}
        onSetLayoutVisibility={props.onSetLayoutVisibility}
      />
      <PresetSettings
        presets={props.presets}
        associatedPresetId={props.associatedPresetId}
        presetNotice={props.presetNotice}
        presetError={props.presetError}
        onApplyPreset={props.onApplyPreset}
        onSavePreset={props.onSavePreset}
        onSavePresetAs={props.onSavePresetAs}
        onRenamePreset={props.onRenamePreset}
        onDeletePreset={props.onDeletePreset}
        onRestoreDefaultAppearance={props.onRestoreDefaultAppearance}
      />
      <CoverEditor
        key={props.coverTrack}
        coverMissing={coverMissing}
        coverColorUnavailable={props.coverColorUnavailable}
        coverError={props.coverError}
        coverLink={props.coverLink}
        coverStorage={props.coverStorage}
        onClearCoverError={props.onClearCoverError}
        onRetryCoverStorage={props.onRetryCoverStorage}
        locked={controlsLocked || props.changingTrack}
        onReplaceCover={props.onReplaceCover}
        onRestoreCover={props.onRestoreCover}
      />

      <SettingsSection name="export" title="封面导出（4:3）" summary={coverExportMessage ?? props.exportDesign}>
        {coverTuner}
        <div className="display-actions">
          <button
            className="panel-btn"
            type="button"
            disabled={props.exportDisabled}
            onClick={onExportCover}
          >
            导出封面
          </button>
          <button className="panel-btn" type="button" onClick={onChooseCoverFolder}>
            选择保存文件夹
          </button>
        </div>
        <p className="panel-hint panel-hint--muted">
          录制成功后自动导出同名封面，建议选 OBS 录制目录。
        </p>
        {coverExportMessage !== null && (
          <p className="panel-hint" role="status">
            {coverExportMessage}
          </p>
        )}
      </SettingsSection>

      <LyricsEditor
        key={`lyrics-${props.coverTrack}`}
        lyrics={lyrics}
        lyricsError={lyricsError}
        onApplyLyricsText={onApplyLyricsText}
        onReplaceLyricsFile={onReplaceLyricsFile}
        onClearLyricsError={onClearLyricsError}
      />

      <SettingsSection name="display" title="展示控制" error={fullscreenError}>
        <div className="display-actions">
          <button className="panel-btn" type="button" onClick={onToggleFullscreen}>
            {isFullscreen ? '退出全屏' : '进入全屏'}
          </button>
          <button className="panel-btn" type="button" onClick={onHideUi}>
            隐藏 UI (H)
          </button>
        </div>
        {fullscreenError !== null && (
          <p className="panel-hint" role="alert">
            {fullscreenError}
          </p>
        )}
      </SettingsSection>
    </>
  )
})
