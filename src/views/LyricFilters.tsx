import {
  defaultFilter, filterLabels, languageModes, setDisplayFilter, useDisplayFilter,
} from '../lyrics/displayFilter'
import { SettingsSection } from './SettingsSection'

export function LyricFilters() {
  const filter = useDisplayFilter()
  return (
    <SettingsSection name="lyric-filter" title="内容过滤" summary={languageModes[filter.language]}
      onReset={() => setDisplayFilter(defaultFilter)}
      resetDisabled={JSON.stringify(filter) === JSON.stringify(defaultFilter)}>
      <label className="atmo-choice">双语歌词
        <select value={filter.language} onChange={event =>
          setDisplayFilter({ language: event.target.value as keyof typeof languageModes })}>
          {Object.entries(languageModes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <p className="panel-hint">同一时间戳的第二行作为译文，缺少译文时显示原文。</p>
      {(Object.keys(filterLabels) as (keyof typeof filterLabels)[]).map(key => (
        <label className="toggle-row" key={key}>{filterLabels[key]}
          <input type="checkbox" checked={filter[key]} onChange={() => setDisplayFilter({ [key]: !filter[key] })} />
        </label>
      ))}
      <label className="lyrics-field-label">隐藏包含以下关键词的行
        <input className="track-info-input" placeholder="多个关键词用逗号分隔"
          value={filter.keywords} maxLength={500}
          onChange={event => setDisplayFilter({ keywords: event.currentTarget.value })} />
      </label>
      <p className="panel-hint">对所有歌曲生效，只改变显示，保留原文。</p>
    </SettingsSection>
  )
}
