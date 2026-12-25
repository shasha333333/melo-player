import { useId, useRef, useState, type ChangeEvent, type ReactNode } from 'react'

import type { LayoutToggleKey, PosterLayoutSettings } from '../layout/posterLayout'
import type { LyricsState } from '../lyrics/lyrics'
import {
  MOTION_SLIDER_RANGES,
  motionPercent,
  type MotionLayerId,
  type PosterMotionSettings,
} from '../motion/posterMotion'
import type { Preset, TrackInfo, TrackInfoField } from '../session/MeloPlayerSession'
import type { ThemeStrategy } from '../theme/posterTheme'
import { LyricsEditor } from './LyricsEditor'
import { TrackInfoEditor } from './TrackInfoEditor'

interface SettingsDrawerProps {
  readonly isOpen: boolean
  readonly onToggleOpen: () => void
  readonly queueDrawer: ReactNode
  readonly playbackControl: ReactNode
  readonly recordingControl: ReactNode
  readonly progressControl: ReactNode
  readonly controlsLocked: boolean
  readonly trackInfo: TrackInfo
  readonly themeStrategy: ThemeStrategy
  readonly motion: PosterMotionSettings
  readonly layout: PosterLayoutSettings
  readonly coverMissing: boolean
  readonly coverColorUnavailable: boolean
  readonly coverError: string | null
  readonly reducedMotion: boolean
  readonly lyrics: LyricsState
  readonly lyricsError: string | null
  readonly isFullscreen: boolean
  readonly fullscreenError: string | null
  readonly presets: readonly Preset[]
  readonly associatedPresetId: string | null
  readonly presetNotice: string | null
  readonly presetError: string | null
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
  readonly coverTuner: ReactNode
  readonly coverExportMessage: string | null
  readonly onExportCover: () => void
  readonly onChooseCoverFolder: () => void
  readonly onToggleFullscreen: () => void
  readonly onHideUi: () => void
  readonly onApplyPreset: (presetId: string) => void
  readonly onSavePreset: () => void
  readonly onSavePresetAs: (name: string) => void
  readonly onRenamePreset: (presetId: string, name: string) => void
  readonly onDeletePreset: (presetId: string) => void
  readonly onRestoreDefaultAppearance: () => void
}


const THEME_OPTIONS: ReadonlyArray<{ readonly strategy: ThemeStrategy; readonly label: string }> = [
  { strategy: 'follow-cover', label: '跟随封面' },
  { strategy: 'light-paper', label: '亮纸' },
  { strategy: 'dark-gallery', label: '暗场' },
]

function ToggleRow({
  label,
  checked,
  disabled = false,
  onChange,
}: {
  readonly label: string
  readonly checked: boolean
  readonly disabled?: boolean
  readonly onChange: (checked: boolean) => void
}) {
  return (
    <label className="toggle-row">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.currentTarget.checked)
        }}
      />
    </label>
  )
}

function MotionSlider({
  id,
  label,
  min,
  max,
  percent,
  disabled = false,
  onChange,
}: {
  readonly id: string
  readonly label: string
  readonly min: number
  readonly max: number
  readonly percent: number
  readonly disabled?: boolean
  readonly onChange: (percent: number) => void
}) {
  return (
    <div className="slider-row">
      <div className="slider-meta">
        <label htmlFor={id}>{label}</label>
        <span aria-hidden="true">{percent}%</span>
      </div>
      <input
        id={id}
        className="range-input"
        type="range"
        min={min}
        max={max}
        step={1}
        value={percent}
        disabled={disabled}
        aria-valuetext={`${percent}%`}
        onChange={(event) => {
          onChange(Number(event.currentTarget.value))
        }}
      />
    </div>
  )
}

