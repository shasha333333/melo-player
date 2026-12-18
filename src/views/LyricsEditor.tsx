import { useEffect, useId, useRef, type ChangeEvent } from 'react'

import type { LyricsState } from '../lyrics/lyrics'

interface LyricsEditorProps {
  readonly lyrics: LyricsState
  readonly lyricsVersion: number
  readonly lyricsError: string | null
  readonly onApplyLyricsText: (rawText: string) => void
  readonly onReplaceLyricsFile: (file: File) => void
  readonly onClearLyricsError: () => void
}

function lyricsStatusMessage(lyrics: LyricsState): string {
  switch (lyrics.kind) {
    case 'missing':
      return '歌词缺失：未检测到可显示的歌词。请在下方编辑或粘贴歌词，或上传 .lrc / 纯文本歌词文件补充。'
    case 'unsynced':
      return '未同步：当前歌词是纯文本，不会驱动舞台显示。加入 [mm:ss.xx] 时间戳并重新解析后可恢复同步。'
    case 'timed':
      return `已同步：共 ${lyrics.lines.length} 行歌词，活动行会随播放位置更新。`
  }
}

export function LyricsEditor({
  lyrics,
  lyricsVersion,
  lyricsError,
  onApplyLyricsText,
  onReplaceLyricsFile,
  onClearLyricsError,
}: LyricsEditorProps) {
  const textareaId = useId()
  const headingId = useId()
  const statusId = useId()
  const errorId = useId()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const committedRawText = lyrics.kind === 'missing' ? '' : lyrics.rawText

  useEffect(() => {
    if (textareaRef.current !== null) {
      textareaRef.current.value = committedRawText
    }
  }, [committedRawText, lyricsVersion])

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file !== undefined) {
      onReplaceLyricsFile(file)
    }
  }

  return (
    <section className="panel-section" aria-labelledby={headingId}>
      <h2 id={headingId} className="panel-label">
        歌词
      </h2>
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
        aria-describedby={lyricsError === null ? undefined : errorId}
        onChange={() => {
          if (lyricsError !== null) {
            onClearLyricsError()
          }
        }}
      />
      <div className="lyrics-actions">
        <button
          className="panel-btn"
          type="button"
          onClick={() => {
            onApplyLyricsText(textareaRef.current?.value ?? '')
          }}
        >
          重新解析并应用
        </button>
        <button className="panel-btn" type="button" onClick={() => fileInputRef.current?.click()}>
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
        可上传 .lrc 或纯文本文件；纯文本歌词会标为「未同步」，不会出现在舞台上。
      </p>
      {lyricsError !== null && (
        <p id={errorId} className="panel-hint lyrics-error" role="alert">
          {lyricsError}
        </p>
      )}
    </section>
  )
}
