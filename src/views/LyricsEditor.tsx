import { memo, useEffect, useId, useRef, type ChangeEvent } from 'react'

import type { LyricsState } from '../lyrics/lyrics'
import { SettingsSection } from './SettingsSection'

interface LyricsEditorProps {
  readonly lyrics: LyricsState
  readonly lyricsError: string | null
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
      return `已同步 · ${lyrics.lines.length} 行歌词`
  }
}

export const LyricsEditor = memo(function LyricsEditor({
  lyrics,
  lyricsError,
  onApplyLyricsText,
  onReplaceLyricsFile,
  onClearLyricsError,
}: LyricsEditorProps) {
  const textareaId = useId()
  const summary = lyrics.kind === 'timed' ? `${lyrics.lines.length} 行` : lyrics.kind === 'missing' ? '缺失' : '未同步'
  const statusId = useId()
  const errorId = useId()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const committedRawText = lyrics.kind === 'missing' ? '' : lyrics.rawText

  useEffect(() => {
    if (textareaRef.current !== null) {
      textareaRef.current.value = committedRawText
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
        {lyricsStatusMessage(lyrics)}
      </p>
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
        支持 .lrc 和 .txt，舞台只显示带时间戳的歌词。
      </p>
      {lyricsError !== null && (
        <p id={errorId} className="panel-hint lyrics-error" role="alert">
          {lyricsError}
        </p>
      )}
    </SettingsSection>
  )
})
