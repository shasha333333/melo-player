import { createContext, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { activateButton, shortcutAction } from '../../config/shortcuts'
import type { Group, Item } from '../../config/runtime'

export type Preview = { group: Group; row: Item }
export const EditorContext = createContext<{ preview: Preview | null } | null>(null)

function isConfigRoute() {
  return location.pathname === '/config'
}

export function useConfigRoute(loaded: boolean) {
  const [editing, setEditing] = useState(isConfigRoute)
  useLayoutEffect(() => {
    function update() {
      // Back already changed the URL. Ask the mounted editor before switching views.
      if (!isConfigRoute() && !window.dispatchEvent(new Event('melo-leave-config', { cancelable: true }))) {
        openConfig()
        return
      }
      setEditing(isConfigRoute())
    }
    window.addEventListener('popstate', update)
    window.addEventListener('melo-route', update)
    return () => {
      window.removeEventListener('popstate', update)
      window.removeEventListener('melo-route', update)
    }
  }, [])
  useEffect(() => {
    if (editing || loaded) return
    function handleKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof Element && event.target.closest('input, select, textarea, [contenteditable]')) return
      if (shortcutAction(event) === 'config') {
        event.preventDefault()
        openConfig()
      } else activateButton(shortcutAction(event), event)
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
function closeConfig() {
  if (history.state?.fromPlayer) history.back()
  else {
    history.replaceState(null, '', '/')
    window.dispatchEvent(new Event('melo-route'))
  }
}

const discardMessage = '配置尚未保存，确定放弃修改并离开吗？'

export function useConfigExit(dirty: boolean) {
  const leaving = useRef(false)
  useLayoutEffect(() => {
    if (!dirty) return
    function unload(event: BeforeUnloadEvent) {
      if (leaving.current) return
      event.preventDefault()
      event.returnValue = true
    }
    function back(event: Event) {
      if (!leaving.current && !window.confirm(discardMessage)) event.preventDefault()
    }
    window.addEventListener('beforeunload', unload)
    window.addEventListener('melo-leave-config', back)
    return () => {
      window.removeEventListener('beforeunload', unload)
      window.removeEventListener('melo-leave-config', back)
    }
  }, [dirty])

  return useCallback((saved = false) => {
    if (leaving.current || (!saved && dirty && !window.confirm(discardMessage))) return
    leaving.current = true
    closeConfig()
  }, [dirty])
}
