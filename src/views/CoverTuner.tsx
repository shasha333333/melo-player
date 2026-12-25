import { useEffect, useRef, useState } from 'react'

import { COVER_LAYOUT_DEFAULTS, COVER_LAYOUT_FIELDS, type CoverLayout } from '../export/coverLayout'

interface CoverTunerProps {
  readonly layout: CoverLayout
  readonly onChange: (layout: CoverLayout) => void
  /** 歌名、封面、主题等内容变化时改变，用来触发重绘 */
  readonly contentKey: string
  readonly render: (layout: CoverLayout) => Promise<Blob | null>
}

export function CoverTuner({ layout, onChange, contentKey, render }: CoverTunerProps) {
  const imageRef = useRef<HTMLImageElement>(null)
  const renderRef = useRef(render)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    renderRef.current = render
  }, [render])

  useEffect(() => {
    let stale = false
    let url: string | null = null
    const timer = setTimeout(() => {
      renderRef.current(layout).then(
        (blob) => {
          if (stale || blob === null || imageRef.current === null) {
            return
          }
          url = URL.createObjectURL(blob)
          const previous = imageRef.current.src
          imageRef.current.src = url
          if (previous.startsWith('blob:')) {
            URL.revokeObjectURL(previous)
          }
          setFailed(false)
        },
        () => {
          if (!stale) {
            setFailed(true)
          }
        },
      )
    }, 80)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [layout, contentKey])

  return (
    <div>
      <img
        ref={imageRef}
        alt="封面预览"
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
}
