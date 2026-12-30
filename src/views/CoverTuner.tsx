import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { loadCoverFonts, paintCoverCard, type CoverCardInput } from '../export/coverCard'
import { COVER_LAYOUT_DEFAULTS, COVER_LAYOUT_FIELDS, type CoverLayout } from '../export/coverLayout'
import { coverToBlob } from '../media/coverBlob'
import type { CoverArtwork } from '../session/ports'

interface CoverTunerProps {
  readonly layout: CoverLayout
  readonly onChange: (layout: CoverLayout) => void
  readonly cover: CoverArtwork
  /** 播放时仅跟随内容和设置变化，暂停时还跟随进度。 */
  readonly contentKey: object
  readonly readCard: (layout: CoverLayout) => CoverCardInput | null
}

export const CoverTuner = memo(function CoverTuner({
  layout, onChange, contentKey, cover, readCard,
}: CoverTunerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const bitmapRef = useRef<Promise<ImageBitmap> | null>(null)
  const [visible, setVisible] = useState(typeof IntersectionObserver !== 'function')
  const [failed, setFailed] = useState(false)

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

  // 用同一张位图处理整次编辑。离开视口或换封面时连同解码中的请求一起释放。
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !visible) return
    return () => {
      void bitmapRef.current?.then((image) => image.close(), () => {})
      bitmapRef.current = null
      canvas.width = canvas.height = 1
    }
  }, [cover, visible])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!visible || !canvas) return
    let stale = false
    async function paint(target: HTMLCanvasElement) {
      const card = readCard(layout)
      if (!card || card.cover !== cover) return
      const decoding = bitmapRef.current ??= createImageBitmap(coverToBlob(cover))
      const [image] = await Promise.all([decoding, loadCoverFonts(card)])
      if (stale) return
      const pixels = target.clientWidth * Math.max(1, window.devicePixelRatio || 1)
      paintCoverCard(target, image, card, Math.max(360, pixels))
      setFailed(false)
    }
    const timer = window.setTimeout(() => {
      void paint(canvas).catch(() => {
        if (stale) return
        void bitmapRef.current?.then((image) => image.close(), () => {})
        bitmapRef.current = null
        setFailed(true)
      })
    }, 80)
    return () => {
      stale = true
      window.clearTimeout(timer)
    }
  }, [layout, contentKey, readCard, cover, visible])

  return (
    <div>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="封面预览"
        width={1}
        height={1}
        style={{ display: 'block', width: '100%', aspectRatio: '4 / 3', marginBottom: 8 }}
      />
      {failed && (
        <p className="panel-hint" role="alert">
          预览生成失败。
        </p>
      )}
      {COVER_LAYOUT_FIELDS.map(({ key, label, min, max }) => (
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
