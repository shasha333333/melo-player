import { useRememberedChoice } from '../storage/useRememberedChoice'
import { applyItem, available, defaults as configDefaults, type Group, type Item } from '../config/runtime'
import { THEMES, EFFECTS, highlightOptions, captionOptions, FONT_FAMILIES, FONT_WEIGHTS } from '../config/options'
import { SHORTCUTS } from '../config/shortcuts'
import {
  DEFAULT_FONT, FONT_STACKS, WEIGHTS, isDefaultFont, type LyricFont,
} from '../atmosphere/lyricFont'
import { memo, useId } from 'react'
import { DEFAULT_WAVE, type WaveSettings, defaultLyricLevels, editLyrics, finishes, lyricSettings, preset, type Layer, type LyricLevels } from '../atmosphere/preferences'
import {
  backgroundName, FINISHES, MODE_GROUPS, type LyricStyle,
} from '../config/modes'
import type { AtmosphereControls } from '../atmosphere/useAtmosphere'
import { DEFAULT_POSTER_LAYOUT, type LayoutToggleKey, type PosterLayoutSettings } from '../layout/posterLayout'
import {
  DEFAULT_POSTER_MOTION,
  MOTION_SLIDER_RANGES,
  motionPercent,
  type MotionLayerId,
  type PosterMotionSettings,
} from '../motion/posterMotion'
import type { ThemeStrategy } from '../theme/posterTheme'
import {
  COLOR_SETS, ENTRANCES, LINE_LAYOUTS, lyricStyles,
  CAPTION_STYLES, HIGHLIGHTS, HIGHLIGHT_UNITS, TEXTURES, TIME_DRIVERS, timingHints,
} from '../config/mixOptions'
import { temperatureValue } from '../atmosphere/colorSet'
import { LyricFilters } from './LyricFilters'
import { SettingsSection } from './SettingsSection'

export interface AppearanceSettingsProps {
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

const defaults = preset('original')

function choiceKey(row: Item) {
  return row.id + ':' + row.name
}

function ConfiguredChoice({ group, label, atmosphere }: {
  group: Exclude<Group, 'lyrics'>
  label: string
  atmosphere: AtmosphereControls
}) {
  const id = useId()
  const { preferences, applyMix } = atmosphere
  const rows = available(group)
  const current = preferences[group]
  const power = group === 'colors' || group === 'arrangement' ? undefined
    : group === 'visualizer' && current === 'wave' ? preferences.wave.opacity : preferences.strength[group]
  const [choice, setChoice] = useRememberedChoice('option-' + group, rows.map(choiceKey), '')
  const picked = rows.find(row => choiceKey(row) === choice)
  const selected = (picked && picked.id === current && (!picked.power || picked.power === power) ? picked : null)
    ?? rows.find(row => row.id === current && row.power === power)
    ?? rows.find(row => row.id === current && !row.power) ?? rows.find(row => row.id === current)
  const token = (row: Item) => rows.find(other => other.id === row.id) === row ? row.id : row.id + ':' + rows.indexOf(row)
  const background = group === 'background'
  const grouped = background && rows.length === configDefaults.options.background.length &&
    rows.every((row, i) => row.id === configDefaults.options.background[i].id && row.name === configDefaults.options.background[i].name)
  return <div className="atmo-choice">
    <label htmlFor={id}>{background ? '背景样式' : group === 'sound' ? '音效' :
      group === 'visualizer' || group === 'coating' ? '样式' : label}</label>
    <select id={id} aria-label={label} value={selected ? token(selected) : ''}
      aria-keyshortcuts={background ? [...SHORTCUTS.nextBackground, ...SHORTCUTS.previousBackground].join(' ') : undefined}
      onChange={event => {
        const row = rows.find(item => token(item) === event.currentTarget.value)
        if (row) {
          setChoice(choiceKey(row))
          applyMix(applyItem(preferences, group, row))
        }
      }}>
      {!selected && <option value="" disabled>当前效果已停用</option>}
      {grouped ? MODE_GROUPS.map(section => (
        <optgroup key={section.label} label={'backgroundLabel' in section ? section.backgroundLabel : section.label}>
          {section.entries.map(entry => <option key={entry.id} value={entry.id}>{backgroundName(entry.id)}</option>)}
        </optgroup>
      )) : rows.map(row => <option key={token(row)} value={token(row)}>{row.name}</option>)}
    </select>
  </div>
}

function Choice<K extends string>({ label, value, choices, onChange }: {
  label: string
  value: K
  choices: Record<K, string>
  onChange: (value: K) => void
}) {
  const id = useId()
  return (
    <div className="atmo-choice">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.currentTarget.value as K)}>
        {(Object.keys(choices) as K[]).map((key) => (
          <option value={key} key={key}>{choices[key]}</option>
        ))}
      </select>
    </div>
  )
}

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

