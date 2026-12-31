import { memo, useId, useLayoutEffect, useRef, useState } from 'react'
import { readCoverLink } from '../media/coverLink'
import { supportedCoverType } from '../media/coverFormats'
import type { CoverStorage } from '../session/songArtwork'
import type { TrackInfo } from '../session/trackInfo'
import { CoverCandidates } from './CoverCandidates'
import { SettingsSection } from './SettingsSection'

function clipboardLink(data: DataTransfer) {
  const plain = data.getData('text/plain').trim()
  if (/^https?:\/\/[^\s]+$/i.test(plain)) return plain
  // A copied image may carry a descriptive plain-text label and a separate URI.
  const urls = data.getData('text/uri-list').split(/\r?\n/).map((line) => line.trim())
    .filter((line) => /^https?:\/\/[^\s]+$/i.test(line))
  return urls.length === 1 ? urls[0] : null
}

export interface CoverEditorProps {
  readonly trackInfo: TrackInfo
  onBrowseCovers: () => void
  coverMissing: boolean
  coverColorUnavailable: boolean
  coverError: string | null
  coverLink: string | null
  coverStorage: CoverStorage
  onRetryCoverStorage: () => void
  onClearCoverError: () => void
  locked: boolean
  onReplaceCover: (file: File, link?: string, signal?: AbortSignal) => Promise<boolean>
  onRestoreCover: (signal?: AbortSignal) => Promise<void>
}

