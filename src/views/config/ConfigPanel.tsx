import { LyricsSearchSettings } from './LyricsSearchSettings'
import { useRememberedChoice } from '../../storage/useRememberedChoice'
import { rememberPreferences, restorePreferences } from '../../atmosphere/preferences'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { ResolvedTheme } from '../../theme/posterTheme'
import { config, coverOrders, defaults, reconcileMix, saveConfig, validate, type Config } from '../../config/runtime'
import { activateButton, shortcutAction } from '../../config/shortcuts'
import { SettingsIcon } from '../SettingsIcon'
import { useConfigExit, type Preview } from './route'
import { OptionEditor } from './OptionEditor'
import { ShortcutEditor } from './ShortcutEditor'
import { useSelectWheel } from '../useSelectWheel'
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
  const panelRef = useSelectWheel()
  const [draft, setDraft] = useState(config)
  const [tab, setTab] = useRememberedChoice('config-options', [true, false, 'cover', 'lyrics'] as const, false)
  const lyrics = draft.lyricsSearch
  function changeLyrics(patch: Partial<Config['lyricsSearch']>) {
    setDraft({ ...draft, lyricsSearch: { ...lyrics, ...patch } })
    setMessage('')
  }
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
      const action = shortcutAction(event)
      activateButton(action, event)
      if (!event.defaultPrevented && (event.key === 'Escape' || action === 'config')) {
        event.preventDefault()
        exit()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [exit])
  return (
    <aside ref={panelRef} aria-label="配置管理" className={'control-panel settings-panel config-panel ' + theme.polarity}
      style={theme.tokens as CSSProperties}>
      <header className="settings-toolbar">
        <div><small>MELO / CONFIG</small><h2>配置管理</h2></div>
        <button data-action="closeConfig" aria-label="取消并关闭" title="取消并关闭" onClick={() => exit()}><SettingsIcon name="close" /></button>
      </header>
      <div role="tablist" aria-label="配置类别" className="settings-nav">
        {([[false, '快捷键'], [true, '可选项'], ['cover', '封面搜索'], ['lyrics', '歌词搜索']] as const).map(([key, label]) => (
          <button data-action={'config-' + key} role="tab" key={label} aria-selected={tab === key}
            onClick={() => { setTab(key); setMessage(''); onPreview(null) }}>{label}</button>
        ))}
      </div>
      {tab === 'lyrics' ? (
        <LyricsSearchSettings value={lyrics} change={changeLyrics} />
      ) : tab === 'cover' ? (
        <div className="settings-scroll config-cover">
          <label className="config-line">搜索顺序
            <select value={search.order} onChange={event =>
              changeSearch({ order: event.target.value as typeof search.order })}>
              {Object.entries(coverOrders).map(([key, name]) =>
                <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          <label className="config-line">搜索时加上歌手
            <input type="checkbox" checked={search.includeArtist}
              onChange={event => changeSearch({ includeArtist: event.target.checked })} />
          </label>
          <label className="config-line">重新搜索候选数
            <select value={search.limit}
              onChange={event => changeSearch({ limit: Number(event.target.value) })}>
              {Array.from({ length: 10 }, (_, i) =>
                <option key={i} value={i + 1}>{i + 1} 张</option>)}
            </select>
          </label>
          <p className="config-note">在「歌曲 → 封面素材」点「重新搜索」，左右滑动查看候选。数量为去重后的上限，匹配不足时会少于设定值。</p>
          <p className="config-note">候选数只影响手动搜索。关闭自动搜索后仍可手动搜索，默认先搜专辑再搜歌名。确认使用后才会替换原封面。</p>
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
        <button data-action="importConfig" onClick={() => input.current?.click()}>导入</button>
        <button data-action="exportConfig" onClick={() => attempt(() => download(draft))}>导出</button>
        <button data-action="resetConfig" onClick={() => replace(defaults)}>恢复默认</button>
        <button data-action="cancelConfig" onClick={() => exit()}>取消</button>
        <button data-action="saveConfig" className="config-save" onClick={() => attempt(save)}>保存</button>
      </footer>
    </aside>
  )
}