type VisualProps = AppearanceSettingsProps & { atmosphere: AtmosphereControls }

export const AppearanceSettings = memo(function AppearanceSettings({
  atmosphere, themeStrategy, layout, onSelectTheme, onSetLayoutVisibility,
}: VisualProps) {
  const { preferences, select, applyMix } = atmosphere
  const panelId = useId()
  const { setPercent } = atmosphere
  const { arrangement, colors, temperature, background, strength } = preferences
  const warmth = temperatureValue(temperature)
  const temperatureId = useId()
  const keys = Object.keys(DEFAULT_POSTER_LAYOUT) as LayoutToggleKey[]
  const visibleCount = keys.filter((key) => layout[key]).length
  return (
    <>
      <SettingsSection name="background" title="背景" summary={backgroundName(background)}
        {...layerReset(atmosphere, 'background')}>
          <ConfiguredChoice group="background" label="背景" atmosphere={atmosphere} />
          {background !== 'original' && (
            <MotionSlider id={panelId + '-scene-power'} label="背景强度" min={0} max={100}
              percent={strength.background} onChange={(value) => setPercent('background', value)} />
          )}
      </SettingsSection>
      <SettingsSection name="palette" title="配色" summary={COLOR_SETS[colors]}
        resetDisabled={themeStrategy === 'follow-cover' && colors === 'original' && !warmth}
        onReset={() => {
          onSelectTheme('follow-cover')
          applyMix({ ...preferences, colors: 'original', temperature: 'original' })
        }}>
        <Choice label="明暗主题" choices={THEMES} value={themeStrategy} onChange={onSelectTheme} />
        <ConfiguredChoice group="colors" label="画面配色" atmosphere={atmosphere} />
        <div className="slider-row settings-temperature">
          <div className="slider-meta">
            <label htmlFor={temperatureId}>色温</label>
            <span>{warmth > 0 ? '+' : ''}{warmth}</span>
          </div>
          <input id={temperatureId} type="range" className="range-input" min={-100} max={100}
            value={warmth} onChange={(event) => select('temperature', event.currentTarget.valueAsNumber || 'original')} />
        </div>
      </SettingsSection>
      <SettingsSection name="layout" title="布局" summary={`${visibleCount} / 4`}
        resetDisabled={arrangement === 'original' && keys.every((key) => layout[key] === DEFAULT_POSTER_LAYOUT[key])}
        onReset={() => {
          select('arrangement', 'original')
          keys.forEach((key) => onSetLayoutVisibility(key, DEFAULT_POSTER_LAYOUT[key]))
        }}>
        <ConfiguredChoice group="arrangement" label="舞台布局" atmosphere={atmosphere} />
        {arrangement !== 'original' && !layout.showLyrics && (
          <p className="panel-hint">已隐藏歌词，开启同步歌词后恢复所选布局。</p>
        )}
        <ToggleRow
          label="顶部信息"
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
          label="同步歌词"
          checked={layout.showLyrics}
          onChange={(visible) => {
            onSetLayoutVisibility('showLyrics', visible)
          }}
        />
        <ToggleRow
          label="底部呼吸线"
          checked={layout.showGhostLine}
          onChange={(visible) => {
            onSetLayoutVisibility('showGhostLine', visible)
          }}
        />
      </SettingsSection>
    </>
  )
})

function layerReset(atmosphere: AtmosphereControls, key: Exclude<Layer, 'lyrics'>) {
  const { preferences: p, applyMix } = atmosphere
  return {
    resetDisabled: p[key] === 'original' &&
      p.strength[key] === defaults.strength[key] &&
      (key !== 'visualizer' || (Object.keys(DEFAULT_WAVE) as (keyof WaveSettings)[])
        .every((field) => p.wave[field] === DEFAULT_WAVE[field])),
    onReset: () => applyMix({
      ...p, [key]: 'original',
      ...(key === 'visualizer' && { wave: { ...DEFAULT_WAVE } }),
      strength: { ...p.strength, [key]: defaults.strength[key] },
    }),
  }
}

const highlightSwatches = [
  ['琥珀', '#ffbb42'],
  ['薄荷', '#36d8a1'],
  ['天蓝', '#49baff'],
  ['紫罗兰', '#ae89ff'],
  ['玫瑰', '#ff6597'],
] as const