export const CoverEditor = memo(function CoverEditor({
  trackInfo, onBrowseCovers, coverMissing, coverColorUnavailable, coverError, coverLink, coverStorage, locked,
  onReplaceCover, onRestoreCover, onRetryCoverStorage, onClearCoverError,
}: CoverEditorProps) {
  const [browsing, setBrowsing] = useState<TrackInfo | null>(null)
  const [searchId, setSearchId] = useState(0)
  const [draft, edit] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, report] = useState<string | null>(null)
  const pending = useRef<AbortController | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const errorId = useId()
  const hintId = useId()
  const value = draft ?? coverLink ?? ''
  const error = problem ?? (busy ? null : coverError)
  const saving = coverStorage === 'saving' || coverStorage === 'clearing'
  const storageError = coverStorage === 'save-error' ? '图片已应用，本机保存失败。'
    : coverStorage === 'clear-error' ? '旧封面清除失败，重开歌曲时可能恢复。' : null
  const summary = saving ? '正在保存' : busy ? '正在导入' : storageError ? '本机存储失败'
    : coverMissing ? '无封面' : coverLink ? '直链已保存' : '已有封面'

  function cancel() {
    pending.current?.abort()
    pending.current = null
  }

  useLayoutEffect(() => {
    if (locked) {
      setBrowsing(null)
      cancel()
      setBusy(false)
    }
    return cancel
  }, [locked])

  function change(text: string | null) {
    cancel()
    setBusy(false)
    report(null)
    onClearCoverError()
    setBrowsing(null)
    edit(text)
  }

  // Downloads, local files and restoration share a single cancellation boundary.
  async function apply(source: File | string | null, candidate = false) {
    if (locked || (busy && typeof source === 'string' && source === value)) return
    cancel()
    onClearCoverError()
    const controller = new AbortController()
    pending.current = controller
    const { signal } = controller
    setBusy(true)
    report(null)
    if (!candidate) {
      setBrowsing(null)
      edit(typeof source === 'string' ? source : null)
    }
    try {
      if (typeof source === 'string') {
        const result = await readCoverLink(source, signal)
        if (signal.aborted) return
        if (!candidate) edit(result.url)
        const applied = await onReplaceCover(result.file, result.url, signal)
        if (candidate && applied && !signal.aborted) {
          edit(null)
          setBrowsing(null)
        }
      } else if (source) {
        await onReplaceCover(source, undefined, signal)
      } else {
        await onRestoreCover(signal)
      }
    } catch (error) {
      if (!signal.aborted) {
        report(error instanceof Error ? error.message : '封面导入失败，请重试。')
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }

  return (
    <SettingsSection
      name="cover" title="封面素材"
      summary={summary}
      error={error ?? storageError}
    >
      {coverMissing && <p className="panel-hint">未检测到内嵌封面，当前显示中性占位封面。</p>}
      {!coverMissing && coverColorUnavailable && (
        <p className="panel-hint">内嵌封面无法读取或取色，已使用内置配色。</p>
      )}
      <div className="preset-save-row" aria-busy={busy}>
        <input
          type="url"
          aria-label="封面图片直链"
          placeholder="粘贴图片直链即可导入"
          value={value}
          disabled={locked}
          aria-describedby={error ? errorId : hintId}
          aria-invalid={problem !== null}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => change(event.currentTarget.value)}
          onPaste={(event) => {
            const clipboard = event.clipboardData
            const pasted = clipboardLink(clipboard)
            if (pasted) {
              event.preventDefault()
              void apply(pasted)
              return
            }
            const image = Array.from(clipboard.files).find((file) => supportedCoverType(file.type))
            if (image) {
              event.preventDefault()
              void apply(image)
            }
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.repeat) return
            if (event.key === 'Escape' && (busy || draft !== null || problem)) {
              event.preventDefault()
              change(null)
              return
            }
            if (event.key !== 'Enter') return
            event.preventDefault()
            if (!busy) void apply(value)
          }}
        />
        <button data-action="importCover"
          className="panel-btn"
          type="button"
          disabled={locked || busy || !value.trim()}
          onClick={() => void apply(value)}
        >
          {busy && !saving ? '正在导入…' : '导入封面'}
        </button>
      </div>
      <div className="cover-actions">
        <button data-action="localCover" className="panel-btn" type="button" disabled={locked} onClick={() => fileInput.current?.click()}>
          选择本地图片
        </button>
        <button data-action="searchCover" className="panel-btn" type="button"
          disabled={locked || busy || saving} onClick={() => {
            onBrowseCovers()
            report(null)
            onClearCoverError()
            setSearchId(id => id + 1)
            setBrowsing(trackInfo)
          }}>
          重新搜索
        </button>
        <input
          ref={fileInput}
          className="visually-hidden"
          type="file"
          accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
          tabIndex={-1}
          aria-hidden="true"
          disabled={locked}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (!file) return
            void apply(file)
          }}
        />
      </div>
      {browsing === trackInfo && !locked && (
        <CoverCandidates key={searchId} track={trackInfo} current={coverLink}
          busy={busy} onChoose={url => void apply(url, true)} onClose={() => setBrowsing(null)} />
      )}
      <p id={hintId} className="panel-hint panel-hint--muted">
        直链需允许跨域，限 10 MB，仅保存直链，重开时联网取图。选择或粘贴的图片保存在本机。
      </p>
      {(coverStorage || coverLink) && (
        <div className="cover-memory-status">
          {storageError ? (
            <>
              <span role="alert">{storageError}</span>
              <button data-action="retryCover" type="button" disabled={locked || busy} onClick={onRetryCoverStorage}>
                {coverStorage === 'save-error' ? '重试保存' : '重试清除'}
              </button>
            </>
          ) : (
            <span role="status">
              {coverStorage === 'clearing' ? '正在清除封面…'
                : saving ? '正在保存到本机…' : coverLink ? '仅直链已存到本机' : '图片已存到本机'}
            </span>
          )}
          {(coverLink || coverStorage === 'saved' || coverStorage === 'save-error') && (
            <button data-action="restoreCover" type="button" disabled={locked} onClick={() => void apply(null)}>恢复原封面</button>
          )}
        </div>
      )}
      {error && <p id={errorId} className="panel-hint" role="alert">{error}</p>}
    </SettingsSection>
  )
})
