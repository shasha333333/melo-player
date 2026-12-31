import { useRememberedChoice } from '../storage/useRememberedChoice'
import { openConfig } from './config/route'
import { SHORTCUTS, shortcutLabel } from '../config/shortcuts'
import { reconcileMix } from '../config/runtime'
import { categories } from '../config/options'
import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'

import { allGroupsLocked } from '../config/mixOptions'
import { MODES, MODE_GROUPS, type Mode } from '../config/modes'
import { featuredGroup, featuredPresets } from '../atmosphere/featuredPresets'
import { matchingPreset } from '../atmosphere/preferences'
import type { AtmosphereControls } from '../atmosphere/useAtmosphere'
import type { AppearanceSettingsProps } from './AppearanceSettings'
import { MixSettings } from './MixSettings'
import { PresetSettings, type PresetSettingsProps } from './PresetSettings'
import { SettingsIcon } from './SettingsIcon'

// Saved presets and live controls can construct the same fields in different orders.
function sameSettings(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const entries = Object.entries(a)
  return entries.length === Object.keys(b).length && entries.every(([key, value]) =>
    Object.hasOwn(b, key) && sameSettings(value, (b as Record<string, unknown>)[key]))
}

interface SettingsBodyProps {
  song: ReactNode
  appearance: ReactNode
  effects: ReactNode
  lyrics: ReactNode
  output: (active: boolean) => ReactNode
  settings: PresetSettingsProps & AppearanceSettingsProps & { atmosphere: AtmosphereControls }
}