export function LyricSettings({ atmosphere }: { atmosphere: AtmosphereControls }) {
  const { preferences, setLyrics } = atmosphere
  const { parts, levels } = lyricSettings(preferences)
  const color = preferences.highlightColor
  const setColor = (highlightColor: string | null) => atmosphere.applyMix({ ...preferences, highlightColor })
  const font = preferences.lyricFont
  const setFont = (patch: Partial<LyricFont>) =>
    atmosphere.applyMix({ ...preferences, lyricFont: { ...font, ...patch } })
  const cinema = parts.lines === 'cinema'
  const styles = available('lyrics')
  const [style, setStyle] = useRememberedChoice('lyric-shortcut', styles.map(choiceKey), choiceKey(styles[0]))
  const styleIndex = styles.findIndex(row => choiceKey(row) === style)
  const shortcut = styles[styleIndex].id as LyricStyle
  const id = useId()

  function reset(key: keyof LyricLevels) {
    const base = lyricStyles.original
    const amount = defaultLyricLevels[key]
    const patch = key === 'glow'
      ? { glow: base.glow, highlight: base.highlight, unit: base.unit }
      : key === 'strip'
        ? { strip: base.strip, backdrop: base.backdrop }
        : { [key]: base[key] }
    const unchanged = (Object.keys(patch) as (keyof typeof parts)[])
      .every((field) => parts[field] === base[field])
    return {
      resetDisabled: unchanged && levels[key] === amount && (key !== 'glow' || !color),
      onReset: () => key === 'glow'
        ? atmosphere.applyMix({ ...editLyrics(preferences, patch, { glow: amount }), highlightColor: null })
        : setLyrics(patch, { [key]: amount }),
    }
  }

  function slider(key: keyof LyricLevels, label: string) {
    return (
      <MotionSlider id={id + key} label={label} min={0} max={100} percent={levels[key]}
        onChange={(amount) => setLyrics({}, { [key]: amount })} />
    )
  }

  return (
    <>
      <SettingsSection name="lyric-shortcuts" title="快捷组合">
        <div className="atmo-choice">
          <label htmlFor={id + '-style'}>歌词样式</label>
          <select id={id + '-style'} value={styles.findIndex(row => row.id === shortcut) === styleIndex ? shortcut : shortcut + ':' + styleIndex}
            onChange={event => setStyle(choiceKey(styles[event.currentTarget.selectedIndex]))}>
            {styles.map((style, i) => <option key={i} value={styles.findIndex(row => row.id === style.id) === i ? style.id : style.id + ':' + i}>{style.name}</option>)}
          </select>
        </div>
        <p className="panel-hint">应用后会替换本页的效果、强度和计时设置。</p>
        <button data-action="lyricsStyle" type="button" className="panel-btn"
          onClick={() => setLyrics(lyricStyles[shortcut], defaultLyricLevels)}>
          应用组合
        </button>
      </SettingsSection>
      <LyricFilters />
      <SettingsSection name="lyric-layout" title="排版" summary={LINE_LAYOUTS[parts.lines]} {...reset('lines')}>
        <Choice label="歌词排版" choices={LINE_LAYOUTS} value={parts.lines}
          onChange={(lines) => setLyrics({ lines })} />
        {parts.lines === 'spring' && slider('lines', '邻句强度')}
        {parts.lines === 'orbit' && slider('lines', '环绕强度')}
      </SettingsSection>

      <SettingsSection name="lyric-font" title="字体"
        summary={`${FONT_FAMILIES[font.family]} · ${font.size}%`}
        resetDisabled={isDefaultFont(font)} onReset={() => setFont(DEFAULT_FONT)}>
        <div className="lyric-font-sample" aria-hidden="true" style={{
          fontFamily: FONT_STACKS[font.family] ?? (cinema
            ? '"Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif'
            : '"Cormorant Garamond", "Noto Serif SC", serif'),
          fontWeight: WEIGHTS[font.weight] ?? (preferences.arrangement === 'immersive' && !cinema ? 600 : 500),
          fontSize: 16 * font.size / 100,
          letterSpacing: `${(cinema ? 0.038 : preferences.arrangement === 'original' ? 0.07 : 0.04) + font.spacing / 100}em`,
        }}>清风 · Melo</div>
        <Choice label="字体" choices={FONT_FAMILIES} value={font.family}
          onChange={(family) => setFont({ family })} />
        <Choice label="字重" choices={FONT_WEIGHTS} value={font.weight}
          onChange={(weight) => setFont({ weight })} />
        <MotionSlider id={id + 'font-size'} label="字号" min={75} max={150} percent={font.size}
          onChange={(size) => setFont({ size })} />
        <MotionSlider id={id + 'font-spacing'} label="字距微调" min={-5} max={20} percent={font.spacing}
          onChange={(spacing) => setFont({ spacing })} />
      </SettingsSection>

      <SettingsSection name="lyric-transition" title="动画" summary={ENTRANCES[parts.entrance]} {...reset('entrance')}>
        <Choice label="切行动画" choices={ENTRANCES} value={parts.entrance}
          onChange={(entrance) => setLyrics({ entrance })} />
        {parts.entrance !== 'still' && slider('entrance', '动画强度')}
      </SettingsSection>

      <SettingsSection name="lyric-glow" title="高亮效果"
        summary={parts.glow ? HIGHLIGHT_UNITS[parts.unit] + ' · ' + HIGHLIGHTS[parts.highlight] : '关闭'}
        {...reset('glow')}>
        <Choice label="高亮样式" choices={highlightOptions} value={parts.glow ? parts.highlight : 'off'}
          onChange={(highlight) => setLyrics(highlight === 'off' ? { glow: false } : { glow: true, highlight })} />
        <Choice label="高亮方式" choices={HIGHLIGHT_UNITS} value={parts.unit}
          onChange={(unit) => setLyrics({ unit })} />
        <div className="highlight-colors" role="group" aria-label="高亮配色">
          <div className="toggle-row">
            <span>高亮配色</span>
            <span>{color?.toUpperCase() ?? '跟随画面'}</span>
          </div>
          <div className="highlight-swatches">
            <label>
              <input type="radio" name={id + 'color'} checked={!color} onChange={() => setColor(null)} />
              跟随
            </label>
            {highlightSwatches.map(([name, hex]) => (
              <input key={hex} type="radio" name={id + 'color'} title={name} aria-label={name}
                style={{ backgroundColor: hex }} checked={color === hex} onChange={() => setColor(hex)} />
            ))}
            <label className="highlight-custom" title="自定义颜色">
              自定
              <input type="color" aria-label="自定义高亮颜色" value={color ?? '#ffffff'}
                onChange={(event) => setColor(event.currentTarget.value)} />
            </label>
          </div>
        </div>
        {parts.glow && slider('glow', '高亮强度')}
      </SettingsSection>

      <SettingsSection name="lyric-texture" title="文字质感"
        summary={TEXTURES[parts.texture]} {...reset('texture')}>
        <Choice label="文字效果" choices={TEXTURES} value={parts.texture}
          onChange={(texture) => setLyrics({ texture })} />
        {parts.texture !== 'original' && slider('texture', '质感强度')}
      </SettingsSection>

      <SettingsSection name="lyric-strip" title="字幕背景"
        summary={parts.strip ? CAPTION_STYLES[parts.backdrop] : '关闭'} {...reset('strip')}>
        <Choice label="背景样式" choices={captionOptions} value={parts.strip ? parts.backdrop : 'off'}
          onChange={(backdrop) => setLyrics(backdrop === 'off' ? { strip: false } : { strip: true, backdrop })} />
        {parts.strip && slider('strip', '背景不透明度')}
      </SettingsSection>

      <SettingsSection name="lyric-timing" title="时间驱动" summary={TIME_DRIVERS[parts.driver]}
        resetDisabled={parts.driver === 'original' && parts.offsetMs === 0}
        onReset={() => setLyrics({ driver: 'original', offsetMs: 0 })}>
        <Choice label="高亮计时" choices={TIME_DRIVERS} value={parts.driver}
          onChange={(driver) => setLyrics({ driver })} />
        <p className="panel-hint panel-hint--muted">{timingHints[parts.driver]}</p>
        <div className="slider-row">
          <div className="slider-meta">
            <label htmlFor={id + '-offset'}>高亮偏移</label>
            <span>{parts.offsetMs > 0 ? '+' : ''}{parts.offsetMs} ms</span>
          </div>
          <input className="range-input" id={id + '-offset'} type="range" min={-500} max={500}
            step={10} value={parts.offsetMs} aria-valuetext={parts.offsetMs + ' 毫秒'}
            onChange={(event) => setLyrics({ offsetMs: event.currentTarget.valueAsNumber })} />
        </div>
        <p className="panel-hint panel-hint--muted">负值提前，正值延后。只调整行内高亮。</p>
      </SettingsSection>

    </>
  )
}