export function SettingsDrawer({
  isOpen,
  onToggleOpen,
  queueDrawer,
  playbackControl,
  recordingControl,
  progressControl,
  controlsLocked,
  trackInfo,
  themeStrategy,
  motion,
  layout,
  coverMissing,
  coverColorUnavailable,
  coverError,
  reducedMotion,
  lyrics,
  lyricsError,
  isFullscreen,
  fullscreenError,
  presets,
  associatedPresetId,
  presetNotice,
  presetError,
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
  coverTuner,
  coverExportMessage,
  onExportCover,
  onChooseCoverFolder,
  onToggleFullscreen,
  onHideUi,
  onApplyPreset,
  onSavePreset,
  onSavePresetAs,
  onRenamePreset,
  onDeletePreset,
  onRestoreDefaultAppearance,
}: SettingsDrawerProps) {
  const [presetName, setPresetName] = useState('')
  const [renameId, setRenameId] = useState<string | null>(null)
  const [renameName, setRenameName] = useState('')
  const [coverUrl, setCoverUrl] = useState('')
  const [coverUrlLoading, setCoverUrlLoading] = useState(false)
  const [coverUrlError, setCoverUrlError] = useState<string | null>(null)
  const coverInputRef = useRef<HTMLInputElement>(null)
  const panelId = useId()
  const windowOpacityPercent = motionPercent(motion.windowShadow.opacity)
  const breathAmplitudePercent = motionPercent(motion.coverShadowBreath.amplitude)
  const grainOpacityPercent = motionPercent(motion.paperGrain.opacity)
  const handleCoverFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file !== undefined) {
      onReplaceCover(file)
    }
  }

  const handleCoverUrlImport = async () => {
    const value = coverUrl.trim()

    if (value.length === 0) {
      setCoverUrlError('请先粘贴图片直链。')
      return
    }

    let url: URL
    try {
      url = new URL(value)
    } catch {
      setCoverUrlError('图片链接格式无效，请检查后重试。')
      return
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      setCoverUrlError('仅支持 HTTP 或 HTTPS 图片链接。')
      return
    }

    setCoverUrlLoading(true)
    setCoverUrlError(null)

    try {
      let response: Response
      try {
        response = await fetch(url.href, { mode: 'cors' })
      } catch {
        throw new Error('图片获取失败：网络连接失败，或图片服务器未开放跨域访问（CORS）。')
      }

      if (!response.ok) {
        throw new Error(`图片获取失败（HTTP ${response.status}）。`)
      }

      const contentLength = Number(response.headers.get('content-length') ?? 0)
      const maxImageSize = 10 * 1024 * 1024
      if (contentLength > maxImageSize) {
        throw new Error('图片过大，请使用不超过 10 MB 的图片。')
      }

      const blob = await response.blob()
      if (blob.size === 0) {
        throw new Error('获取到的图片为空。')
      }
      if (blob.size > maxImageSize) {
        throw new Error('图片过大，请使用不超过 10 MB 的图片。')
      }

      const responseType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
      const mimeType = (blob.type || responseType || '').toLowerCase()
      const extensionByType: Record<string, string> = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
      }
      const extension = extensionByType[mimeType]

      if (extension === undefined) {
        throw new Error('链接返回的内容不是受支持的图片，请使用 PNG、JPEG 或 WebP 直链。')
      }

      const bitmap = await createImageBitmap(blob)
      bitmap.close()

      const file = new File([blob], `remote-cover.${extension}`, { type: mimeType })
      onReplaceCover(file)
      setCoverUrl('')
    } catch (error) {
      setCoverUrlError(error instanceof Error ? error.message : '封面导入失败，请检查图片链接。')
    } finally {
      setCoverUrlLoading(false)
    }
  }
  
  return (
    <div className="ui-control-anchor">
      <button
        className="floating-toggle-btn"
        type="button"
        aria-label="设置"
        aria-expanded={isOpen}
        aria-controls={panelId}
        disabled={controlsLocked}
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
        className="control-panel"
        aria-label="设置面板"
        hidden={!isOpen}
        inert={controlsLocked}
      >
        <TrackInfoEditor trackInfo={trackInfo} onSetField={onSetTrackInfoField} />

        <section className="panel-section" aria-labelledby={`${panelId}-theme-heading`}>
          <h2 id={`${panelId}-theme-heading`} className="panel-label">
            主题色逻辑
          </h2>
          <div className="mode-switch-grid" role="group" aria-label="主题策略">
            {THEME_OPTIONS.map((option) => {
              const isActive = themeStrategy === option.strategy
              return (
                <button
                  key={option.strategy}
                  className={isActive ? 'mode-btn active' : 'mode-btn'}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    onSelectTheme(option.strategy)
                  }}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
        </section>

        <section className="panel-section" aria-labelledby={`${panelId}-motion-heading`}>
          <h2 id={`${panelId}-motion-heading`} className="panel-label">
            模块化呼吸动效层
          </h2>
          {reducedMotion && (
            <p className="panel-hint" role="status">
              系统已启用「减少动态」：装饰动效暂时静态化；以下开关与数值会保留，关闭系统设置后恢复。
            </p>
          )}

          <ToggleRow
            label="1. 窗影自然光 (28s 漂移)"
            checked={motion.windowShadow.enabled}
            disabled={reducedMotion}
            onChange={(enabled) => {
              onSetMotionEnabled('windowShadow', enabled)
            }}
          />
          <MotionSlider
            id={`${panelId}-window-opacity`}
            label="窗影浓度"
            min={MOTION_SLIDER_RANGES.windowShadowOpacity.min}
            max={MOTION_SLIDER_RANGES.windowShadowOpacity.max}
            percent={windowOpacityPercent}
            disabled={reducedMotion}
            onChange={(percent) => {
              onSetWindowShadowOpacity(percent / 100)
            }}
          />

          <ToggleRow
            label="2. 封面投影微呼吸"
            checked={motion.coverShadowBreath.enabled}
            disabled={reducedMotion}
            onChange={(enabled) => {
              onSetMotionEnabled('coverShadowBreath', enabled)
            }}
          />
          <MotionSlider
            id={`${panelId}-breath-amplitude`}
            label="呼吸幅度"
            min={MOTION_SLIDER_RANGES.coverShadowBreathAmplitude.min}
            max={MOTION_SLIDER_RANGES.coverShadowBreathAmplitude.max}
            percent={breathAmplitudePercent}
            disabled={reducedMotion}
            onChange={(percent) => {
              onSetCoverShadowBreathAmplitude(percent / 100)
            }}
          />

          <ToggleRow
            label="3. 棉纸颗粒微动 (10fps)"
            checked={motion.paperGrain.enabled}
            disabled={reducedMotion}
            onChange={(enabled) => {
              onSetMotionEnabled('paperGrain', enabled)
            }}
          />
          <MotionSlider
            id={`${panelId}-grain-opacity`}
            label="颗粒强度"
            min={MOTION_SLIDER_RANGES.paperGrainOpacity.min}
            max={MOTION_SLIDER_RANGES.paperGrainOpacity.max}
            percent={grainOpacityPercent}
            disabled={reducedMotion}
            onChange={(percent) => {
              onSetPaperGrainOpacity(percent / 100)
            }}
          />

          <ToggleRow
            label="4. 压印斜向扫光"
            checked={motion.embossedSheen.enabled}
            disabled={reducedMotion}
            onChange={(enabled) => {
              onSetMotionEnabled('embossedSheen', enabled)
            }}
          />
        </section>

        <section className="panel-section" aria-labelledby={`${panelId}-layout-heading`}>
          <h2 id={`${panelId}-layout-heading`} className="panel-label">
            排版元素
          </h2>
          <ToggleRow
            label="顶部元信息与时间码"
            checked={layout.showTopMeta}
            onChange={(visible) => {
              onSetLayoutVisibility('showTopMeta', visible)
            }}
          />
          <ToggleRow
            label="副标题"
            checked={layout.showSubtitle}
            onChange={(visible) => {
              onSetLayoutVisibility('showSubtitle', visible)
            }}
          />
          <ToggleRow
            label="单语 LRC 歌词"
            checked={layout.showLyrics}
            onChange={(visible) => {
              onSetLayoutVisibility('showLyrics', visible)
            }}
          />
          <ToggleRow
            label="底部 1px 幽灵呼吸线"
            checked={layout.showGhostLine}
            onChange={(visible) => {
              onSetLayoutVisibility('showGhostLine', visible)
            }}
          />
        </section>

        <section className="panel-section" aria-labelledby={`${panelId}-preset-heading`}>
          <h2 id={`${panelId}-preset-heading`} className="panel-label">
            命名预设
          </h2>
          <div className="preset-list" aria-label="预设列表">
            {presets.map((preset) => (
              <div className="preset-row" key={preset.id}>
                <button
                  className={associatedPresetId === preset.id ? 'mode-btn active' : 'mode-btn'}
                  type="button"
                  aria-pressed={associatedPresetId === preset.id}
                  onClick={() => {
                    onApplyPreset(preset.id)
                  }}
                >
                  {preset.name}
                  {preset.builtIn ? '（只读）' : ''}
                </button>
                {!preset.builtIn && (
                  <>
                    <button
                      className="panel-btn"
                      type="button"
                      onClick={() => {
                        setRenameId(preset.id)
                        setRenameName(preset.name)
                      }}
                    >
                      重命名
                    </button>
                    <button
                      className="panel-btn"
                      type="button"
                      onClick={() => {
                        onDeletePreset(preset.id)
                      }}
                    >
                      删除
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>

          {renameId !== null && (
            <div className="preset-save-row">
              <input
                type="text"
                aria-label="预设新名称"
                value={renameName}
                onChange={(event) => {
                  setRenameName(event.currentTarget.value)
                }}
              />
              <button
                className="panel-btn"
                type="button"
                onClick={() => {
                  onRenamePreset(renameId, renameName)
                  setRenameId(null)
                }}
              >
                确认重命名
              </button>
            </div>
          )}

          <div className="preset-save-row">
            <input
              type="text"
              aria-label="新预设名称"
              placeholder="新预设名称"
              value={presetName}
              onChange={(event) => {
                setPresetName(event.currentTarget.value)
              }}
            />
            <button
              className="panel-btn"
              type="button"
              onClick={() => {
                onSavePresetAs(presetName)
              }}
            >
              另存为
            </button>
          </div>

          <div className="display-actions">
            <button className="panel-btn" type="button" onClick={onSavePreset}>
              保存预设
            </button>
            <button className="panel-btn" type="button" onClick={onRestoreDefaultAppearance}>
              恢复默认外观
            </button>
          </div>
          {presetNotice !== null && (
            <p className="panel-hint" role="status">
              {presetNotice}
            </p>
          )}
          {presetError !== null && (
            <p className="panel-hint" role="alert">
              {presetError}
            </p>
          )}
        </section>

        <section className="panel-section" aria-labelledby={`${panelId}-cover-heading`}>
          <h2 id={`${panelId}-cover-heading`} className="panel-label">
            封面素材
          </h2>
          {coverMissing && <p className="panel-hint">未检测到内嵌封面，当前显示中性占位封面。</p>}
          {coverMissing && (
            <p className="panel-hint panel-hint--muted">
              补上封面后，「跟随封面」会按新封面重新取色。
            </p>
          )}
          {!coverMissing && coverColorUnavailable && (
            <p className="panel-hint">内嵌封面无法读取或取色，已使用内置配色。</p>
          )}
          <div className="preset-save-row">
            <input
              type="url"
              aria-label="封面图片直链"
              placeholder="粘贴图片直链（https://...）"
              value={coverUrl}
              disabled={coverUrlLoading}
              aria-describedby={coverUrlError !== null ? `${panelId}-cover-url-error` : undefined}
              onChange={(event) => {
                setCoverUrl(event.currentTarget.value)
                setCoverUrlError(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void handleCoverUrlImport()
                }
              }}
            />
            <button
              className="panel-btn"
              type="button"
              disabled={coverUrlLoading || coverUrl.trim().length === 0}
              onClick={() => {
                void handleCoverUrlImport()
              }}
            >
              {coverUrlLoading ? '正在导入…' : '导入封面'}
            </button>
          </div>
          {coverUrlError !== null && (
            <p id={`${panelId}-cover-url-error`} className="panel-hint" role="alert">
              {coverUrlError}
            </p>
          )}
          <div className="cover-actions">
            <button
              className="panel-btn"
              type="button"
              disabled={coverUrlLoading}
              onClick={() => {
                coverInputRef.current?.click()
              }}
            >
              选择本地图片
            </button>
            <input
              ref={coverInputRef}
              className="visually-hidden"
              type="file"
              accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
              tabIndex={-1}
              aria-hidden="true"
              disabled={coverUrlLoading}
              onChange={handleCoverFileChange}
            />
          </div>
          <p className="panel-hint panel-hint--muted">
            支持 PNG、JPEG 或 WebP，图片直链需允许跨域读取，单张图片不超过 10 MB。替换封面不会改变歌曲文字、歌词或播放状态。
          </p>
          {coverError !== null && (
            <p className="panel-hint" role="alert">
              {coverError}
            </p>
          )}
        </section>

        <section className="panel-section" aria-labelledby={`${panelId}-export-heading`}>
          <h2 id={`${panelId}-export-heading`} className="panel-label">
            封面导出（4:3）
          </h2>
          {coverTuner}
          <div className="display-actions">
            <button
              className="panel-btn"
              type="button"
              disabled={coverMissing}
              onClick={onExportCover}
            >
              导出封面
            </button>
            <button className="panel-btn" type="button" onClick={onChooseCoverFolder}>
              选择保存文件夹
            </button>
          </div>
          <p className="panel-hint panel-hint--muted">
            录制成功后自动导出。建议选 OBS 录制目录，封面会和视频同名。
          </p>
          {coverExportMessage !== null && (
            <p className="panel-hint" role="status">
              {coverExportMessage}
            </p>
          )}
        </section>

        <LyricsEditor
          lyrics={lyrics}
          lyricsError={lyricsError}
          onApplyLyricsText={onApplyLyricsText}
          onReplaceLyricsFile={onReplaceLyricsFile}
          onClearLyricsError={onClearLyricsError}
        />

        <section className="panel-section" aria-labelledby={`${panelId}-display-heading`}>
          <h2 id={`${panelId}-display-heading`} className="panel-label">
            展示控制
          </h2>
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
        </section>
      </aside>
    </div>
  )
}
