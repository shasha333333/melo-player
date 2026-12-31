import { memo, useEffect, useId, useRef, type ChangeEvent } from 'react'

import type { LyricTools, MeloPlayerSession } from '../session/MeloPlayerSession'
import { hasInlineTiming } from '../lyrics/inlineStamps'
import type { LyricsState } from '../lyrics/lyrics'
import { SettingsSection } from './SettingsSection'

export interface LyricControls {
  readonly lyricTools: LyricTools
  readonly onChooseLyric: MeloPlayerSession['chooseLyric']
  readonly onSetLyricOffset: MeloPlayerSession['setLyricOffset']
  readonly songDuration: number
}

function timeLabel(seconds: number) {
  const rounded = Math.round(seconds)
  return Math.floor(rounded / 60) + ':' + String(rounded % 60).padStart(2, '0')
}

function milliseconds(value: number) {
  return (value > 0 ? '+' : '') + value + ' ms'
}

interface LyricsEditorProps extends LyricControls {
  readonly lyrics: LyricsState
  readonly lyricsError: string | null
  readonly onSearchLyrics: (mode: 'refresh' | 'enhanced') => Promise<void>
  readonly onApplyLyricsText: (rawText: string) => void
  readonly onReplaceLyricsFile: (file: File) => void
  readonly onClearLyricsError: () => void
}

function lyricsStatusMessage(lyrics: LyricsState): string {
  switch (lyrics.kind) {
    case 'missing':
      return '暂无歌词，可粘贴或上传 LRC。'
    case 'unsynced':
      return '歌词未同步。加入 [mm:ss.xx] 时间戳后重新解析即可显示。'
    case 'timed':
      return hasInlineTiming(lyrics) ? `增强 LRC · ${lyrics.lines.length} 行歌词`
        : `已同步 · ${lyrics.lines.length} 行歌词`
  }
}

