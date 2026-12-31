import { useLayoutEffect, type RefObject } from 'react'
import type { Preferences } from '../atmosphere/preferences'

// Start at the chosen type size. Only search for a smaller size when the
// browser actually wraps beyond the space available in this spread.
function fit(element: HTMLElement, fits: () => boolean, minimum: number) {
  element.style.removeProperty('--fit')
  if (fits()) return
  let low = minimum
  let high = 1
  for (let i = 0; i < 6; i++) {
    const scale = (low + high) / 2
    element.style.setProperty('--fit', String(scale))
    if (fits()) low = scale
    else high = scale
  }
  element.style.setProperty('--fit', String(low))
}

export function useStageTypesetting(
  stageRef: RefObject<HTMLElement | null>,
  arrangement: Preferences['arrangement'],
  title: string,
  active: string | null | undefined,
  previous: string | null | undefined,
  mix: Preferences,
) {
  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage || !['reverse', 'gallery', 'masthead', 'footer'].includes(arrangement)) return
    const slot = stage.querySelector<HTMLElement>('.lyric-slot')
    const line = slot?.querySelector<HTMLElement>('.lyric-active')
    const prev = slot?.querySelector<HTMLElement>('.lyric-prev')
    if (!slot || !line || !prev) return

    function measure() {
      if (!slot || !line || !prev || !slot.clientHeight) return
      const gap = prev.offsetHeight ? parseFloat(getComputedStyle(slot).rowGap) : 0
      const available = slot.clientHeight - prev.offsetHeight - gap
      fit(line, () => line.offsetHeight <= available && line.scrollWidth <= slot.clientWidth + 1, 0.25)
    }

    // The slot has a fixed height. Observing it instead of the fitted line
    // prevents size feedback while the playback clock updates the glyphs.
    const observer = new ResizeObserver(measure)
    observer.observe(slot)
    observer.observe(prev)
    document.fonts.addEventListener('loadingdone', measure)
    measure()
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', measure)
      line.style.removeProperty('--fit')
    }
  }, [stageRef, arrangement, active, previous, mix])

  useLayoutEffect(() => {
    if (arrangement !== 'masthead') return
    const heading = stageRef.current?.querySelector<HTMLElement>('.track-title')
    if (!heading) return
    const measure = () => {
      heading.style.webkitLineClamp = 'unset'
      fit(heading, () => heading.scrollHeight <= 2 * parseFloat(getComputedStyle(heading).lineHeight) + 1, 0.36)
      heading.style.removeProperty('-webkit-line-clamp')
    }
    let width = 0
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === width) return
      width = entry.contentRect.width
      measure()
    })
    observer.observe(heading)
    document.fonts.addEventListener('loadingdone', measure)
    measure()
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', measure)
      heading.style.removeProperty('--fit')
    }
  }, [stageRef, arrangement, title])
}
