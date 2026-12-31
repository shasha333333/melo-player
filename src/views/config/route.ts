import { createContext, useEffect, useSyncExternalStore } from 'react'
import { shortcutAction } from '../../config/shortcuts'
import type { Group, Item } from '../../config/runtime'

export type Preview = { group: Group; row: Item }
export const EditorContext = createContext<{ preview: Preview | null } | null>(null)

function subscribe(update: () => void) {
  window.addEventListener('popstate', update)
  window.addEventListener('melo-route', update)
  return () => {
    window.removeEventListener('popstate', update)
    window.removeEventListener('melo-route', update)
  }
}
export function useConfigRoute(loaded: boolean) {
  const editing = useSyncExternalStore(subscribe, () => location.pathname === '/config')
  useEffect(() => {
    if (editing || loaded) return
    function handleKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof Element && event.target.closest('input, select, textarea, [contenteditable]')) return
      if (shortcutAction(event) === 'config') {
        event.preventDefault()
        openConfig()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [editing, loaded])
  return editing
}
export function openConfig() {
  if (location.pathname === '/config') return
  history.pushState({ fromPlayer: true }, '', '/config')
  window.dispatchEvent(new Event('melo-route'))
}
export function closeConfig() {
  if (history.state?.fromPlayer) history.back()
  else {
    history.replaceState(null, '', '/')
    window.dispatchEvent(new Event('melo-route'))
  }
}