function WaveControls({ atmosphere }: { atmosphere: AtmosphereControls }) {
  const id = useId()
  const { preferences, applyMix } = atmosphere
  const { wave } = preferences
  function change(patch: Partial<WaveSettings>) {
    applyMix({ ...preferences, wave: { ...wave, ...patch } })
  }

  return (
    <>
      <MotionSlider id={id + '-amplitude'} label="波形振幅" min={0} max={100}
        percent={wave.amplitude} onChange={(amplitude) => change({ amplitude })} />
      <MotionSlider id={id + '-smoothing'} label="平滑度" min={0} max={100}
        percent={wave.smoothing} onChange={(smoothing) => change({ smoothing })} />
      <MotionSlider id={id + '-opacity'} label="透明度" min={0} max={100}
        percent={wave.opacity} onChange={(opacity) => change({ opacity })} />
      <ToggleRow label="自动增益" checked={wave.autoGain} onChange={(autoGain) => change({ autoGain })} />
      <p className="panel-hint panel-hint--muted">自动增益随歌曲响度缓慢调整波形，不改变音量。</p>
    </>
  )
}

export const EffectsSettings = memo(function EffectsSettings({
  atmosphere, motion, reducedMotion, onSetMotionEnabled, onSetWindowShadowOpacity,
  onSetCoverShadowBreathAmplitude, onSetPaperGrainOpacity,
}: VisualProps) {
  const panelId = useId()
  const { preferences, setPercent } = atmosphere
  const { background, coating, visualizer, finish, strength } = preferences
  const sharedVu = background === 'vu' && strength.background > 0 && visualizer === 'vu'
  const windowOpacityPercent = motionPercent(motion.windowShadow.opacity)
  const breathAmplitudePercent = motionPercent(motion.coverShadowBreath.amplitude)
  const grainOpacityPercent = motionPercent(motion.paperGrain.opacity)
  const layerCount = Object.values(motion).filter((layer) => layer.enabled).length

  function resetMotion() {
    for (const key of Object.keys(DEFAULT_POSTER_MOTION) as MotionLayerId[]) {
      onSetMotionEnabled(key, DEFAULT_POSTER_MOTION[key].enabled)
    }
    onSetWindowShadowOpacity(DEFAULT_POSTER_MOTION.windowShadow.opacity)
    onSetCoverShadowBreathAmplitude(DEFAULT_POSTER_MOTION.coverShadowBreath.amplitude)
    onSetPaperGrainOpacity(DEFAULT_POSTER_MOTION.paperGrain.opacity)
  }

  return (
    <>
      {EFFECTS.map(({ key, label }) => (
        <SettingsSection key={key} name={key} title={label} {...layerReset(atmosphere, key)}>
          <ConfiguredChoice group={key} label={label} atmosphere={atmosphere} />
          {key === 'visualizer' && visualizer === 'wave' ? (
            <WaveControls atmosphere={atmosphere} />
          ) : key === 'visualizer' && sharedVu ? (
            <p className="panel-hint">背景已包含 VU，请用背景强度调节。</p>
          ) : preferences[key] !== 'original' && (
            <MotionSlider id={panelId + key + '-power'} label={label + '强度'} min={0} max={100}
              percent={strength[key]} onChange={(value) => setPercent(key, value)} />
          )}
          {key === 'coating' && coating !== 'original' && !atmosphere.hasCover && (
            <p className="panel-hint">添加封面后自动应用折射。</p>
          )}
          {key === 'sound' && atmosphere.bypassed && (
            <p className="panel-hint" role="status">当前无法使用音效，保留原声和画面。</p>
          )}
        </SettingsSection>
      ))}
      <SettingsSection name="finish" title="光影与质感"
        onReset={() => atmosphere.applyMix({ ...preferences, finish: { ...defaults.finish } })}
        resetDisabled={finishes.every((key) => finish[key] === defaults.finish[key])}
        summary={finishes.filter((key) => finish[key] > 0).map((key) => FINISHES[key]).join(' · ') || '关闭'}>
        {finishes.map((key) => (
          <MotionSlider key={key} id={panelId + '-' + key} label={FINISHES[key]} min={0} max={100}
            percent={finish[key]} onChange={(value) => setPercent(key, value)} />
        ))}
        <p className="panel-hint panel-hint--muted">可叠加使用，调至 0 关闭对应效果。</p>
      </SettingsSection>
      <SettingsSection name="motion" title="呼吸动效" summary={reducedMotion ? '静态' : `${layerCount} / 4`}
        onReset={resetMotion} resetDisabled={JSON.stringify(motion) === JSON.stringify(DEFAULT_POSTER_MOTION)}>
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
    </>
  )
})
