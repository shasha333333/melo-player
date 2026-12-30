import { memo, useId } from 'react'
import { MODES, MODE_GROUPS, type Mode } from '../atmosphere/modes'
import type { AtmosphereControls } from '../atmosphere/useAtmosphere'
import type { LayoutToggleKey, PosterLayoutSettings } from '../layout/posterLayout'
import {
  MOTION_SLIDER_RANGES,
  motionPercent,
  type MotionLayerId,
  type PosterMotionSettings,
} from '../motion/posterMotion'
import type { ThemeStrategy } from '../theme/posterTheme'
import { SettingsSection } from './SettingsSection'

export interface AppearanceSettingsProps {
  readonly atmosphere: AtmosphereControls
  readonly themeStrategy: ThemeStrategy
  readonly motion: PosterMotionSettings
  readonly layout: PosterLayoutSettings
  readonly reducedMotion: boolean
  readonly onSelectTheme: (strategy: ThemeStrategy) => void
  readonly onSetMotionEnabled: (layer: MotionLayerId, enabled: boolean) => void
  readonly onSetWindowShadowOpacity: (opacity: number) => void
  readonly onSetCoverShadowBreathAmplitude: (amplitude: number) => void
  readonly onSetPaperGrainOpacity: (opacity: number) => void
  readonly onSetLayoutVisibility: (key: LayoutToggleKey, visible: boolean) => void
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

export const AppearanceSettings = memo(function AppearanceSettings({
  atmosphere,
  themeStrategy,
  motion,
  layout,
  reducedMotion,
  onSelectTheme,
  onSetMotionEnabled,
  onSetWindowShadowOpacity,
  onSetCoverShadowBreathAmplitude,
  onSetPaperGrainOpacity,
  onSetLayoutVisibility,
}: AppearanceSettingsProps) {
  const panelId = useId()
  const windowOpacityPercent = motionPercent(motion.windowShadow.opacity)
  const breathAmplitudePercent = motionPercent(motion.coverShadowBreath.amplitude)
  const grainOpacityPercent = motionPercent(motion.paperGrain.opacity)
  const currentMode = MODES.find((option) => option.id === atmosphere.mode)
  const modeSummary = atmosphere.mode === 'original' ? currentMode?.name
    : `${currentMode?.name} · ${atmosphere.percent}%`
  const currentTheme = THEME_OPTIONS.find((option) => option.strategy === themeStrategy)
  const layerCount = Object.values(motion).filter((layer) => layer.enabled).length
  const visibleCount = Object.values(layout).filter(Boolean).length

  return (
    <>
      <SettingsSection name="theme" title="主题色逻辑" summary={currentTheme?.label}>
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
      </SettingsSection>
      <SettingsSection name="atmosphere" title="画面与听感" summary={modeSummary} error={atmosphere.error}>
        <div className="atmo-choice">
          <select
            aria-label="氛围模式"
            title={currentMode?.hint}
            aria-busy={atmosphere.loading}
            aria-describedby={`${panelId}-atmo-note`}
            aria-keyshortcuts="M Shift+M 0"
            value={atmosphere.mode}
            onChange={(event) => atmosphere.select(event.currentTarget.value as Mode)}
          >
            {MODE_GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.entries.map((item) => (
                  <option key={item.id} value={item.id} title={item.hint}>{item.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <button
            type="button"
            className="panel-btn"
            aria-keyshortcuts="N"
            onClick={atmosphere.randomize}
          >
            随机
          </button>
        </div>
        <span className="visually-hidden" id={`${panelId}-atmo-note`}>{currentMode?.hint}</span>
        <MotionSlider
          id={`${panelId}-atmo-strength`}
          label={atmosphere.sound === 'linked' ? '画面与听感强度' : '氛围强度'}
          min={0}
          max={100}
          percent={atmosphere.percent}
          disabled={atmosphere.mode === 'original'}
          onChange={atmosphere.setPercent}
        />
        {atmosphere.error && <p className="panel-hint" role="alert">{atmosphere.error}</p>}
        {atmosphere.sound === 'bypassed' && (
          <p className="panel-hint" role="status">当前无法使用音效，保留原声和画面。</p>
        )}
        <p className="panel-hint panel-hint--muted atmo-keys">
          {atmosphere.loading ? '正在载入画面…' : 'M 下一项 · Shift+M 上一项 · N 随机 · 0 原版'}
        </p>
      </SettingsSection>
      <SettingsSection name="motion" title="模块化呼吸动效层" summary={reducedMotion ? '静态' : `${layerCount} / 4`}>
        {reducedMotion && (
          <p className="panel-hint" role="status">
            系统已启用「减少动态」，动效暂时静止，设置会保留。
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
      </SettingsSection>
      <SettingsSection name="layout" title="排版元素" summary={`${visibleCount} / 4`}>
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
      </SettingsSection>
    </>
  )
})
