import { memo, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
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
  onSavePreset,
  onSavePresetAs,
  onRenamePreset,
  onDeletePreset,
  onRestoreDefaultAppearance,
}: PresetSettingsProps & { mix: Preferences; unchanged: boolean }) {
  const [presetName, setPresetName] = useState('')
  const [renameId, setRenameId] = useState<string | null>(null)
  const [renameName, setRenameName] = useState('')
  const renameInput = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    if (renameId) renameInput.current?.select()
  }, [renameId])
  const selected = presets.find((preset) => preset.id === associatedPresetId)
  const saveAs = () => onSavePresetAs(presetName, mix)
  const rename = () => {
    if (renameId === null) return
    if (onRenamePreset(renameId, renameName) === false) {
      renameInput.current?.focus()
      return
    }
    setRenameId(null)
  }
  return (
    <SettingsSection name="presets" title="预设管理" summary={unchanged ? selected?.name : '自定义'} error={presetError}>
      <p className="panel-hint">保存画面、效果、听感和歌词样式。歌曲内容与导出版式独立保存。</p>
      <div className="preset-save-row">
        <input type="text" aria-label="新预设名称" placeholder="输入新预设名称"
          value={presetName} onKeyDown={event => submitWithEnter(event, saveAs)}
          onChange={event => setPresetName(event.currentTarget.value)} />
        <button data-action="saveAs" className="panel-btn" type="button" onClick={saveAs} disabled={!presetName.trim()}>另存为</button>
      </div>
      {selected && !selected.builtIn && (
        <div className="display-actions">
          <button data-action="overwrite" className="panel-btn" type="button" disabled={unchanged}
            onClick={() => onSavePreset(mix)}>
            {unchanged ? '已保存' : '覆盖保存'}「{selected.name}」
          </button>
        </div>
      )}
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
      <p className="panel-hint">我的预设 · 点击名称应用</p>
      <div className="preset-list" aria-label="预设列表">
        {presets.every(p => p.builtIn) && <p className="panel-hint">暂无预设，可在上方另存当前设置。</p>}
        {presets.filter(p => !p.builtIn).map(preset => (
          renameId === preset.id ? (
            <div className="preset-save-row" key={preset.id}>
              <input type="text" ref={renameInput} aria-label="预设新名称" value={renameName}
                onKeyDown={event => submitWithEnter(event, rename)}
                onChange={event => setRenameName(event.currentTarget.value)} />
              <button data-action="renameConfirm" className="panel-btn" type="button" onClick={rename}>确认重命名</button>
              <button data-action="renameCancel" className="panel-btn" type="button" onClick={() => setRenameId(null)}>取消</button>
            </div>
          ) : (
            <div className="preset-row" key={preset.id}>
              <button data-action="applyPreset" type="button" className={associatedPresetId === preset.id && unchanged ? 'mode-btn active' : 'mode-btn'}
                title={preset.name} aria-pressed={associatedPresetId === preset.id && unchanged}
                onClick={() => onApplyPreset(preset.id)}>
                {preset.name}{!preset.mix && '（旧外观）'}
              </button>
              <button data-action="renamePreset" className="panel-btn" type="button" onClick={() => {
                setRenameId(preset.id)
                setRenameName(preset.name)
              }}>重命名</button>
              <button data-action="deletePreset" className="panel-btn" type="button" onClick={() => {
                if (window.confirm('删除预设「' + preset.name + '」？')) onDeletePreset(preset.id)
              }}>删除</button>
            </div>
          )
        ))}
      </div>
      <div className="display-actions">
        <button data-action="restore" className="panel-btn" type="button" onClick={onRestoreDefaultAppearance}>全部恢复默认</button>
      </div>
    </SettingsSection>
  )
})
