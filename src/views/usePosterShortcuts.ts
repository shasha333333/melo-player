import { openConfig } from './config/route'
import { activateButton, shortcutAction, shortcutLabel } from '../config/shortcuts'
import { useEffect, useCallback, useEffectEvent, type Dispatch, type SetStateAction } from 'react'
import type { SongQueueState } from '../queue/songQueue'
import type { PlaybackStatus } from '../session/MeloPlayerSession'

export const TYPING_SHORTCUT_IGNORE_SELECTOR =
  'input, select, textarea, [contenteditable], [role="textbox"], [role="combobox"], [role="searchbox"]'

type Drawer = 'settings' | 'queue' | null

interface Options {
  editing: boolean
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
  editing, recordingLocked, isPureMode, status, openDrawer, queue,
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
    if (editing) return
    const action = shortcutAction(event)
    const isPlayback = action === 'playback'
    if (recordingLocked) {
      if (action === 'pureMode' || action === 'record' || isPlayback) event.preventDefault()
      return
    }
    if (event.repeat || event.defaultPrevented || event.isComposing ||
        event.ctrlKey || event.metaKey || event.altKey) return

    const target = event.target
    if (action === 'pureMode') {
      if (target instanceof HTMLElement && (
        target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' || target.isContentEditable
      )) return
      const nextPure = !isPureMode
      if (nextPure) setOpenDrawer(null)
      setIsPureMode(nextPure)
      setPureModeMessage(nextPure ? `已进入纯净模式，按 ${shortcutLabel('pureMode')} 键恢复控制界面。` : '已退出纯净模式。')
      return
    }

    if (!isPureMode && openDrawer === 'queue' && action === 'dismiss') {
      event.preventDefault()
      setOpenDrawer(null)
      return
    }
    if (target instanceof Element && target.closest(TYPING_SHORTCUT_IGNORE_SELECTOR)) return
    if (isPlayback || action === 'record') {
      if (isPlayback && target instanceof Element && target.closest('summary, .settings-panel button')) return
      event.preventDefault()
      if (action === 'record') onStartRecording()
      else if (status === 'playing') onPause()
      else onPlay()
      return
    }
    if (isPureMode) return

    if (action === 'searchLyrics' || action === 'enhancedLyrics') {
      setOpenDrawer('settings')
      document.querySelector<HTMLButtonElement>('button[data-action="tab-song"]')?.click()
    }
    if (action?.startsWith('tab-') || action === 'manage') {
      setOpenDrawer('settings')
    }
    if (action === 'config') {
      event.preventDefault()
      openConfig()
    } else if (action === 'randomTrack') {
      event.preventDefault()
      handleRandomQueueEntry()
    } else if (action === 'search') {
      event.preventDefault()
      setOpenDrawer('queue')
      setSearchQuery((current) => current ?? '')
      document.querySelector<HTMLInputElement>('.queue-search')?.focus()
    } else if (action === 'queue') {
      event.preventDefault()
      setOpenDrawer((current) => current === 'queue' ? null : 'queue')
    } else if (openDrawer === 'queue' && (action === 'previousTrack' || action === 'nextTrack')) {
      event.preventDefault()
      const anchor = queue.loadingIndex ?? queue.currentIndex
      const next = anchor + (action === 'previousTrack' ? -1 : 1)
      if (next >= 0 && next < queue.entries.length) onSelectQueueEntry(next)
    } else activateButton(action, event)
  })

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  return handleRandomQueueEntry
}
