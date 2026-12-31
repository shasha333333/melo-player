// Use KeyboardEvent.key names, upper-case letters and Shift+… for reverse actions.
// Each combination has one owner. Randomizing the whole mix is button-only.
export const SHORTCUTS = {
  playback: ['Space'],
  record: ['V'],
  pureMode: ['H'],
  queue: ['Q', 'L'],
  search: ['/'],
  randomTrack: ['R'],
  previousTrack: ['ArrowUp'],
  nextTrack: ['ArrowDown'],
  dismiss: ['Escape'],
  nextBackground: ['M'],
  previousBackground: ['Shift+M'],
  randomBackground: ['N'],
  resetMix: ['0'],
} as const

type Action = keyof typeof SHORTCUTS
const actions = new Map<string, Action>()
for (const action of Object.keys(SHORTCUTS) as Action[]) {
  for (const key of SHORTCUTS[action]) {
    if (actions.has(key)) throw new Error('快捷键重复绑定 ' + key)
    actions.set(key, action)
  }
}

export function shortcutAction(event: Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey'>) {
  const key = event.code === 'Space' ? 'Space'
    : event.key.length === 1 ? event.key.toUpperCase() : event.key
  const action = actions.get(key)
  if (!event.shiftKey) return action
  const shifted = actions.get('Shift+' + key)
  if (shifted) return shifted
  // Preserve the existing Shift aliases for player controls.
  if (action === 'playback' || action === 'nextBackground' ||
      action === 'randomBackground' || action === 'resetMix') return
  return action
}

const labels: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc' }
export function shortcutLabel(action: Action) {
  return SHORTCUTS[action].map((key) => labels[key] ?? key).join(' / ')
}
