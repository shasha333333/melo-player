import { useRememberedChoice } from '../../storage/useRememberedChoice'
import { useRef, useState } from 'react'
import { defaults, groups, groupKeys, type Config, type Group, type Item } from '../../config/runtime'
import type { Preview } from './route'

export function OptionEditor({ options, change, loaded, onPreview }: {
  options: Config['options']
  change: (value: Config['options']) => void
  loaded: boolean
  onPreview: (value: Preview | null) => void
}) {
  const [group, setGroup] = useRememberedChoice('config-group', groupKeys, 'background')
  const [enabled, setEnabled] = useRememberedChoice('config-enabled', [true, false], true)
  const [index, select] = useState(-1)
  const list = useRef<HTMLDivElement>(null)
  const rows = options[group]
  const visible = rows.map((_, i) => i).filter(i => rows[i].enabled === enabled)
  const position = visible.indexOf(index)
  const active = rows[index]
  const enabledCount = enabled ? visible.length : rows.length - visible.length
  function switchPage(value: boolean) {
    setEnabled(value)
    select(-1)
    onPreview(null)
    list.current?.scrollTo(0, 0)
  }
  const source = defaults.options[group]
  const adjustable = group !== 'lyrics' && group !== 'colors' && group !== 'arrangement'
  function commit(next: Item[], pos: number) {
    change({ ...options, [group]: next })
    select(pos)
    onPreview(pos < 0 ? null : { group, row: next[pos] })
  }
  function patch(values: Partial<Item>) {
    const next = [...rows]
    next[index] = { ...active, ...values }
    commit(next, index)
  }
  function transfer(remove = false) {
    const neighbor = visible[position + 1] ?? visible[position - 1]
    const next = [...rows]
    if (remove) next.splice(index, 1)
    else next[index] = { ...active, enabled: !enabled }
    commit(next, neighbor === undefined ? -1 : next.indexOf(rows[neighbor]))
  }
  function move(from: number, to: number) {
    if (!enabled || !Number.isInteger(from) || visible[from] === undefined || visible[to] === undefined) return
    // Reorder enabled slots only, so re-enabling a row restores its position.
    const ordered = visible.map(i => rows[i])
    ordered.splice(to, 0, ...ordered.splice(from, 1))
    const next = [...rows]
    visible.forEach((slot, i) => { next[slot] = ordered[i] })
    commit(next, visible[to])
  }
  function add(id: string) {
    const base = source.find(row => row.id === id)
    if (!base) return
    let name = base.name
    let suffix = 2
    while (rows.some(row => row.name === name)) name = base.name + ' ' + suffix++
    const variant = adjustable && id !== 'original' && rows.some(row => row.id === id)
    const next = { ...base, name, ...(variant && { power: 50 }) }
    setEnabled(true)
    commit([next, ...rows], 0)
    list.current?.scrollTo(0, 0)
  }
  return (
    <>
      <div className="config-select">
        <select aria-label="选项分类" value={group} onChange={event => {
          setGroup(event.target.value as Group)
          switchPage(enabled)
        }}>
          {groupKeys.map(key => <option key={key} value={key}>{groups[key]}</option>)}
        </select>
        <select aria-label="添加选项" value="" onChange={event => add(event.target.value)}>
          <option value="" disabled>＋ 添加选项</option>
          {source.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select>
      </div>
      <div className="config-filter" role="group" aria-label="启用状态">
        <button aria-pressed={enabled} onClick={() => !enabled && switchPage(true)}>已启用 {enabledCount}</button>
        <button aria-pressed={!enabled} onClick={() => enabled && switchPage(false)}>未启用 {rows.length - enabledCount}</button>
      </div>
      {visible.length > 0 && <p className="config-note">{!loaded ? '选择歌曲即可实时预览。' :
        group === 'sound' ? '播放歌曲试听，退出后恢复原听感。' :
        group === 'coating' ? '需要歌曲封面才能预览。' :
        group === 'lyrics' || group === 'arrangement' ? '使用同步歌词预览。' :
        enabled ? '点击预览，拖动排序。' : '点击可预览，无需启用。'}</p>}
      <div ref={list} className="settings-scroll config-list">
        {!visible.length && <p className="config-empty">暂无未启用的选项<br />当前 {rows.length} 项均已启用</p>}
        {visible.map((slot, i) => {
          const row = rows[slot]
          return <button key={slot} draggable={enabled} aria-pressed={slot === index}
            onDragStart={event => event.dataTransfer.setData('application/x-melo-index', String(i))}
            onDragOver={event => event.preventDefault()}
            onDrop={event => {
              event.preventDefault()
              move(parseInt(event.dataTransfer.getData('application/x-melo-index'), 10), i)
            }}
            onClick={() => { select(slot); onPreview({ group, row }) }}>
            {enabled && <span aria-hidden="true">⠿</span>}{row.name || '未命名'}
            <small>{row.power && row.power + '%　'}{row.id}</small>
          </button>
        })}
      </div>
      {active && <div className="config-item">
        <label>显示名称<input maxLength={40} value={active.name} onChange={event => patch({ name: event.target.value })} /></label>
        {adjustable && active.id !== 'original' && <label>强度
          <input type="range" min="0" max="100" value={active.power ?? 0}
            onChange={event => patch({ power: Number(event.target.value) || undefined })} />
          {active.power ? active.power + '%' : '沿用'}
        </label>}
        <div className="config-actions">
          <label className="toggle-row">参与随机<input type="checkbox" checked={active.random} disabled={!active.enabled}
            onChange={() => patch({ random: !active.random })} /></label>
          {enabled ? <>
            <button aria-label="上移" disabled={position === 0} onClick={() => move(position, position - 1)}>↑</button>
            <button aria-label="下移" disabled={position === visible.length - 1} onClick={() => move(position, position + 1)}>↓</button>
            <button disabled={enabledCount === 1} title={enabledCount === 1 ? '至少保留一个启用项' : undefined}
              onClick={() => transfer()}>停用</button>
          </> : <>
            <button onClick={() => transfer(true)}>删除</button>
            <button onClick={() => transfer()}>启用</button>
          </>}
        </div>
      </div>}
    </>
  )
}
