import { useRememberedChoice } from '../storage/useRememberedChoice'
import { openConfig } from './config/route'
import { SHORTCUTS, shortcutLabel } from '../config/shortcuts'
import { categories } from '../config/options'
import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'

import { lockKeys } from '../config/mixOptions'
import { MODES, MODE_GROUPS, type Mode } from '../config/modes'
import { matchingPreset } from '../atmosphere/preferences'
import type { AtmosphereControls } from '../atmosphere/useAtmosphere'
import type { AppearanceSettingsProps } from './AppearanceSettings'
import { MixSettings } from './MixSettings'
import { PresetSettings, type PresetSettingsProps } from './PresetSettings'
import { SettingsIcon } from './SettingsIcon'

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
  const matches = selected && !selected.builtIn && selected.theme.strategy === themeStrategy &&
    JSON.stringify(selected.layout) === JSON.stringify(layout) &&
    JSON.stringify(selected.motion) === JSON.stringify(motion) &&
    selected.mix && JSON.stringify(selected.mix) === JSON.stringify(preferences)
  const mode = matchingPreset(preferences)
  const value = matches && selected ? 'user:' + selected.id : mode

  const presetTitle = matches ? selected?.name : MODES.find((item) => item.id === mode)?.name

  function choosePreset(presetId: string) {
    const item = presets.find((p) => p.id === presetId)
    if (!item) return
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

  const allLocked = atmosphere.locks.length === lockKeys.length
  const shuffleLabel = allLocked ? '已锁定全部项目' : atmosphere.locks.includes('sound')
    ? '随机搭配画面' : '随机搭配画面与听感'

  return (
    <>
      <div className="settings-toolbar">
        <div className="settings-selector">
          <SettingsIcon name="layers" />
          <select aria-label="预设" title={presetTitle ?? '自定义'} value={value} onChange={(event) => {
            const next = event.currentTarget.value
            if (next.startsWith('user:')) choosePreset(next.slice(5))
            else applyPreset(next as Mode)
          }}>
            {mode === 'custom' && <option disabled value="custom">自定义</option>}
            {presets.some((p) => !p.builtIn) && (
              <optgroup label="我的预设">
                {presets.filter((p) => !p.builtIn).map((p) => (
                  <option key={p.id} value={'user:' + p.id}>{p.name}</option>
                ))}
              </optgroup>
            )}
            {MODE_GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.entries.map((item) => (
                  <option key={item.id} value={item.id} title={item.hint}>{item.name}</option>
                ))}
              </optgroup>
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
          onRestoreDefaultAppearance={() => {
            onRestoreDefaultAppearance()
            applyPreset('original')
          }}
        />
        <MixSettings controls={atmosphere} />
      </div>
    </>
  )
}