export const LyricsEditor = memo(function LyricsEditor({
  lyrics,
  lyricsError,
  lyricTools, onChooseLyric, onSetLyricOffset, songDuration, onSearchLyrics,
  onApplyLyricsText,
  onReplaceLyricsFile,
  onClearLyricsError,
}: LyricsEditorProps) {
  const { searching, results, preview, offsetMs, source, hasLink } = lyricTools
  const textareaId = useId()
  const summary = lyrics.kind === 'timed' ? `${lyrics.lines.length} 行` : lyrics.kind === 'missing' ? '缺失' : '未同步'
  const statusId = useId()
  const errorId = useId()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const committedRawText = lyrics.kind === 'missing' ? '' : lyrics.rawText

  const previousText = useRef(committedRawText)
  useEffect(() => {
    if (textareaRef.current !== null) {
      const input = textareaRef.current
      if (input.value === previousText.current || /^https?:\/\/\S+$/i.test(input.value.trim())) {
        input.value = committedRawText
      }
      previousText.current = committedRawText
    }
  }, [committedRawText, lyrics])

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file !== undefined) {
      onReplaceLyricsFile(file)
    }
  }

  return (
    <SettingsSection name="lyrics" title="歌词" summary={summary} error={lyricsError}>
      <p id={statusId} className="panel-hint lyrics-status" role="status">
        {searching === 'enhanced' ? '正在查找 AMLL 逐字歌词…'
          : searching ? '正在查找同步歌词…' : preview ? '预览中 · ' + preview.title
            : [source, lyricsStatusMessage(lyrics)].filter(Boolean).join(' · ')}
      </p>
      <div className="lyrics-actions">
        <button data-action="searchLyrics" className="panel-btn" type="button"
          disabled={searching === 'refresh'} onClick={() => void onSearchLyrics('refresh')}>重新搜索</button>
        <button data-action="enhancedLyrics" className="panel-btn" type="button"
          disabled={searching === 'enhanced'} onClick={() => void onSearchLyrics('enhanced')}>查找增强歌词</button>
      </div>
      {(searching || results.length > 0) && (
        <div className="lyric-results">
          <div className="lyric-result-head">
            <span>{searching ? '正在查询' : '候选歌词 · ' + results.length}</span>
            <button type="button" data-action="cancelLyrics" className="panel-btn"
              onClick={() => onChooseLyric('cancel')}>{searching ? '取消搜索' : '取消'}</button>
          </div>
          {!!results.length && <p className="panel-hint">播放时可试听同步效果，应用后才会替换当前歌词。</p>}
          <div className="lyric-result-list">
            {results.map(item => {
              const difference = item.duration === undefined ? null : item.duration - songDuration
              const active = preview === item
              return (
                <div key={item.url} className="lyric-result" data-preview={active}>
                  <strong>{item.title}</strong>
                  <div>{[item.artist, item.album].filter(Boolean).join(' · ')}</div>
                  <small>{[item.source, item.enhanced ? '增强 LRC' : '逐行 LRC', item.script].filter(Boolean).join(' · ')}</small>
                  <div>{item.duration !== undefined && difference !== null
                    ? timeLabel(item.duration) + ' · 时长差 ' + (difference > 0 ? '+' : '') + difference.toFixed(1) + ' 秒'
                    : item.lyrics.lines.length + ' 行 · 时长未知'}</div>
                  <div className="lyrics-actions">
                    <button type="button" className="panel-btn" data-action="previewLyrics" aria-pressed={active}
                      onClick={() => onChooseLyric('preview', item)}>{active ? '退出预览' : '预览'}</button>
                    <button type="button" className="panel-btn" data-action="chooseLyrics"
                      onClick={() => onChooseLyric('apply', item)}>应用</button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
      <div className="lyric-offset">
        <div className="slider-meta">
          <label htmlFor={textareaId + '-offset'}>整首歌词偏移</label>
          <span>{milliseconds(offsetMs)}</span>
        </div>
        <input type="range" className="range-input" id={textareaId + '-offset'} min={-10000} max={10000}
          step={50} value={offsetMs} onChange={event => onSetLyricOffset(event.target.valueAsNumber)} />
        <div className="lyric-nudges">
          {([[-500, 'lyricsEarlyBig'], [-50, 'lyricsEarly'], [0, 'lyricsSync'], [50, 'lyricsLate'], [500, 'lyricsLateBig']] as const)
            .map(([step, action]) => (
              <button type="button" className="panel-btn" key={action} data-action={action}
                title={step ? milliseconds(step) : '恢复同步'}
                onClick={() => onSetLyricOffset(step ? offsetMs + step : 0)}>
                {step ? (step > 0 ? '+' : '') + step : '归零'}
              </button>
            ))}
        </div>
        <p className="panel-hint">负值提前，正值延后。仅影响当前歌曲。</p>
      </div>
      <div className="lyrics-actions">
        <button type="button" className="panel-btn" data-action="restoreLyrics"
          title="恢复打开歌曲时的本地歌词，并清除记住的直链"
          onClick={() => onChooseLyric('restore')}>恢复原歌词</button>
        <button type="button" className="panel-btn" data-action="forgetLyrics" disabled={!hasLink}
          title="清除直链，保留当前显示的歌词" onClick={() => onChooseLyric('forget')}>清除直链</button>
      </div>
      <label className="lyrics-field-label" htmlFor={textareaId}>
        歌词原文
      </label>
      <textarea
        ref={textareaRef}
        id={textareaId}
        className="lyrics-editor"
        rows={7}
        defaultValue={committedRawText}
        spellCheck={false}
        placeholder="输入或粘贴歌词，例如 [00:01.00]第一句歌词"
        aria-describedby={lyricsError === null ? statusId : errorId}
        onChange={() => {
          if (lyricsError !== null) {
            onClearLyricsError()
          }
        }}
      />
      <div className="lyrics-actions">
        <button data-action="applyLyrics"
          className="panel-btn"
          type="button"
          onClick={() => {
            onApplyLyricsText(textareaRef.current?.value ?? '')
          }}
        >
          重新解析并应用
        </button>
        <button data-action="fileLyrics" className="panel-btn" type="button" onClick={() => fileInputRef.current?.click()}>
          上传歌词文件
        </button>
        <input
          ref={fileInputRef}
          className="visually-hidden lyrics-file-input"
          type="file"
          accept=".lrc,.txt,text/plain"
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleFileChange}
        />
      </div>
      <p className="panel-hint panel-hint--muted lyrics-format-hint">
        支持 .lrc 和 .txt。也可粘贴 LRC 直链后点「重新解析并应用」。仅保存直链。
      </p>
      {lyricsError !== null && (
        <p id={errorId} className="panel-hint lyrics-error" role="alert">
          {lyricsError}
        </p>
      )}
    </SettingsSection>
  )
})
