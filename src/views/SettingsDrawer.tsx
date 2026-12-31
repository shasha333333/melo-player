import { SHORTCUTS, shortcutLabel } from '../config/shortcuts'
import { memo, useEffect, useId, useRef, type ReactNode } from 'react'
import type { AtmosphereControls } from '../atmosphere/useAtmosphere'
import type { LyricsState } from '../lyrics/lyrics'
import type { TrackInfo, TrackInfoField } from '../session/MeloPlayerSession'
import { AppearanceSettings, EffectsSettings, LyricSettings, type AppearanceSettingsProps } from './AppearanceSettings'
import { CoverEditor, type CoverEditorProps } from './CoverEditor'
import { LyricsEditor } from './LyricsEditor'
import type { PresetSettingsProps } from './PresetSettings'
import { SettingsIcon } from './SettingsIcon'
import { SettingsBody } from './SettingsBody'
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
  readonly atmosphere: AtmosphereControls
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
  readonly onResetExport: () => void
  readonly exportDefault: boolean
  readonly exportDesign: string
  readonly exportDisabled: boolean
  readonly coverExportMessage: string | null
  readonly onExportCover: () => void
  readonly onChooseCoverFolder: () => void
  readonly onToggleFullscreen: () => void
  readonly onHideUi: () => void
}

function useSelectWheel() {
  const panelRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    let previous: HTMLSelectElement | null = null
    let distance = 0
    let lastTime = 0

    function onWheel(event: WheelEvent) {
      if (event.defaultPrevented || !event.cancelable || event.ctrlKey || event.metaKey ||
          event.shiftKey || event.altKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return

      const target = event.target
      const select = target instanceof HTMLSelectElement ? target
        : target instanceof Element ? target.closest('.settings-selector')?.querySelector('select') : null
      if (!select || select.multiple || select.matches(':disabled') || select.closest('[inert]')
          || (CSS.supports('selector(select:open)') && select.matches(':open'))) return

      // Keep the pointer over the same field, including at the ends of its option list.
      event.preventDefault()
      const direction = Math.sign(event.deltaY)
      if (select !== previous || event.timeStamp - lastTime > 180 || distance * direction < 0) {
        distance = 0
      }
      previous = select
      lastTime = event.timeStamp
      // Accumulate small trackpad deltas, but move at most one option per wheel event.
      distance += event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : direction * 40
      if (Math.abs(distance) < 40) return
      distance = 0

      const options = select.options
      let index = select.selectedIndex + direction
      while (options[index]?.matches(':disabled')) index += direction
      if (!options[index]) return
      select.selectedIndex = index
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }

    // React's delegated wheel listener is passive, so cancel panel scrolling here.
    panel.addEventListener('wheel', onWheel, { passive: false })
    return () => panel.removeEventListener('wheel', onWheel)
  }, [])

  return panelRef
}

export function SettingsDrawer(props: SettingsDrawerProps) {
  const {
    isOpen, onToggleOpen, queueDrawer, playbackControl, recordingControl, progressControl,
    ...settings
  } = props
  const panelId = useId()
  const panelRef = useSelectWheel()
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
        ref={panelRef}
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
  const visual = {
    atmosphere: props.atmosphere,
    themeStrategy: props.themeStrategy,
    motion: props.motion,
    layout: props.layout,
    reducedMotion: props.reducedMotion,
    onSelectTheme: props.onSelectTheme,
    onSetMotionEnabled: props.onSetMotionEnabled,
    onSetWindowShadowOpacity: props.onSetWindowShadowOpacity,
    onSetCoverShadowBreathAmplitude: props.onSetCoverShadowBreathAmplitude,
    onSetPaperGrainOpacity: props.onSetPaperGrainOpacity,
    onSetLayoutVisibility: props.onSetLayoutVisibility,
  }
  return (
    <>
      <SettingsBody
        settings={props}
        song={
          <>
            <TrackInfoEditor
              key={`track-${props.coverTrack}`}
              trackInfo={trackInfo}
              onSetField={onSetTrackInfoField}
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

            <LyricsEditor
              key={`lyrics-${props.coverTrack}`}
              lyrics={lyrics}
              lyricsError={lyricsError}
              onApplyLyricsText={onApplyLyricsText}
              onReplaceLyricsFile={onReplaceLyricsFile}
              onClearLyricsError={onClearLyricsError}
            />
          </>
        }
        appearance={<AppearanceSettings {...visual} />}
        effects={<EffectsSettings {...visual} />}
        lyrics={<LyricSettings atmosphere={props.atmosphere} />}
        output={(active) => (
          <SettingsSection
            name="export"
            onReset={props.onResetExport}
            resetDisabled={props.exportDefault}
            title="封面导出（4:3）"
            summary={coverExportMessage ?? props.exportDesign}
          >
            {active && coverTuner}
            <div className="display-actions settings-export-actions">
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
        )}
      />

      <div className="settings-display" role="group" aria-label="展示控制">
        <div className="display-actions">
          <button className="panel-btn" type="button" onClick={onToggleFullscreen}
            aria-label={isFullscreen ? '退出全屏' : '进入全屏'}>
            <SettingsIcon name={isFullscreen ? 'exit' : 'fullscreen'} />
            {isFullscreen ? '退出全屏' : '全屏'}
          </button>
          <button className="panel-btn" type="button" onClick={onHideUi}
            title={`隐藏界面 (${shortcutLabel('pureMode')})`} aria-keyshortcuts={SHORTCUTS.pureMode.join(' ')}>
            <SettingsIcon name="hide" />
            隐藏界面
          </button>
        </div>
        {fullscreenError !== null && (
          <p className="panel-hint" role="alert">
            {fullscreenError}
          </p>
        )}
      </div>
    </>
  )
})
