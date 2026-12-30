import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import type { CoverCardInput } from '../export/coverCard'
import { formatTimecode } from './formatTimecode'
import {
  CAPTIONS, COVER_LAYOUT_DEFAULTS, COVER_LAYOUT_FIELDS, DESIGNS, PAPERS, SOURCES, TYPEFACES,
  needsArtwork, usesScene, type CoverLayout,
} from '../export/coverLayout'
import { coverToBlob } from '../media/coverBlob'
import type { CoverArtwork } from '../session/ports'

interface CoverTunerProps {
  readonly layout: CoverLayout
  readonly onChange: (layout: CoverLayout) => void
  readonly cover: CoverArtwork | null
  readonly sceneKey: object | null
  readonly sceneMissing: boolean
  readonly lyric: string | null
  readonly pinnedAt: number | null
  readonly onTogglePin: () => void
  /** 播放时仅跟随内容和设置变化，暂停时还跟随进度。 */
  readonly contentKey: object
  readonly readCard: (layout: CoverLayout) => CoverCardInput | null
}

export const CoverTuner = memo(function CoverTuner({
  layout, onChange, contentKey, cover, readCard, sceneKey, sceneMissing, lyric, pinnedAt, onTogglePin,
}: CoverTunerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const bitmapRef = useRef<Promise<ImageBitmap> | null>(null)
  const [visible, setVisible] = useState(typeof IntersectionObserver !== 'function')
  const [failed, setFailed] = useState(false)
  const [previewHost, setPreviewHost] = useState<HTMLElement | null>(null)
  const largeRef = useRef<HTMLCanvasElement>(null)
  const [ratio, setRatio] = useState(1)
  const [largeWidth, setLargeWidth] = useState(0)
  const missing = sceneMissing || (needsArtwork(layout) && !cover)
  if (missing && previewHost) setPreviewHost(null)
  const expanded = !!previewHost
  const active = visible || expanded
  const classic = layout.design === 'classic'
  const still = layout.design === 'still'

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || typeof IntersectionObserver !== 'function') return
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { root: canvas.closest('.control-panel'), rootMargin: '96px' },
    )
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  function togglePreview() {
    setPreviewHost(previewHost ? null : canvasRef.current?.closest<HTMLElement>('.ui-control-anchor') ?? null)
  }

  useEffect(() => {
    if (!previewHost) return
    const section = canvasRef.current?.closest('details')
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault()
        setPreviewHost(null)
      }
    }
    function onFold() {
      if (!section?.open) setPreviewHost(null)
    }
    window.addEventListener('keydown', onKey)
    section?.addEventListener('toggle', onFold)
    return () => {
      window.removeEventListener('keydown', onKey)
      section?.removeEventListener('toggle', onFold)
    }
  }, [previewHost])

  useLayoutEffect(() => {
    const large = largeRef.current
    if (!large) return
    const observer = new ResizeObserver(() => setLargeWidth(large.clientWidth))
    observer.observe(large)
    return () => observer.disconnect()
  }, [expanded])

  // The dock stays live even when scrolling the thumbnail out of the drawer.
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !active) return
    return () => {
      void bitmapRef.current?.then((image) => image.close(), () => {})
      bitmapRef.current = null
      canvas.width = canvas.height = 1
    }
  }, [cover, active])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!active || !canvas || missing) return
    const large = largeRef.current
    const target = large ?? canvas
    let stale = false
    async function paint(thumbnail: HTMLCanvasElement) {
      const card = readCard(layout)
      if (!card || card.cover !== cover) throw new Error('素材尚未就绪')
      const { loadCoverFonts, paintCoverCard } = await import('../export/coverCard')
      if (stale) return
      const decoding = cover ? bitmapRef.current ??= createImageBitmap(coverToBlob(cover)) : null
      const [image] = await Promise.all([decoding, loadCoverFonts(card)])
      if (stale) return
      const pixels = target.clientWidth * Math.max(1, window.devicePixelRatio || 1)
      paintCoverCard(target, image, card, Math.max(360, pixels))
      if (large) {
        // Downsample the same frame, including any pinned lyrics, grain and atmosphere.
        thumbnail.width = Math.ceil(240 * Math.max(1, window.devicePixelRatio || 1) / 4) * 4
        thumbnail.height = thumbnail.width * 3 / 4
        thumbnail.getContext('2d')?.drawImage(large, 0, 0, thumbnail.width, thumbnail.height)
      }
      if (image) setRatio(image.width / image.height)
      setFailed(false)
    }
    const frame = window.requestAnimationFrame(() => {
      void paint(canvas).catch(() => {
        if (stale) return
        void bitmapRef.current?.then((image) => image.close(), () => {})
        bitmapRef.current = null
        setFailed(true)
      })
    })
    return () => {
      stale = true
      window.cancelAnimationFrame(frame)
    }
  }, [layout, contentKey, readCard, cover, active, expanded, largeWidth, missing, sceneKey, lyric])

  function choice<K extends 'design' | 'source' | 'typeface' | 'caption' | 'paper'>(
    key: K, label: string, choices: Record<CoverLayout[K], string>,
  ) {
    const id = 'cover-' + key
    return (
      <div className="atmo-choice">
        <label htmlFor={id}>{label}</label>
        <select id={id} value={layout[key]}
          onChange={(event) => onChange({ ...layout, [key]: event.currentTarget.value })}>
          {Object.entries<string>(choices).map(([value, name]) => (
            <option key={value} value={value}>{name}</option>
          ))}
        </select>
      </div>
    )
  }

  const targetRatio = still ? 16 / 9 : layout.design === 'poster' ? 4 / 3 : 1
  const fields = COVER_LAYOUT_FIELDS.filter(({ key }) => {
    if (key === 'focusX') return !!cover && ratio > targetRatio
    if (key === 'focusY') return !!cover && ratio < targetRatio
    if (key === 'titleSize') return true
    if (key === 'subtitleSize') return layout.caption !== 'none'
    return classic
  })

  return (
    <div>
      {choice('design', '封面版式', DESIGNS)}
      {still && choice('source', '剧照来源', SOURCES)}
      {missing && (
        <p className="panel-hint">{sceneMissing
          ? '请开启背景或可视化，再固定氛围画面。'
          : '当前没有专辑图。可选「无图排印」，或为歌词剧照选择氛围定格。'}</p>
      )}
      <button
        type="button"
        className="cover-thumbnail"
        hidden={missing}
        aria-label={expanded ? '收起大图' : '打开大图'}
        aria-expanded={expanded}
        onDoubleClick={togglePreview}
        onClick={(event) => { if (event.detail === 0) togglePreview() }}
        onKeyDown={(event) => { if (event.code === 'Space') event.stopPropagation() }}
      >
        <canvas ref={canvasRef} role="img" aria-label="封面预览" width={1} height={1} />
        <span>{expanded ? '双击收起大图' : '双击放大预览'}</span>
      </button>
      {expanded && createPortal(
        <div className="cover-zoom">
          <canvas ref={largeRef} width={1} height={1} role="img" aria-label="封面大图"
            onDoubleClick={() => setPreviewHost(null)} />
          <button type="button" className="panel-btn" aria-label="关闭封面大图"
            onClick={() => setPreviewHost(null)}>×</button>
        </div>,
        previewHost,
      )}
      {failed && !missing && (
        <p className="panel-hint" role="alert">
          预览暂不可用，请检查素材或重新选择版式。
        </p>
      )}
      {still && (
        <>
          {!missing && (
            <button type="button" className="panel-btn" onClick={onTogglePin}>
              {pinnedAt === null ? '固定当前画面' : '解除定格'}
            </button>
          )}
          {!missing && <p className="panel-hint" role="status">
            {pinnedAt !== null ? '已定格于 ' + formatTimecode(pinnedAt) + '，换歌或换图后解除。'
              : '播放时预览按句刷新。未定格时，导出或开录取当时的画面。'}
          </p>}
          {usesScene(layout) && <p className="panel-hint">保留背景和仪表，歌词与时间单独排版。</p>}
          <div className="mix-toggles">
            <label><input type="checkbox" checked={layout.showLyric}
              onChange={() => onChange({ ...layout, showLyric: !layout.showLyric })} />显示当前歌词</label>
            <label><input type="checkbox" checked={layout.showTime}
              onChange={() => onChange({ ...layout, showTime: !layout.showTime })} />时间与进度</label>
          </div>
        </>
      )}
      {choice('typeface', '封面字体', TYPEFACES)}
      {choice('caption', '封面小字', CAPTIONS)}
      {choice('paper', '封面配色', PAPERS)}
      <label className="toggle-row">
        <span>沿用光影与颗粒</span>
        <input type="checkbox" checked={layout.lighting}
          onChange={() => onChange({ ...layout, lighting: !layout.lighting })} />
      </label>
      {fields.map(({ key, label, min, max }) => (
        <div className="slider-row" key={key}>
          <div className="slider-meta">
            <label htmlFor={`cover-${key}`}>{label}</label>
            <span aria-hidden="true">{layout[key]}</span>
          </div>
          <input
            id={`cover-${key}`}
            className="range-input"
            type="range"
            min={min}
            max={max}
            value={layout[key]}
            onChange={(event) => {
              onChange({ ...layout, [key]: Number(event.currentTarget.value) })
            }}
          />
        </div>
      ))}
      <button
        className="panel-btn"
        type="button"
        onClick={() => {
          onChange(COVER_LAYOUT_DEFAULTS)
        }}
      >
        恢复默认版式
      </button>
    </div>
  )
})
