import { useId, useState } from 'react'
import {
  ARRANGEMENTS, COLOR_SETS, ENTRANCES, LINE_LAYOUTS, LOCK_LABELS,
  TEMPERATURES, lockKeys, lyricStyles,
} from '../atmosphere/mixOptions'
import { readLibrary, writeLibrary, type NamedMix } from '../atmosphere/mixLibrary'
import { SOUNDS } from '../atmosphere/modes'
import type { AtmosphereControls } from '../atmosphere/useAtmosphere'
import { SettingsSection } from './SettingsSection'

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

function initialLibrary() {
  try { return readLibrary() } catch { return null }
}

function MixLibrary({ controls }: { controls: AtmosphereControls }) {
  const [list, setList] = useState(initialLibrary)
  const [selected, choose] = useState('')
  const [name, edit] = useState('')
  const [pending, confirm] = useState<'delete' | 'overwrite' | null>(null)
  const [notice, report] = useState('')
  const item = list?.find((entry) => entry.name === selected)
  const draft = name.trim()

  function commit(entries: NamedMix[], next: string, message: string) {
    try {
      writeLibrary(entries)
      setList(entries)
      choose(next)
      edit('')
      confirm(null)
      report(message)
    } catch {
      report('保存失败，请检查浏览器存储空间和权限。')
    }
  }

  function save(rename: boolean) {
    if (!list || !draft) return
    if (list.some((entry) => entry.name === draft)) {
      report('已有同名搭配，请换一个名称。')
      return
    }
    const next = rename
      ? list.map((entry) => entry === item ? { ...entry, name: draft } : entry)
      : [...list, { name: draft, value: controls.preferences }]
    commit(next, draft, rename ? '搭配已重命名。' : '已保存「' + draft + '」。')
  }

  return (
    <SettingsSection name="mix-library" title="我的视听搭配" summary={list ? list.length + ' 套' : '存储不可用'}>
      {list === null ? <p className="panel-hint">无法读取本机搭配，已保留原记录。</p> : (
        <>
          <p className="panel-hint">包含听感、配色和舞台布局。主题与呼吸动效仍由「命名预设」管理。</p>
          {list.length > 0 && (
            <div className="atmo-choice">
              <label htmlFor="melo-mix-list">已存搭配</label>
              <select id="melo-mix-list" value={selected} onChange={(event) => {
                choose(event.currentTarget.value)
                confirm(null)
                report('')
              }}>
                <option value="">选择搭配</option>
                {list.map(({ name }) => <option key={name} value={name}>{name}</option>)}
              </select>
            </div>
          )}
          {item && (
            <>
              <p className="panel-hint">{ARRANGEMENTS[item.value.arrangement]} · {SOUNDS[item.value.sound]}</p>
              {pending ? (
                <div className="display-actions">
                  <button className="panel-btn" type="button" onClick={() => {
                    if (pending === 'delete') {
                      commit(list.filter((entry) => entry !== item), '', '已删除搭配。')
                    } else {
                      commit(list.map((entry) => entry === item
                        ? { ...item, value: controls.preferences } : entry), item.name, '搭配已更新。')
                    }
                  }}>{pending === 'delete' ? '确认删除搭配' : '确认覆盖搭配'}</button>
                  <button type="button" className="panel-btn" onClick={() => confirm(null)}>取消操作</button>
                </div>
              ) : (
                <div className="mode-switch-grid">
                  <button type="button" className="panel-btn" onClick={() => {
                    controls.applyMix(item.value)
                    report('已应用「' + item.name + '」。')
                  }}>应用搭配</button>
                  <button type="button" className="panel-btn" onClick={() => confirm('overwrite')}>更新搭配</button>
                  <button type="button" className="panel-btn" onClick={() => confirm('delete')}>删除搭配</button>
                </div>
              )}
            </>
          )}
          <div className="preset-save-row">
            <input aria-label="搭配名称" placeholder="输入搭配名称" maxLength={48} value={name}
              onChange={(event) => { edit(event.currentTarget.value); report(''); confirm(null) }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing && !event.repeat) save(false)
              }} />
            <button type="button" className="panel-btn" disabled={!draft} onClick={() => save(false)}>保存新搭配</button>
          </div>
          {item && draft && (
            <button type="button" className="panel-btn" onClick={() => save(true)}>重命名所选搭配</button>
          )}
          {notice && <p className="panel-hint" aria-live="polite">{notice}</p>}
        </>
      )}
    </SettingsSection>
  )
}

export function MixSettings({ controls }: { controls: AtmosphereControls }) {
  const { preferences, select, setLyrics, locks } = controls
  const parts = preferences.detail ?? lyricStyles[preferences.lyrics]
  return (
    <>
      <SettingsSection name="stage" title="舞台与配色"
        summary={ARRANGEMENTS[preferences.arrangement] + ' · ' + COLOR_SETS[preferences.colors]}>
        <Choice label="舞台布局" choices={ARRANGEMENTS} value={preferences.arrangement}
          onChange={(id) => select('arrangement', id)} />
        {preferences.arrangement !== 'original' && (
          <p className="panel-hint">没有同步歌词或隐藏歌词时，暂用经典海报。</p>
        )}
        <Choice label="画面配色" choices={COLOR_SETS} value={preferences.colors}
          onChange={(id) => select('colors', id)} />
        <Choice label="色温" choices={TEMPERATURES} value={preferences.temperature}
          onChange={(id) => select('temperature', id)} />
      </SettingsSection>
      <SettingsSection name="lyric-parts" title="歌词细节"
        summary={LINE_LAYOUTS[parts.lines] + ' · ' + ENTRANCES[parts.entrance]}>
        <Choice label="歌词排版" choices={LINE_LAYOUTS} value={parts.lines}
          onChange={(lines) => setLyrics({ ...parts, lines })} />
        <Choice label="切行动画" choices={ENTRANCES} value={parts.entrance}
          onChange={(entrance) => setLyrics({ ...parts, entrance })} />
        <div className="mix-toggles">
          <label><input type="checkbox" checked={parts.glow}
            onChange={() => setLyrics({ ...parts, glow: !parts.glow })} />逐字柔光</label>
          <label><input type="checkbox" checked={parts.strip}
            onChange={() => setLyrics({ ...parts, strip: !parts.strip })} />字幕底条</label>
        </div>
        {preferences.strength.lyrics === 0 && (
          <p className="panel-hint">歌词效果强度为 0，调高后生效。</p>
        )}
      </SettingsSection>
      <SettingsSection name="shuffle" title="随机搭配" summary={'已锁定 ' + locks.length + ' 项'}>
        <p className="panel-hint">勾选要保留的项目。手选和还原不受锁定影响。</p>
        <div className="mix-toggles">
          {lockKeys.map((key) => (
            <label key={key}><input type="checkbox" aria-label={'锁定' + LOCK_LABELS[key]}
              checked={locks.includes(key)} onChange={() => controls.toggleLock(key)} />{LOCK_LABELS[key]}</label>
          ))}
        </div>
        <button type="button" className="panel-btn mix-shuffle" disabled={locks.length === lockKeys.length}
          onClick={controls.shuffle}>{locks.includes('sound') ? '随机搭配画面' : '随机搭配画面与听感'}</button>
      </SettingsSection>
      <MixLibrary controls={controls} />
    </>
  )
}
