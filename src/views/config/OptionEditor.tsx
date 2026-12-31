import { useRef, useState } from 'react'
import { defaults, groups, groupKeys, type Config, type Group, type Item } from '../../config/runtime'
import type { Preview } from './route'

export function OptionEditor({ options, change, loaded, onPreview }: {
  options: Config['options']
  change: (value: Config['options']) => void
  loaded: boolean
  onPreview: (value: Preview | null) => void
}) {
  const [group, setGroup] = useState<Group>('background')
  const [index, select] = useState(-1)
  const list = useRef<HTMLDivElement>(null)
  const rows = options[group]
  const active = rows[index]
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
  function move(from: number, to: number) {
    if (!Number.isInteger(from) || !rows[from] || !rows[to]) return
    const next = [...rows]
    next.splice(to, 0, ...next.splice(from, 1))
    commit(next, to)
  }
  function add(id: string) {
    const base = source.find(row => row.id === id)
    if (!base) return
    let name = base.name
    let suffix = 2
    while (rows.some(row => row.name === name)) name = base.name + ' ' + suffix++
    const variant = adjustable && id !== 'original' && rows.some(row => row.id === id)
    const next = { ...base, name, ...(variant && { power: 50 }) }
    commit([next, ...rows], 0)
    list.current?.scrollTo(0, 0)
  }
  return (
    <>
      <div className="config-select">
        <select aria-label="选项分类" value={group} onChange={event => {
          list.current?.scrollTo(0, 0)
          setGroup(event.target.value as Group)
          select(-1)
          onPreview(null)
        }}>
          {groupKeys.map(key => <option key={key} value={key}>{groups[key]}</option>)}
        </select>
        <select aria-label="添加选项" value="" onChange={event => add(event.target.value)}>
          <option value="" disabled>＋ 添加选项</option>
          {source.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select>
      </div>
      <p className="config-note">{!loaded ? '选择歌曲即可实时预览。' :
        group === 'sound' ? '播放歌曲试听，退出后恢复原听感。' :
        group === 'coating' ? '需要歌曲封面才能预览。' :
        group === 'lyrics' || group === 'arrangement' ? '使用同步歌词预览，拖动条目排序。' : '点击预览，拖动排序。实心圆表示已启用。'}</p>
      <div ref={list} className="settings-scroll config-list">
        {rows.map((row, i) => <button key={i} draggable aria-pressed={i === index}
          onDragStart={event => event.dataTransfer.setData('application/x-melo-index', String(i))}
          onDragOver={event => event.preventDefault()}
          onDrop={event => {
            event.preventDefault()
            move(parseInt(event.dataTransfer.getData('application/x-melo-index'), 10), i)
          }}
          onClick={() => { select(i); onPreview({ group, row }) }}>
          <span aria-hidden="true">⠿</span>{row.name || '未命名'}
          <small>{row.power && row.power + '%　'}{row.id}</small>
          <span aria-hidden="true">{row.enabled ? '●' : '○'}</span>
        </button>)}
      </div>
      {active && <div className="config-item">
        <label>显示名称<input maxLength={40} value={active.name} onChange={event => patch({ name: event.target.value })} /></label>
        {adjustable && active.id !== 'original' && <label>强度
          <input type="range" min="0" max="100" value={active.power ?? 0}
            onChange={event => patch({ power: Number(event.target.value) || undefined })} />
          {active.power ? active.power + '%' : '沿用'}
        </label>}
        <div className="config-actions">
          <label className="toggle-row">启用<input type="checkbox" checked={active.enabled}
            onChange={() => patch({ enabled: !active.enabled })} /></label>
          <label className="toggle-row">参与随机<input type="checkbox" checked={active.random} disabled={!active.enabled}
            onChange={() => patch({ random: !active.random })} /></label>
          <button aria-label="上移" disabled={!index} onClick={() => move(index, index - 1)}>↑</button>
          <button aria-label="下移" disabled={index === rows.length - 1} onClick={() => move(index, index + 1)}>↓</button>
          <button onClick={() => commit(rows.filter((_, i) => i !== index), -1)}>删除</button>
        </div>
      </div>}
    </>
  )
}
