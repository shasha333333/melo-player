import { useRememberedChoice } from '../../storage/useRememberedChoice'
import { rememberPreferences, restorePreferences } from '../../atmosphere/preferences'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { ResolvedTheme } from '../../theme/posterTheme'
import { config, coverOrders, defaults, reconcileMix, saveConfig, validate, type Config } from '../../config/runtime'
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
  const [tab, setTab] = useRememberedChoice('config-options', [true, false, 'cover'] as const, false)
  const search = draft.coverSearch
  function changeSearch(patch: Partial<Config['coverSearch']>) {
    setDraft({ ...draft, coverSearch: { ...search, ...patch } })
    setMessage('')
  }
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
        {([[false, '快捷键'], [true, '可选项'], ['cover', '封面搜索']] as const).map(([key, label]) => (
          <button role="tab" key={label} aria-selected={tab === key}
            onClick={() => { setTab(key); setMessage(''); onPreview(null) }}>{label}</button>
        ))}
      </div>
      {tab === 'cover' ? (
        <div className="settings-scroll config-cover">
          <label className="config-line">搜索顺序
            <select value={search.order} onChange={event =>
              changeSearch({ order: event.target.value as typeof search.order })}>
              {Object.entries(coverOrders).map(([key, name]) =>
                <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          <label className="config-line">搜索时加上歌手
            <input type="checkbox" checked={search.includeArtist} disabled={search.order === 'off'}
              onChange={event => changeSearch({ includeArtist: event.target.checked })} />
          </label>
          <label className="config-line">每轮最多取
            <select value={search.limit} disabled={search.order === 'off'}
              onChange={event => changeSearch({ limit: Number(event.target.value) })}>
              {Array.from({ length: 10 }, (_, i) =>
                <option key={i} value={i + 1}>{i + 1} 条结果</option>)}
            </select>
          </label>
          <p className="config-note">按 iTunes 返回顺序逐张尝试，遇到重复图片会跳过。整轮都不可用时再按下一项搜索，缺少专辑名时跳过专辑。</p>
          <p className="config-note">下次打开歌曲时生效。已有直链的歌曲直接联网取图，不再搜索。只保存网址，不保存图片。</p>
        </div>
      ) : tab ? <OptionEditor key={revision} options={draft.options} loaded={loaded} onPreview={onPreview}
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
