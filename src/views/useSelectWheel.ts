import { useEffect, useRef } from 'react'

export function useSelectWheel() {
  const panelRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    let previous: HTMLSelectElement | null = null
    let distance = 0
    let lastTime = 0

    function onWheel(event: WheelEvent) {
      if (event.defaultPrevented || !event.cancelable || event.ctrlKey || event.metaKey ||
          event.shiftKey || event.altKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return

      const target = event.target
      const select = target instanceof HTMLSelectElement ? target
        : target instanceof Element ? target.closest('.settings-selector')?.querySelector<HTMLSelectElement>(':scope > select') : null
      if (!select || select.multiple || select.matches(':disabled') || select.closest('[inert]')
          || (CSS.supports('selector(select:open)') && select.matches(':open'))) return

      // Keep the pointer over the same field, including at the ends of its option list.
      event.preventDefault()
      const direction = Math.sign(event.deltaY)
      if (select !== previous || event.timeStamp - lastTime > 180 || distance * direction < 0) {
        distance = 0
      }
      previous = select
      lastTime = event.timeStamp
      // Accumulate small trackpad deltas, but move at most one option per wheel event.
      distance += event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : direction * 40
      if (Math.abs(distance) < 40) return
      distance = 0

      const options = select.options
      // A disabled status label (e.g. a modified preset) isn't a wheel position.
      const anchor = select.dataset.wheelAnchor
      const savedIndex = anchor
        ? Array.from(options).findIndex(option => option.value === anchor && !option.disabled)
        : -1
      let index = (savedIndex >= 0 ? savedIndex : select.selectedIndex) + direction
      while (options[index]?.hidden || options[index]?.matches(':disabled')) index += direction
      if (!options[index]) return
      select.selectedIndex = index
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }

    // React's delegated wheel listener is passive, so cancel panel scrolling here.
    panel.addEventListener('wheel', onWheel, { passive: false })
    return () => panel.removeEventListener('wheel', onWheel)
  }, [])

  return panelRef
}
