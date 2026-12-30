import { useEffect, useCallback, useEffectEvent, type Dispatch, type SetStateAction } from 'react'
import type { SongQueueState } from '../queue/songQueue'
import type { PlaybackStatus } from '../session/MeloPlayerSession'

export const TYPING_SHORTCUT_IGNORE_SELECTOR =
  'input, select, textarea, [contenteditable], [role="textbox"], [role="combobox"], [role="searchbox"]'

type Drawer = 'settings' | 'queue' | null

interface Options {
  recordingLocked: boolean
  isPureMode: boolean
  status: PlaybackStatus
  openDrawer: Drawer
  queue: SongQueueState
  setOpenDrawer: Dispatch<SetStateAction<Drawer>>
  setSearchQuery: Dispatch<SetStateAction<string | null>>
  setIsPureMode: (value: boolean) => void
  setPureModeMessage: (message: string) => void
  onPlay: () => void
  onPause: () => void
  onStartRecording: () => void
  onSelectQueueEntry: (index: number) => void
}

/** Subscribe once. Each key reads the committed playback and queue state for that instant. */
export function usePosterShortcuts({
  recordingLocked, isPureMode, status, openDrawer, queue,
  setOpenDrawer, setSearchQuery, setIsPureMode, setPureModeMessage,
  onPlay, onPause, onStartRecording, onSelectQueueEntry,
}: Options) {
  const handleRandomQueueEntry = useCallback(() => {
    const currentIndex = queue.loadingIndex ?? queue.currentIndex
    const size = queue.entries.length
    const hasCurrent = currentIndex >= 0 && currentIndex < size
    const choices = size - (hasCurrent ? 1 : 0)
    if (choices <= 0) return
    const index = Math.floor(Math.random() * choices)
    onSelectQueueEntry(hasCurrent && index >= currentIndex ? index + 1 : index)
  }, [onSelectQueueEntry, queue.currentIndex, queue.entries, queue.loadingIndex])

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const key = event.key.toLowerCase()
    const isSpace = event.code === 'Space'
    if (recordingLocked) {
      if (key === 'h' || key === 'v' || isSpace) event.preventDefault()
      return
    }
    if (event.repeat || event.defaultPrevented || event.isComposing ||
        event.ctrlKey || event.metaKey || event.altKey) return

    const target = event.target
    if (key === 'h') {
      if (target instanceof HTMLElement && (
        target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' || target.isContentEditable
      )) return
      const nextPure = !isPureMode
      if (nextPure) setOpenDrawer(null)
      setIsPureMode(nextPure)
      setPureModeMessage(nextPure ? '已进入纯净模式，按 H 键恢复控制界面。' : '已退出纯净模式。')
      return
    }

    if (!isPureMode && openDrawer === 'queue' && event.key === 'Escape') {
      event.preventDefault()
      setOpenDrawer(null)
      return
    }
    if (target instanceof Element && target.closest(TYPING_SHORTCUT_IGNORE_SELECTOR)) return
    if (isSpace || key === 'v') {
      if (isSpace && (event.shiftKey || (target instanceof Element && target.closest('summary, .settings-panel button')))) return
      event.preventDefault()
      if (key === 'v') onStartRecording()
      else if (status === 'playing') onPause()
      else onPlay()
      return
    }
    if (isPureMode) return

    if (key === 'r') {
      event.preventDefault()
      handleRandomQueueEntry()
    } else if (key === '/') {
      event.preventDefault()
      setOpenDrawer('queue')
      setSearchQuery((current) => current ?? '')
      document.querySelector<HTMLInputElement>('.queue-search')?.focus()
    } else if (key === 'l' || key === 'q') {
      event.preventDefault()
      setOpenDrawer((current) => current === 'queue' ? null : 'queue')
    } else if (openDrawer === 'queue' && (key === 'arrowup' || key === 'arrowdown')) {
      event.preventDefault()
      const anchor = queue.loadingIndex ?? queue.currentIndex
      const next = anchor + (key === 'arrowup' ? -1 : 1)
      if (next >= 0 && next < queue.entries.length) onSelectQueueEntry(next)
    }
  })

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  return handleRandomQueueEntry
}
