// Use KeyboardEvent.key names, upper-case letters and Shift+… for reverse actions.
// Each combination has one owner.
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
  shuffle: ['N'],
  randomBackground: [],
  resetMix: ['0'],
} as const

const buttonNames = {
  'chooseSong': '选择本地歌曲',
  'directory': '选择音乐文件夹',
  'authorize': '重新授权',
  'settings': '设置',
  'exportCover': '导出封面',
  'folder': '选择保存文件夹',
  'fullscreen': '全屏',
  'manage': '管理预设与随机锁定',
  'importCover': '导入封面',
  'searchCover': '重新搜索封面',
  'previousCover': '上一张候选封面',
  'nextCover': '下一张候选封面',
  'chooseCover': '使用这张封面',
  'closeCovers': '关闭封面候选',
  'localCover': '选择本地图片',
  'retryCover': '重试封面存储',
  'restoreCover': '恢复原封面',
  'applyLyrics': '重新解析并应用',
  'fileLyrics': '上传歌词文件',
  'lyricsStyle': '应用歌词组合',
  'preview': '打开或收起大图',
  'closePreview': '关闭封面大图',
  'pin': '固定或解除画面',
  'notice': '关闭录制提示',
  'saveAs': '另存为',
  'overwrite': '覆盖保存',
  'renameConfirm': '确认重命名',
  'renameCancel': '取消重命名',
  'applyPreset': '应用预设',
  'renamePreset': '重命名预设',
  'deletePreset': '删除预设',
  'restore': '全部恢复默认',
  'selectSong': '选择队列歌曲',
  'closeConfig': '取消并关闭',
  'importConfig': '导入配置',
  'exportConfig': '导出配置',
  'resetConfig': '恢复默认配置',
  'cancelConfig': '取消配置',
  'editKey': '修改当前按键',
  'addKey': '添加按键到当前行',
  'clearKey': '清除当前按键',
  'saveConfig': '保存配置',
  'enabled': '已启用',
  'disabled': '未启用',
  'previewItem': '预览选项',
  'moveUp': '上移',
  'moveDown': '下移',
  'disableItem': '停用选项',
  'deleteItem': '删除选项',
  'enableItem': '启用选项',
  'tab-song': '切换到歌曲',
  'tab-appearance': '切换到画面',
  'tab-effects': '切换到效果',
  'tab-lyrics': '切换到歌词',
  'tab-output': '切换到导出',
  'config-false': '切换到快捷键',
  'config-true': '切换到可选项',
  'config-lyrics': '切换到歌词搜索',
  'lyricsEarlyBig': '歌词提前 500ms',
  'lyricsEarly': '歌词提前 50ms',
  'lyricsSync': '恢复歌词同步',
  'lyricsLate': '歌词延后 50ms',
  'lyricsLateBig': '歌词延后 500ms',
  'cancelLyrics': '取消歌词搜索或预览',
  'previewLyrics': '预览候选歌词',
  'chooseLyrics': '应用候选歌词',
  'restoreLyrics': '恢复原歌词',
  'forgetLyrics': '清除歌词直链',
  'searchLyrics': '重新搜索歌词',
  'enhancedLyrics': '查找增强歌词',
  'config-cover': '切换到封面搜索',
  'reset-background': '恢复默认背景',
  'reset-palette': '恢复默认配色',
  'reset-layout': '恢复默认布局',
  'reset-coating': '恢复默认封面效果',
  'reset-visualizer': '恢复默认可视化',
  'reset-sound': '恢复默认听感',
  'reset-finish': '恢复默认光影与质感',
  'reset-motion': '恢复默认呼吸动效',
  'reset-lyric-layout': '恢复默认歌词排版',
  'reset-lyric-filter': '恢复默认歌词过滤',
  'reset-lyric-font': '恢复默认字体',
  'reset-lyric-transition': '恢复默认歌词动画',
  'reset-lyric-glow': '恢复默认高亮效果',
  'reset-lyric-texture': '恢复默认文字质感',
  'reset-lyric-strip': '恢复默认字幕背景',
  'reset-lyric-timing': '恢复默认时间驱动',
  'reset-export': '恢复默认封面导出',
  'reset-shuffle': '恢复默认随机锁定',
} as const

export type Action = keyof typeof initial | keyof typeof buttonNames
export const bindingNames: Record<Action, string> = {
  config: '配置管理', playback: '播放 / 暂停', record: '录制视频', pureMode: '纯净模式',
  queue: '播放队列', search: '搜索队列', randomTrack: '随机切歌', previousTrack: '上一首',
  nextTrack: '下一首', dismiss: '收起队列', nextBackground: '下一个背景',
  previousBackground: '上一个背景', randomBackground: '随机背景', resetMix: '还原视听',
  shuffle: '随机应用', ...buttonNames,
}
export const bindingActions = Object.keys(bindingNames) as Action[]
export type Bindings = Record<Action, { keys: string[]; enabled: boolean }>
export const defaultBindings = Object.fromEntries(bindingActions.map(action => {
  const keys = Object.hasOwn(initial, action) ? [...initial[action as keyof typeof initial]] : []
  return [action, { enabled: keys.length > 0, keys }]
})) as Bindings

// Repeated controls act on the focused row. Never silently pick the first of several targets.
export function activateButton(action: Action | undefined, event: KeyboardEvent) {
  if (!action) return
  const lyricSearch = action === 'searchLyrics' || action === 'enhancedLyrics'
  const global = lyricSearch || action.startsWith('lyrics') || action.startsWith('tab-') || action === 'manage' || action === 'fullscreen' ||
    action === 'localCover' || action === 'fileLyrics' || action === 'folder' || action === 'exportCover'
  const targetAction = action === 'renamePreset' ? 'applyPreset' : action
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>(
    'button[data-action="' + targetAction + '"]:enabled',
  )).filter(button => !button.closest('[inert]') && (global || button.getClientRects().length))
  const keyAction = action === 'editKey' || action === 'clearKey'
  const row = event.target instanceof Element
    ? event.target.closest(keyAction ? '.config-keys span' : '.preset-row, .config-line, .lyric-result, li') : null
  const target = buttons.find(button => button === event.target || row?.contains(button))
    ?? (buttons.length === 1 ? buttons[0] : undefined)
  if (!target) return
  event.preventDefault()
  if (lyricSearch) {
    const details = target.closest('details')
    if (details) details.open = true
    requestAnimationFrame(() => target.scrollIntoView({ block: 'nearest' }))
  }
  if (keyAction || action === 'addKey') target.focus()
  if (action === 'renamePreset') target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  else target.click()
}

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
  if (action === 'shuffle' || (action && Object.hasOwn(buttonNames, action)) || action === 'playback' || action === 'nextBackground' ||
      action === 'randomBackground' || action === 'resetMix') return
  return action
}

const labels: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc' }
export function shortcutLabel(action: Action) {
  return SHORTCUTS[action].map((key) => labels[key] ?? key).join(' / ') || '未绑定'
}
