import { useEffect, useRef, useState } from 'react'
import { config } from '../config/runtime'
import { searchCoverCandidates, type CoverCandidate } from '../media/searchCover'
import type { TrackInfo } from '../session/trackInfo'

interface Props {
  track: TrackInfo
  busy: boolean
  current: string | null
  onChoose: (url: string) => void
  onClose: () => void
}

// Check thumbnails before counting them. Leave the full-size download for confirmation.
async function previewAvailable(url: string, signal: AbortSignal) {
  const image = new Image()
  image.referrerPolicy = 'no-referrer'
  const stop = () => image.removeAttribute('src')
  signal.addEventListener('abort', stop, { once: true })
  const timeout = window.setTimeout(stop, 5000)
  try {
    image.src = url
    await image.decode()
    return !signal.aborted
  } catch {
    return false
  } finally {
    window.clearTimeout(timeout)
    signal.removeEventListener('abort', stop)
  }
}

export function CoverCandidates({ track, busy, current, onChoose, onClose }: Props) {
  const [items, setItems] = useState<CoverCandidate[]>([])
  const [index, setIndex] = useState(0)
  const [searching, setSearching] = useState(true)
  const [failed, setFailed] = useState(false)
  const rail = useRef<HTMLDivElement>(null)
  const dragStart = useRef<number | null>(null)
  const selected = items[index]
  const visible = !!selected

  useEffect(() => {
    const element = rail.current
    if (!element || !visible || busy) return
    let travel = 0
    let last = 0
    function wheel(event: WheelEvent) {
      if (!element || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
          Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      const direction = Math.sign(event.deltaY)
      const width = element.clientWidth
      const page = Math.round(element.scrollLeft / width) + direction
      if (!width || page < 0 || page >= element.childElementCount) return
      event.preventDefault()
      if (event.timeStamp - last > 180 || direction * travel < 0) travel = 0
      last = event.timeStamp
      travel += event.deltaMode ? direction * 60 : event.deltaY
      if (Math.abs(travel) < 60) return
      travel = 0
      element.scrollTo({ left: page * width, behavior: 'smooth' })
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [visible, busy])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const limit = config.coverSearch.limit
    async function collect() {
      let count = 0
      try {
        for await (const item of searchCoverCandidates(track, signal)) {
          if (signal.aborted) return
          if (!await previewAvailable(item.preview, signal)) continue
          if (signal.aborted) return
          setItems(previous => [...previous, item])
          if (++count >= limit) break
        }
      } catch {
        if (!signal.aborted) setFailed(true)
      } finally {
        if (!signal.aborted) setSearching(false)
      }
    }
    void collect()
    return () => controller.abort()
  }, [track])

  function move(step: number) {
    const element = rail.current
    if (!element || busy) return
    const next = Math.max(0, Math.min(items.length - 1, index + step))
    element.scrollTo({ left: next * element.clientWidth, behavior: 'smooth' })
  }

  return (
    <div className="cover-picker" role="group" aria-label="候选封面">
      <div className="cover-picker-header">
        <span role="status">{searching ? '正在搜索…' : '候选封面'}
          {selected && `　${index + 1} / ${items.length}`}
        </span>
        <button type="button" data-action="closeCovers" aria-label="关闭封面候选"
          disabled={busy} onClick={onClose}>×</button>
      </div>
      {selected ? (
        <>
          <div className="cover-picker-rail" ref={rail} tabIndex={0}
            aria-label="左右滑动浏览封面" inert={busy}
            onPointerDown={event => {
              if (event.pointerType !== 'mouse' || event.button !== 0) return
              dragStart.current = event.clientX
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onLostPointerCapture={() => { dragStart.current = null }}
            onPointerUp={event => {
              if (dragStart.current === null) return
              const delta = dragStart.current - event.clientX
              dragStart.current = null
              if (Math.abs(delta) > 24) move(Math.sign(delta))
            }}
            onKeyDown={event => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
              event.preventDefault()
              move(event.key === 'ArrowLeft' ? -1 : 1)
            }}
            onScroll={event => {
              const { scrollLeft, clientWidth } = event.currentTarget
              if (clientWidth) setIndex(Math.max(0, Math.min(items.length - 1, Math.round(scrollLeft / clientWidth))))
            }}>
            {items.map(item => (
              <img key={item.url} src={item.preview} alt={item.album + ' 封面'}
                referrerPolicy="no-referrer" draggable={false} />
            ))}
          </div>
          <div className="cover-picker-caption">
            <strong title={selected.album}>{selected.album}</strong>
            {selected.artist && <span title={selected.artist}>{selected.artist}</span>}
          </div>
          <div className="cover-picker-actions">
            <button type="button" className="panel-btn" data-action="previousCover"
              aria-label="上一张候选封面" disabled={busy || index === 0} onClick={() => move(-1)}>‹</button>
            <button type="button" className="panel-btn" data-action="chooseCover"
              disabled={busy} onClick={() => onChoose(selected.url)}>
              {busy ? '正在导入…' : selected.url === current ? '重新加载当前封面' : '使用这张封面'}
            </button>
            <button type="button" className="panel-btn" data-action="nextCover"
              aria-label="下一张候选封面" disabled={busy || index === items.length - 1} onClick={() => move(1)}>›</button>
          </div>
        </>
      ) : !searching && (
        <p className="panel-hint">{failed ? '搜索失败，请检查网络后重试。' :
          '未找到可预览的封面，请检查歌曲信息或调整搜索条件。'}</p>
      )}
    </div>
  )
}
