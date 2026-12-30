import { memo, useId } from 'react'
import { finishes, matchingPreset } from '../atmosphere/preferences'
import {
  backgroundName, COATINGS, FINISHES, LYRIC_STYLES, MODES, MODE_GROUPS, SOUNDS, VISUALIZERS, type Mode,
} from '../atmosphere/modes'
import type { AtmosphereControls } from '../atmosphere/useAtmosphere'
import type { LayoutToggleKey, PosterLayoutSettings } from '../layout/posterLayout'
import {
  MOTION_SLIDER_RANGES,
  motionPercent,
  type MotionLayerId,
  type PosterMotionSettings,
} from '../motion/posterMotion'
import type { ThemeStrategy } from '../theme/posterTheme'
import { MixSettings } from './MixSettings'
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

const EFFECTS = [
  { key: 'coating', label: '封面效果', power: '封面效果强度', choices: COATINGS },
  { key: 'visualizer', label: '可视化', power: '可视化强度', choices: VISUALIZERS },
  { key: 'lyrics', label: '歌词样式', power: '歌词效果强度', choices: LYRIC_STYLES },
  { key: 'sound', label: '听感', power: '听感强度', choices: SOUNDS },
] as const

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
  const { preferences, applyPreset, select, setPercent } = atmosphere
  const { background, lyrics, sound, strength, coating, visualizer, finish } = preferences
  const sharedVu = background === 'vu' && strength.background > 0 && visualizer === 'vu'
  const combination = matchingPreset(preferences)
  const modeSummary = combination === 'custom'
    ? [backgroundName(background), coating !== 'original' && COATINGS[coating],
      visualizer !== 'original' && VISUALIZERS[visualizer], preferences.detail ? '自定义歌词' : LYRIC_STYLES[lyrics], SOUNDS[sound]].filter(Boolean).join(' · ')
    : MODES.find((option) => option.id === combination)?.name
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
          <label htmlFor={panelId + '-mix'}>整套搭配</label>
          <select
            id={panelId + '-mix'}
            value={combination}
            onChange={(event) => applyPreset(event.currentTarget.value as Mode)}
          >
            {combination === 'custom' && <option value="custom" disabled>自定义搭配</option>}
            {MODE_GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.entries.map((item) => (
                  <option key={item.id} value={item.id} title={item.hint}>{item.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <button type="button" className="panel-btn" aria-keyshortcuts="0"
            onClick={() => applyPreset('original')}>还原</button>
        </div>
        <p className="panel-hint">整套搭配会更新画面、布局、配色和听感。</p>
        <div className="atmo-parts" aria-busy={atmosphere.loading}>
          <div className="atmo-choice">
            <label htmlFor={panelId + '-scene'}>背景</label>
            <select id={panelId + '-scene'} value={background} aria-keyshortcuts="M Shift+M"
              onChange={(event) => select('background', event.currentTarget.value as Mode)}>
              {MODE_GROUPS.map((group, index) => (
                <optgroup key={group.label} label={index === 6 ? 'VI · 舞台与场景' : group.label}>
                  {group.entries.map(({ id }) => (
                    <option key={id} value={id}>{backgroundName(id)}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <button type="button" className="panel-btn" aria-label="随机背景" disabled={atmosphere.locks.includes('background')}
              aria-keyshortcuts="N" onClick={atmosphere.randomize}>{atmosphere.locks.includes('background') ? '已锁定' : '随机'}</button>
          </div>
          {background !== 'original' && (
            <MotionSlider id={panelId + '-scene-power'} label="背景强度" min={0} max={100}
              percent={strength.background} onChange={(value) => setPercent('background', value)} />
          )}
          {EFFECTS.map(({ key, label, power, choices }) => (
            <div key={key}>
              <div className="atmo-choice">
                <label htmlFor={panelId + '-' + key}>{label}</label>
                <select
                  id={panelId + '-' + key}
                  value={key === 'lyrics' && preferences.detail ? 'custom' : preferences[key]}
                  onChange={(event) => select(key, event.currentTarget.value as typeof preferences[typeof key])}
                >
                  {key === 'lyrics' && preferences.detail && <option disabled value="custom">自定义歌词</option>}
                  {Object.entries(choices).map(([id, name]) => (
                    <option key={id} value={id}>{name}</option>
                  ))}
                </select>
              </div>
              {key === 'visualizer' && sharedVu ? (
                <p className="panel-hint">背景已包含 VU，请用背景强度调节。切换背景后恢复独立仪表。</p>
              ) : (preferences[key] !== 'original' || (key === 'lyrics' && preferences.detail)) && (
                <MotionSlider id={panelId + '-' + key + '-power'} label={power} min={0} max={100}
                  percent={strength[key]} onChange={(value) => setPercent(key, value)} />
              )}
              {key === 'coating' && coating !== 'original' && !atmosphere.hasCover && (
                <p className="panel-hint">添加封面后自动应用折射。</p>
              )}
              {key === 'visualizer' && visualizer === 'wave' && strength.visualizer > 0 && (
                <p className="panel-hint">波形使用底部幽灵线的位置。</p>
              )}
            </div>
          ))}
        </div>
        {atmosphere.error && <p className="panel-hint" role="alert">{atmosphere.error}</p>}
        {atmosphere.bypassed && (
          <p className="panel-hint" role="status">当前无法使用音效，保留原声和画面。</p>
        )}
        <p className="panel-hint panel-hint--muted atmo-keys">
          {atmosphere.loading ? '正在载入…' : 'M / Shift+M 切换背景 · N 随机背景 · 0 全部还原'}
        </p>
      </SettingsSection>
      <MixSettings controls={atmosphere} />
      <SettingsSection name="finish" title="光影与质感"
        summary={finishes.filter((key) => finish[key] > 0).map((key) => FINISHES[key]).join(' · ') || '关闭'}>
        {finishes.map((key) => (
          <MotionSlider key={key} id={panelId + '-' + key} label={FINISHES[key]} min={0} max={100}
            percent={finish[key]} onChange={(value) => setPercent(key, value)} />
        ))}
        <p className="panel-hint panel-hint--muted">可叠加使用，调至 0 关闭对应效果。</p>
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
