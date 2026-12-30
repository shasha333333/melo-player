import { memo, useLayoutEffect, useRef, useState } from 'react'
import type { CoverArtwork } from '../session/ports'
import { coverToBlob } from '../media/coverBlob'

interface PosterArtworkProps {
  cover: CoverArtwork | null
  title: string
}

/** Keep each decoded cover URL alive for its displayed lifetime, including when paused. */
export const PosterArtwork = memo(function PosterArtwork({ cover, title }: PosterArtworkProps) {
  const imageRef = useRef<HTMLImageElement>(null)
  const [failed, setFailed] = useState<CoverArtwork | null>(null)

  useLayoutEffect(() => {
    const image = imageRef.current
    if (!image || !cover || failed === cover) return
    const url = URL.createObjectURL(coverToBlob(cover))
    image.src = url
    return () => {
      // Release the previous image before a new scene can sample its pixels.
      image.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [cover, failed])

  if (!cover || failed === cover) return <CoverPlaceholder />
  return (
    <img
      ref={imageRef}
      className="cover-image"
      alt={`${title} 的封面`}
      draggable={false}
      onError={(event) => {
        if (event.currentTarget.getAttribute('src')) setFailed(cover)
      }}
    />
  )
})

function CoverPlaceholder() {
  return (
    <div className="cover-placeholder" role="img" aria-label="暂无封面">
      <svg className="cover-placeholder__art" viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="43" fill="none" stroke="currentColor" strokeWidth="1" />
        <circle
          cx="60"
          cy="60"
          r="30"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="2 6"
        />
        <circle cx="60" cy="60" r="15" fill="none" stroke="currentColor" strokeWidth="1" />
        <circle cx="60" cy="60" r="3.5" fill="currentColor" />
      </svg>
      <span className="cover-placeholder__caption">暂无封面</span>
    </div>
  )
}
