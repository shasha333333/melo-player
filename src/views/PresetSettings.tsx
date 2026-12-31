import { memo, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { shortcutAction } from '../config/shortcuts'
import type { Preferences } from '../atmosphere/preferences'
import type { Preset } from '../session/MeloPlayerSession'
import { SettingsSection } from './SettingsSection'

export interface PresetSettingsProps {
  readonly presets: readonly Preset[]
  readonly associatedPresetId: string | null
  readonly presetNotice: string | null
  readonly presetError: string | null
  readonly onApplyPreset: (presetId: string) => void
  readonly onSavePreset: (mix: Preferences) => void
  readonly onSavePresetAs: (name: string, mix: Preferences) => void
  readonly onRenamePreset: (presetId: string, name: string) => boolean | void
  readonly onDeletePreset: (presetId: string) => void
  readonly onRestoreDefaultAppearance: () => void
}

function submitWithEnter(event: KeyboardEvent<HTMLInputElement>, submit: () => void) {
  if (event.key !== 'Enter' || event.repeat || event.nativeEvent.isComposing || event.keyCode === 229) return
  event.preventDefault()
  submit()
}

export const PresetSettings = memo(function PresetSettings({
  mix, unchanged,
  presets,
  associatedPresetId,
  presetNotice,
  presetError,
  onApplyPreset,
  onSavePresetAs,
  onRenamePreset,
  onDeletePreset,
}: Omit<PresetSettingsProps, 'onRestoreDefaultAppearance'> & { mix: Preferences; unchanged: boolean }) {
  const [presetName, setPresetName] = useState('')
  const [renameId, setRenameId] = useState<string | null>(null)
  const [renameName, setRenameName] = useState('')
  const pendingApply = useRef<number | undefined>(undefined)
  function cancelApply() {
    window.clearTimeout(pendingApply.current)
  }
  useLayoutEffect(() => () => window.clearTimeout(pendingApply.current), [])
  function startRename(preset: Preset) {
    cancelApply()
    cancelRename.current = false
    setRenameId(preset.id)
    setRenameName(preset.name)
  }
  const cancelRename = useRef(false)
  const renameInput = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    if (renameId) renameInput.current?.select()
  }, [renameId])
  const selected = presets.find((preset) => preset.id === associatedPresetId)
  const saveAs = () => onSavePresetAs(presetName, mix)
  const rename = () => {
    if (renameId === null || cancelRename.current) return
    if (onRenamePreset(renameId, renameName) === false) {
      renameInput.current?.focus()
      return
    }
    cancelRename.current = true
    setRenameId(null)
  }
  return (
    <SettingsSection name="presets" title="预设管理" summary={unchanged ? selected?.name : '自定义'} error={presetError}>
      <p className="panel-hint">保存当前效果为预设。</p>
      <div className="preset-save-row">
        <input type="text" aria-label="新预设名称" placeholder="输入新预设名称"
          value={presetName} onKeyDown={event => submitWithEnter(event, saveAs)}
          onChange={event => setPresetName(event.currentTarget.value)} />
        <button data-action="saveAs" className="panel-btn" type="button" onClick={saveAs} disabled={!presetName.trim()}>保存</button>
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
      <p className="panel-hint">我的预设 · 单击应用，双击改名</p>
      <div className="preset-list" aria-label="预设列表">
        {presets.every(p => p.builtIn) && <p className="panel-hint">暂无预设，可在上方保存当前设置。</p>}
        {presets.filter(p => !p.builtIn).map(preset => (
          <div className="preset-row" key={preset.id}>
            <button data-action="applyPreset" type="button" className="preset-chip"
              title={preset.name} aria-pressed={associatedPresetId === preset.id && unchanged}
              onClick={event => {
                cancelApply()
                // Wait for a possible double click before replacing the current look.
                if (event.detail === 0) onApplyPreset(preset.id)
                else if (event.detail === 1) {
                  pendingApply.current = window.setTimeout(() => onApplyPreset(preset.id), 300)
                }
              }}
              onDoubleClick={() => startRename(preset)}
              onKeyDown={event => {
                if (event.key === 'F2') {
                  event.preventDefault()
                  startRename(preset)
                }
              }}>
              {preset.name}{!preset.mix && '（旧外观）'}
            </button>
            {renameId === preset.id ? (
              <input className="preset-chip-input" type="text" ref={renameInput}
                aria-label="预设新名称" value={renameName}
                onChange={event => setRenameName(event.currentTarget.value)}
                onBlur={rename}
                onKeyDown={event => {
                  if (event.nativeEvent.isComposing || event.keyCode === 229) return
                  const action = event.ctrlKey || event.metaKey || event.altKey
                    ? undefined : shortcutAction(event.nativeEvent)
                  if (event.key === 'Escape' || action === 'renameCancel') {
                    event.preventDefault()
                    cancelRename.current = true
                    setRenameId(null)
                  } else if (action === 'renameConfirm') {
                    event.preventDefault()
                    rename()
                  } else submitWithEnter(event, rename)
                }} />
            ) : (
              <button data-action="deletePreset" className="preset-chip-delete" type="button"
                aria-label={'删除预设「' + preset.name + '」'} title="删除预设"
                onClick={() => {
                  cancelApply()
                  if (window.confirm('删除预设「' + preset.name + '」？')) onDeletePreset(preset.id)
                }}>×</button>
            )}
          </div>
        ))}
      </div>
    </SettingsSection>
  )
})
