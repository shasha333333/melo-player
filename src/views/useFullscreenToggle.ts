import { useEffect, useState } from 'react'

export function useFullscreenToggle() {
  const [isFullscreen, setIsFullscreen] = useState(() => document.fullscreenElement !== null)
  const [fullscreenError, setFullscreenError] = useState<string | null>(null)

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

  const toggleFullscreen = async (): Promise<void> => {
    setFullscreenError(null)
    try {
      if (document.fullscreenElement === null) {
        await document.documentElement.requestFullscreen()
      } else {
        await document.exitFullscreen()
      }
    } catch {
      setFullscreenError('无法切换全屏，请检查浏览器是否允许全屏。')
    }
  }

  return { isFullscreen, fullscreenError, toggleFullscreen }
}
