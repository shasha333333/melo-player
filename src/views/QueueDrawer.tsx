import { SHORTCUTS, shortcutLabel } from '../config/shortcuts'
import { memo, useMemo, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'

import type { SongQueueState } from '../queue/songQueue'
import { matchEntry, toTokens } from '../queue/queueSearch'

interface QueueDrawerProps {
  readonly queue: SongQueueState
  readonly isOpen: boolean
  readonly controlsLocked: boolean
  readonly onSelectEntry: (index: number) => void
  readonly onRandomSelect: () => void
  readonly query: string | null // null = 搜索框隐藏
  readonly onQueryChange: (query: string | null) => void
}

export const QueueDrawer = memo(function QueueDrawer({
  queue,
  isOpen,
  controlsLocked,
  onSelectEntry,
  onRandomSelect,
  query,
  onQueryChange,
}: QueueDrawerProps) {
  const headingId = useId()
  const targetRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [picked, setPicked] = useState<{ query: string; position: number } | null>(null)

  const searching = query !== null
  const tokens = useMemo(() => toTokens(query ?? ''), [query])
  const visible = useMemo(() => {
    if (!isOpen) return []
    const empty = new Set<number>()
    return queue.entries.flatMap((entry, index) => {
      const highlights = tokens.length ? matchEntry(entry, tokens) : empty
      return highlights ? [{ entry, index, highlights }] : []
    })
  }, [isOpen, queue.entries, tokens])
  const fallback = tokens.length > 0 ? 0 : queue.currentIndex
  const active = Math.min(
    picked !== null && picked.query === query ? picked.position : fallback,
    visible.length - 1,
  )
  const scrollPosition = searching ? active : queue.currentIndex
  const canRandomSelect = queue.entries.length > 1

  useEffect(() => {
    if (isOpen) {
      targetRef.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [isOpen, scrollPosition, query, queue.currentIndex])

  useEffect(() => {
    if (isOpen && searching) {
      inputRef.current?.focus()
    }
  }, [isOpen, searching])

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (query === null || event.nativeEvent.isComposing) {
      return
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const step = event.key === 'ArrowUp' ? -1 : 1
      const position = Math.max(0, Math.min(active + step, visible.length - 1))
      setPicked({ query, position })
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const hit = visible[active]
      if (hit) {
        onSelectEntry(hit.index)
      }
    } else if (event.key === 'Escape') {
      event.preventDefault()
      onQueryChange(query === '' ? null : '')
    }
  }

  return (
    <aside
      className="control-panel queue-drawer"
      aria-label="播放队列"
      hidden={!isOpen}
      inert={controlsLocked}
    >
      <section className="panel-section" aria-labelledby={headingId}>
        <div className="queue-heading">
          <h2 id={headingId} className="panel-label queue-heading__label">
            QUEUE
          </h2>
          {query !== null && (
            <input
              ref={inputRef}
              type="search"
              className="queue-search"
              aria-label="搜索曲目"
              value={query}
              onChange={(event) => {
                onQueryChange(event.target.value)
              }}
              onKeyDown={handleSearchKeyDown}
            />
          )}
          <button
            type="button"
            className="queue-search-toggle"
            aria-label="搜索队列"
            aria-pressed={searching}
            title="搜索队列"
            onClick={() => {
              onQueryChange(searching ? null : '')
            }}
          >
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4" />
            </svg>
          </button>
          <button
            type="button"
            className="queue-random-toggle"
            aria-label="随机播放"
            aria-keyshortcuts={SHORTCUTS.randomTrack.join(' ')}
            title={`随机播放（${shortcutLabel('randomTrack')}）`}
            disabled={!canRandomSelect}
            onClick={onRandomSelect}
          >
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m16 3 4 4-4 4" />
              <path d="M4 7h2.5a5 5 0 0 1 4 2l3 4a5 5 0 0 0 4 2H20" />
              <path d="m16 13 4 4-4 4" />
              <path d="M4 17h2.5a5 5 0 0 0 3.1-1.1" />
              <path d="m14.9 8.1.6-.8A5 5 0 0 1 19.5 5H20" />
            </svg>
          </button>
        </div>
        <p className="queue-total">
          {tokens.length > 0 ? `${visible.length} / ` : '共 '}
          <span className="queue-count">{queue.entries.length}</span> 首
        </p>
        <ol className="queue-list" aria-label="播放队列曲目">
          {visible.map(({ entry, index, highlights }, position) => {
            const isCurrent = index === queue.currentIndex
            const isLoading = index === queue.loadingIndex
            const isActive = searching && position === active
            let offset = 0
            const title = highlights.size === 0 ? entry.title : Array.from(entry.title, (char) => {
              const at = offset
              offset += char.length
              return highlights.has(at) ? <mark key={at}>{char}</mark> : char
            })
            return (
              <li key={`${entry.fileName}-${index}`}>
                <button data-action="selectSong"
                  ref={position === scrollPosition ? targetRef : undefined}
                  type="button"
                  className={`queue-item${isCurrent ? ' queue-item--current' : ''}${isActive ? ' queue-item--active' : ''}`}
                  aria-current={isCurrent ? 'true' : undefined}
                  onMouseDown={(event) => {
                    event.preventDefault()
                  }}
                  onClick={() => {
                    onSelectEntry(index)
                  }}
                >
                  <span className="queue-item__title">{title}</span>
                  {isLoading && <span className="queue-item__status">载入中…</span>}
                </button>
              </li>
            )
          })}
        </ol>
        {visible.length === 0 && tokens.length > 0 && (
          <p className="queue-hint">没有匹配的曲目</p>
        )}
        {queue.notice !== null ? (
          <p className="queue-hint queue-hint--muted">{queue.notice}</p>
        ) : queue.origin === 'single' && queue.entries.length <= 1 ? (
          <p className="queue-hint queue-hint--muted">授权音乐文件夹后可显示整个目录。</p>
        ) : null}
        <p className="queue-hint">{shortcutLabel('previousTrack')} {shortcutLabel('nextTrack')} 切歌 · {shortcutLabel('search')} 搜索 · {shortcutLabel('randomTrack')} 随机 · {shortcutLabel('dismiss')} 收起</p>
      </section>
    </aside>
  )
})
