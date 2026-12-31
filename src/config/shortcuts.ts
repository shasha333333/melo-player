// Use KeyboardEvent.key names, upper-case letters and Shift+… for reverse actions.
// Each combination has one owner. Randomizing the whole mix is button-only.
const initial = {
  config: ['K'],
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

export type Action = keyof typeof initial
export const bindingNames: Record<Action, string> = {
  config: '配置管理', playback: '播放 / 暂停', record: '录制视频', pureMode: '纯净模式',
  queue: '播放队列', search: '搜索队列', randomTrack: '随机切歌', previousTrack: '上一首',
  nextTrack: '下一首', dismiss: '收起队列', nextBackground: '下一个背景',
  previousBackground: '上一个背景', randomBackground: '随机背景', resetMix: '还原视听',
}
export const bindingActions = Object.keys(initial) as Action[]
export type Bindings = Record<Action, { keys: string[]; enabled: boolean }>
export const defaultBindings = Object.fromEntries(bindingActions.map(action =>
  [action, { enabled: true, keys: [...initial[action]] }])) as Bindings
export const SHORTCUTS = {} as Record<Action, string[]>
const actions = new Map<string, Action>()
export function installBindings(bindings: Bindings) {
  actions.clear()
  for (const action of bindingActions) {
    const binding = bindings[action]
    SHORTCUTS[action] = binding.enabled ? binding.keys : []
    for (const key of SHORTCUTS[action]) actions.set(key, action)
  }
}
installBindings(defaultBindings)

type KeyEvent = Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey'>
export function keyName(event: KeyEvent) {
  return event.code === 'Space' ? 'Space'
    : event.shiftKey && /^Digit[0-9]$/.test(event.code) ? event.code.slice(-1)
    : event.shiftKey && event.code === 'Slash' ? '/'
    : event.key.length === 1 ? event.key.toUpperCase() : event.key
}

export function shortcutAction(event: KeyEvent) {
  const key = keyName(event)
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
  return SHORTCUTS[action].map((key) => labels[key] ?? key).join(' / ') || '未绑定'
}
