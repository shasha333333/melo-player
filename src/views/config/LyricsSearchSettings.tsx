import { lyricSources, onlineOrders, type LyricsSearchConfig } from '../../config/runtime'

const switches = {
  includeArtist: '搜索时加上歌手', matchAlbum: '优先匹配同专辑',
  stripVersion: '搜索时忽略版本后缀', preferSimplified: '优先简体歌词',
  remember: '记住所选歌词直链', rememberOffset: '按歌曲记忆同步偏移',
} as const

export function LyricsSearchSettings({ value, change }: {
  value: LyricsSearchConfig
  change: (patch: Partial<LyricsSearchConfig>) => void
}) {
  function move(from: number, to: number) {
    const sources = [...value.sources]
    if (!sources[from] || !sources[to] || from === to) return
    sources.splice(to, 0, ...sources.splice(from, 1))
    change({ sources })
  }
  return (
    <div className="settings-scroll config-cover">
      <label className="config-line">自动联网搜索歌词
        <input type="checkbox" checked={value.auto} onChange={() => change({ auto: !value.auto })} />
      </label>
      <p className="config-note">来源优先级 · 拖动排序。手动选定并记住的版本优先。关闭自动联网后仅读取本地歌词。</p>
      {value.sources.map((key, index) => (
        <div key={key} className="config-line lyric-source" draggable
          onDragStart={event => event.dataTransfer.setData('application/x-melo-source', String(index))}
          onDragOver={event => event.preventDefault()}
          onDrop={event => {
            event.preventDefault()
            move(parseInt(event.dataTransfer.getData('application/x-melo-source'), 10), index)
          }}>
          <span>⠿　{lyricSources[key]}</span>
          <div>
            <button aria-label={'上移' + lyricSources[key]} disabled={!index} onClick={() => move(index, index - 1)}>↑</button>
            <button aria-label={'下移' + lyricSources[key]} disabled={index === value.sources.length - 1} onClick={() => move(index, index + 1)}>↓</button>
          </div>
        </div>
      ))}
      <label className="config-line">在线搜索顺序
        <select value={value.order} onChange={event => change({ order: event.target.value as LyricsSearchConfig['order'] })}>
          {Object.entries(onlineOrders).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </label>
      <label className="config-line">歌词显示语言
        <select value={value.display} onChange={event => change({ display: event.target.value as LyricsSearchConfig['display'] })}>
          <option value="simplified">简体中文</option>
          <option value="traditional">繁體中文</option>
          <option value="original">保留原文</option>
        </select>
      </label>
      <label className="config-line">时长匹配容差
        <input type="range" min={1} max={30} value={value.tolerance}
          onChange={event => change({ tolerance: event.target.valueAsNumber })} />
        {value.tolerance} 秒
      </label>
      <label className="config-line">重新搜索候选数
        <select value={value.limit} onChange={event => change({ limit: Number(event.target.value) })}>
          {Array.from({ length: 20 }, (_, i) => <option key={i} value={i + 1}>{i + 1} 条</option>)}
        </select>
      </label>
      {(Object.keys(switches) as (keyof typeof switches)[]).map(key => (
        <label className="config-line" key={key}>{switches[key]}
          <input type="checkbox" checked={value[key]} onChange={() => change({ [key]: !value[key] })} />
        </label>
      ))}
      <p className="config-note">AMLL 提供增强时间轴，LRCLIB 提供同步歌词。时长容差用于排序。重新搜索会跳过已保存的直链，预览不写入文件。</p>
    </div>
  )
}
