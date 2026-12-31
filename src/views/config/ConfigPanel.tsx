import { useRememberedChoice } from '../../storage/useRememberedChoice'
import { rememberPreferences, restorePreferences } from '../../atmosphere/preferences'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { ResolvedTheme } from '../../theme/posterTheme'
import { config, defaults, reconcileMix, saveConfig, validate, type Config } from '../../config/runtime'
import { shortcutAction } from '../../config/shortcuts'
import { SettingsIcon } from '../SettingsIcon'
import { useConfigExit, type Preview } from './route'
import { OptionEditor } from './OptionEditor'
import { ShortcutEditor } from './ShortcutEditor'
import './config.css'

function download(draft: Config) {
  const data = new Blob([JSON.stringify(validate(draft), null, 2)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(data)
  link.download = 'melo-config.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function ConfigPanel({ theme, loaded, onPreview }: {
  theme: ResolvedTheme
  loaded: boolean
  onPreview: (value: Preview | null) => void
}) {
  const [draft, setDraft] = useState(config)
  const [options, setOptions] = useRememberedChoice('config-options', [true, false], false)
  const [message, setMessage] = useState('')
  const [revision, setRevision] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const dirty = JSON.stringify(draft) !== JSON.stringify(config)
  const exit = useConfigExit(dirty)
  function save() {
    saveConfig(draft)
    if (!loaded) {
      const saved = restorePreferences()
      const next = reconcileMix(saved)
      if (next !== saved) rememberPreferences(next)
    }
    exit(true)
  }
  function replace(next: Config) {
    setDraft(next)
    setRevision(n => n + 1)
    setMessage('')
    onPreview(null)
  }
  function attempt(run: () => void) {
    try { run() } catch (e) {
      setMessage(e instanceof Error ? e.message : '配置操作失败')
    }
  }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
      if (event.target instanceof Element && event.target.closest('input, select, textarea, [contenteditable]')) return
      if (event.key === 'Escape' || shortcutAction(event) === 'config') {
        event.preventDefault()
        exit()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [exit])
  return (
    <aside aria-label="配置管理" className={'control-panel settings-panel config-panel ' + theme.polarity}
      style={theme.tokens as CSSProperties}>
      <header className="settings-toolbar">
        <div><small>MELO / CONFIG</small><h2>配置管理</h2></div>
        <button aria-label="取消并关闭" title="取消并关闭" onClick={() => exit()}><SettingsIcon name="close" /></button>
      </header>
      <div role="tablist" aria-label="配置类别" className="settings-nav">
        {['快捷键', '可选项'].map((label, index) => (
          <button role="tab" key={label} aria-selected={options === !!index}
            onClick={() => { setOptions(!!index); setMessage(''); onPreview(null) }}>{label}</button>
        ))}
      </div>
      {options ? <OptionEditor key={revision} options={draft.options} loaded={loaded} onPreview={onPreview}
        change={value => { setDraft({ ...draft, options: value }); setMessage('') }} /> :
        <ShortcutEditor key={revision} bindings={draft.bindings}
          change={bindings => { setDraft({ ...draft, bindings }); setMessage('') }} />}
      {(message || dirty) && <p className="config-feedback" role="status">
        {message || '有未保存的修改，保存后生效'}
      </p>}
      <footer>
        <input hidden ref={input} type="file" accept=".json,application/json" aria-label="导入配置文件"
          onChange={async event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            try {
              if (file.size > 512000) throw Error()
              const data = JSON.parse(await file.text())
              attempt(() => replace(validate(data)))
            } catch { setMessage('请导入有效的 Melo JSON 文件（不超过 500 KB）') }
          }} />
        <button onClick={() => input.current?.click()}>导入</button>
        <button onClick={() => attempt(() => download(draft))}>导出</button>
        <button onClick={() => replace(defaults)}>恢复默认</button>
        <button onClick={() => exit()}>取消</button>
        <button className="config-save" onClick={() => attempt(save)}>保存</button>
      </footer>
    </aside>
  )
}
