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
  mix,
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
}: PresetSettingsProps & { mix: Preferences }) {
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
    <SettingsSection name="presets" title="预设管理" summary={selected?.name} error={presetError}>
      <p className="panel-hint">保存画面、效果和歌词样式。歌曲内容与导出版式保持独立。</p>
      <div className="preset-list" aria-label="预设列表">
        {presets.map((preset) => (
          <div className="preset-row" key={preset.id}>
            <button
              className={associatedPresetId === preset.id ? 'mode-btn active' : 'mode-btn'}
              type="button"
              title={preset.name}
              aria-pressed={associatedPresetId === preset.id}
              onClick={() => {
                onApplyPreset(preset.id)
              }}
            >
              {preset.name}
              {preset.builtIn ? '（只读）' : !preset.mix ? '（旧外观）' : ''}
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
                    if (preset.id === renameId) setRenameId(null)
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
            ref={renameInput}
            aria-label="预设新名称"
            value={renameName}
            onKeyDown={(event) => submitWithEnter(event, rename)}
            onChange={(event) => {
              setRenameName(event.currentTarget.value)
            }}
          />
          <button
            className="panel-btn"
            type="button"
            onClick={rename}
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
          onKeyDown={(event) => submitWithEnter(event, saveAs)}
          onChange={(event) => {
            setPresetName(event.currentTarget.value)
          }}
        />
        <button
          className="panel-btn"
          type="button"
          onClick={saveAs}
        >
          另存为
        </button>
      </div>

      <div className="display-actions">
        <button className="panel-btn" type="button" onClick={() => onSavePreset(mix)}>
          保存预设
        </button>
        <button className="panel-btn" type="button" onClick={onRestoreDefaultAppearance}>
          全部恢复默认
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
    </SettingsSection>
  )
})
