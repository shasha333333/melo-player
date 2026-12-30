import { useCallback, useLayoutEffect, useRef } from 'react'

/** 拖动时立即更新界面。切换分组、隐藏页面或卸载前写回最后一次修改。 */
export function useDeferredPreference<T>(
  value: T,
  save: (value: T) => void,
  group?: string,
) {
  const previous = useRef({ value, group })
  const pending = useRef<{ value: T } | null>(null)
  const flush = useCallback(() => {
    if (!pending.current) return
    save(pending.current.value)
    pending.current = null
  }, [save])

  useLayoutEffect(() => {
    if (previous.current.value === value) return
    const switched = previous.current.group !== group
    previous.current = { value, group }
    pending.current = { value }
    if (switched) {
      flush()
      return
    }
    const timer = window.setTimeout(flush, 175)
    return () => window.clearTimeout(timer)
  }, [flush, value, group])

  useLayoutEffect(() => {
    const onVisibility = () => { if (document.hidden) flush() }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibility)
      flush()
    }
  }, [flush])
}
