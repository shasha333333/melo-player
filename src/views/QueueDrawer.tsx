import { useEffect, useId, useRef } from 'react'

import type { SongQueueState } from '../queue/songQueue'

interface QueueDrawerProps {
  readonly queue: SongQueueState
  readonly isOpen: boolean
  readonly controlsLocked: boolean
  readonly onSelectEntry: (index: number) => void
}

export function QueueDrawer({ queue, isOpen, controlsLocked, onSelectEntry }: QueueDrawerProps) {
  const headingId = useId()
  const currentItemRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!isOpen) {
      return
    }
    currentItemRef.current?.scrollIntoView({ block: 'nearest' })
  }, [isOpen, queue.currentIndex])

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
          <span className="queue-count">{queue.entries.length}</span>
        </div>
        <ol className="queue-list" aria-label="播放队列曲目">
          {queue.entries.map((entry, index) => {
            const isCurrent = index === queue.currentIndex
            const isLoading = index === queue.loadingIndex
            return (
              <li key={`${entry.fileName}-${index}`}>
                <button
                  ref={isCurrent ? currentItemRef : undefined}
                  type="button"
                  className={`queue-item${isCurrent ? ' queue-item--current' : ''}`}
                  aria-current={isCurrent ? 'true' : undefined}
                  onClick={() => {
                    onSelectEntry(index)
                  }}
                >
                  <span className="queue-item__title">{entry.title}</span>
                  {isLoading && <span className="queue-item__status">载入中…</span>}
                </button>
              </li>
            )
          })}
        </ol>
        {queue.notice !== null ? (
          <p className="queue-hint queue-hint--muted">{queue.notice}</p>
        ) : queue.origin === 'single' && queue.entries.length <= 1 ? (
          <p className="queue-hint queue-hint--muted">授权音乐文件夹后可显示整个目录。</p>
        ) : null}
        <p className="queue-hint">↑ ↓ 切歌 · Esc 收起</p>
      </section>
    </aside>
  )
}