export function SettingsBody(content: SettingsBodyProps) {
  const id = useId()
  const [tab, setTab] = useRememberedChoice('settings-tab', categories.map(item => item.key), 'appearance')
  const current = categories.findIndex(item => item.key === tab)
  const [managing, setManaging] = useState(false)
  const { atmosphere, presets, associatedPresetId, themeStrategy, motion, layout,
    onApplyPreset, onRestoreDefaultAppearance, ...actions } = content.settings
  const { preferences, applyMix, applyPreset } = atmosphere
  const selected = presets.find((item) => item.id === associatedPresetId)
  const [lastChoice, setLastChoice] = useState('')
  const featured = layout.showLyrics ? featuredPresets.find(item =>
    item.theme === themeStrategy && sameSettings(reconcileMix(item.mix), preferences)) : undefined
  const matches = selected && !selected.builtIn && selected.theme.strategy === themeStrategy &&
    sameSettings(selected.layout, layout) && sameSettings(selected.motion, motion) &&
    selected.mix && sameSettings(reconcileMix(selected.mix), preferences)
  const mode = matchingPreset(preferences)
  const value = matches && selected ? 'user:' + selected.id : featured?.id ?? mode

  const presetTitle = matches ? selected?.name : featured?.name ?? MODES.find((item) => item.id === mode)?.name

  const personal = presets.filter(p => !p.builtIn)
  const pageSize = 6
  const personalGroups = Array.from({ length: Math.ceil(personal.length / pageSize) }, (_, i) => ({
    label: personal.length > pageSize ? '我的预设 · ' + (i + 1) : '我的预设',
    entries: personal.slice(i * pageSize, (i + 1) * pageSize).map(p => ({
      id: 'user:' + p.id, name: p.name, hint: p.name,
    })),
  }))
  const groups = [...personalGroups, featuredGroup, ...MODE_GROUPS.slice(1)]
  const [groupLabel, setGroupLabel] = useState(featured && !matches ? featuredGroup.label : '')
  const group = groups.find(g => g.label === groupLabel) ?? groups[0]
  const showCurrent = value !== 'original' && !group.entries.some(item => item.id === value)

  function choosePreset(presetId: string) {
    const item = presets.find((p) => p.id === presetId)
    if (!item) return
    setLastChoice('user:' + item.id)
    onApplyPreset(item.id)
    if (item.builtIn) applyPreset('original')
    else if (item.mix) applyMix(item.mix)
  }

  function changeTab(index: number) {
    setManaging(false)
    setTab(categories[index].key)
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return
    const count = categories.length
    let next: number
    switch (event.key) {
      case 'ArrowLeft':
        next = (index + count - 1) % count
        break
      case 'ArrowRight':
        next = (index + 1) % count
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = count - 1
        break
      default:
        return
    }
    event.preventDefault()
    changeTab(next)
    document.getElementById(id + categories[next].key)?.focus()
  }

  const allLocked = allGroupsLocked(atmosphere.locks)
  const shuffleLabel = allLocked ? '已锁定全部项目' : atmosphere.locks.includes('sound')
    ? '随机搭配画面' : '随机搭配画面与听感'

  return (
    <>
      <div className="settings-toolbar">
        <div className="settings-selector">
          <label className="preset-group" title={'预设分类 · ' + group.label}>
            <SettingsIcon name="layers" />
            <select aria-label="预设分类" value={group.label}
              onChange={event => setGroupLabel(event.currentTarget.value)}>
              {groups.map(g => <option key={g.label} value={g.label}>{g.label}</option>)}
            </select>
          </label>
          <span className="preset-group-caption" aria-hidden="true">{group.label}</span>
          <select aria-label="预设" data-wheel-anchor={showCurrent ? lastChoice : undefined}
            title={presetTitle ?? '自定义'} value={value} onChange={(event) => {
              const next = event.currentTarget.value
              if (next.startsWith('user:')) return choosePreset(next.slice(5))
              setLastChoice(next)
              const composition = featuredPresets.find(item => item.id === next)
              if (composition) {
                if (themeStrategy !== composition.theme) actions.onSelectTheme(composition.theme)
                if (!layout.showLyrics) actions.onSetLayoutVisibility('showLyrics', true)
                applyMix(composition.mix)
              } else applyPreset(next as Mode)
            }}>
            <option hidden disabled value={showCurrent ? value : ''}>{presetTitle ?? '自定义'}</option>
            <option value="original">原版</option>
            {group.entries.map(item => (
              <option key={item.id} value={item.id} title={item.hint}>{item.name}</option>
            ))}
          </select>
          <SettingsIcon name="down" />
        </div>
        <button type="button" title={shuffleLabel + '（' + shortcutLabel('shuffle') + '）'} aria-keyshortcuts={SHORTCUTS.shuffle.join(' ')} aria-label={shuffleLabel} disabled={allLocked}
          onClick={(event) => {
            if (event.isTrusted) atmosphere.shuffle()
          }}>
          <SettingsIcon name="shuffle" />
        </button>
        <button data-action="manage" type="button" aria-label="管理预设与随机锁定" title="管理预设与随机锁定"
          aria-expanded={managing} aria-controls={id + 'manage'}
          onClick={() => setManaging(!managing)}>
          <SettingsIcon name={managing ? 'close' : 'settings'} />
        </button>
        <button type="button" aria-label="配置管理" title={`配置管理（${shortcutLabel('config')}）`}
          aria-keyshortcuts={SHORTCUTS.config.join(' ')} onClick={openConfig}>
          <SettingsIcon name="config" />
        </button>
      </div>
      <div className="settings-nav" role="tablist" aria-label="设置分类" hidden={managing}>
        {categories.map(({ key, label }, index) => (
          <button data-action={'tab-' + key} type="button" role="tab" key={key} id={id + key}
            aria-selected={current === index} aria-controls={id + key + '-panel'}
            tabIndex={current === index ? 0 : -1} onClick={() => changeTab(index)}
            onKeyDown={(event) => handleKey(event, index)}>
            {label}
          </button>
        ))}
      </div>
      {atmosphere.error && <p className="settings-message panel-hint" role="alert">{atmosphere.error}</p>}
      {categories.map(({ key }, index) => (
        <div key={key} className="settings-scroll" role="tabpanel" id={id + key + '-panel'}
          aria-labelledby={id + key} hidden={managing || current !== index}>
          {key === 'output' ? content.output(!managing && current === index) : content[key]}
        </div>
      ))}
      <div id={id + 'manage'} className="settings-scroll" hidden={!managing}>
        <PresetSettings
          unchanged={!!matches}
          currentName={presetTitle}
          presets={presets}
          mix={preferences}
          associatedPresetId={associatedPresetId}
          presetNotice={actions.presetNotice}
          presetError={actions.presetError}
          onApplyPreset={choosePreset}
          onSavePreset={actions.onSavePreset}
          onSavePresetAs={actions.onSavePresetAs}
          onRenamePreset={actions.onRenamePreset}
          onDeletePreset={actions.onDeletePreset}
        />
        <MixSettings controls={atmosphere} />
        <div className="settings-restore">
          <button data-action="restore" className="panel-btn" type="button"
            title="恢复默认画面、效果和歌词样式，保留个人预设与随机锁定"
            onClick={() => {
              onRestoreDefaultAppearance()
              applyPreset('original')
            }}>
            全部恢复默认
          </button>
        </div>
      </div>
    </>
  )
}
