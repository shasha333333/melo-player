import { useCallback, useEffect, useRef, useState } from 'react'

export function useFullscreenToggle() {
  const [isFullscreen, setIsFullscreen] = useState(() => document.fullscreenElement !== null)
  const [fullscreenError, setFullscreenError] = useState<string | null>(null)
  const togglePendingRef = useRef(false)

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement !== null)
      setFullscreenError(null)
    }

    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
    }
  }, [])

  const toggleFullscreen = useCallback(async (): Promise<void> => {
    if (togglePendingRef.current) {
      return
    }
    togglePendingRef.current = true
    setFullscreenError(null)
    const wantFullscreen = document.fullscreenElement === null
    try {
      if (wantFullscreen) {
        await document.documentElement.requestFullscreen()
      } else {
        await document.exitFullscreen()
      }
    } catch {
      const nowFullscreen = document.fullscreenElement !== null
      setIsFullscreen(nowFullscreen)
      if (nowFullscreen !== wantFullscreen) {
        setFullscreenError('无法切换全屏，请检查浏览器是否允许全屏。')
      }
    } finally {
      togglePendingRef.current = false
    }
  }, [])

  return { isFullscreen, fullscreenError, toggleFullscreen }
}
