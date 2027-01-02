import type { LyricStyle } from './modes'

export const ARRANGEMENTS = {
  original: '经典海报',
  split: '左右分栏',
  immersive: '沉浸歌词',
  reverse: '黑胶唱片',
  gallery: '画廊装裱',
  masthead: '扉页大标题',
  footer: '片尾字幕',
} as const
export const COLOR_SETS = {
  original: '随封面与背景',
  celadon: '青瓷',
  amber: '琥珀',
  indigo: '靛蓝',
} as const
export const TEMPERATURES = {
  original: '自然',
  cool: '偏冷',
  warm: '偏暖',
} as const
export const LINE_LAYOUTS = {
  original: '经典双行',
  single: '单行',
  spring: '景深邻句',
  orbit: '封面环绕',
  cinema: '电影字幕',
} as const
export const ENTRANCES = {
  original: '轻移',
  spring: '弹簧',
  cinema: '淡入淡出',
  still: '无动画',
} as const

export const HIGHLIGHTS = {
  original: '柔光', fill: '渐进填色', rise: '浮起显现', zoom: '微放大', sweep: '光带扫过',
} as const
export const HIGHLIGHT_UNITS = { original: '逐字', word: '逐词', line: '整行' } as const
export const TEXTURES = {
  original: '关闭', halo: '辉光', outline: '描边', shadow: '投影', soft: '柔焦',
} as const
export const CAPTION_STYLES = { original: '半透明底条', glass: '毛玻璃', gradient: '渐变遮罩' } as const
export const TIME_DRIVERS = {
  original: '自动匹配', stamps: '仅时间戳', estimate: '节奏估算', linear: '匀速推进',
} as const

export const timingHints = {
  original: '优先用逐词时间戳，其次用已启用的本机对齐结果，其余按字数和标点估算。',
  stamps: '只用增强 LRC 行内时间戳。没有有效标记的行保持静态。',
  estimate: '根据本句时长、字数和标点分配时间，忽略行内标记。',
  linear: '按本句时长均匀推进，忽略行内标记和标点停顿。',
} satisfies Record<keyof typeof TIME_DRIVERS, string>

export interface LyricParts {
  lines: keyof typeof LINE_LAYOUTS
  entrance: keyof typeof ENTRANCES
  glow: boolean
  highlight: keyof typeof HIGHLIGHTS
  unit: keyof typeof HIGHLIGHT_UNITS
  texture: keyof typeof TEXTURES
  strip: boolean
  backdrop: keyof typeof CAPTION_STYLES
  driver: keyof typeof TIME_DRIVERS
  offsetMs: number
}

const plain: LyricParts = {
  lines: 'original', entrance: 'original',
  glow: false, highlight: 'original', unit: 'original', texture: 'original',
  strip: false, backdrop: 'original', driver: 'original', offsetMs: 0,
}
export const lyricStyles: Record<LyricStyle, LyricParts> = {
  original: plain,
  orbit: { ...plain, lines: 'orbit' },
  spring: { ...plain, lines: 'spring', entrance: 'spring' },
  cinema: { ...plain, lines: 'cinema', entrance: 'cinema', strip: true },
  bloom: { ...plain, entrance: 'still', glow: true },
}

export function lyricSelection(parts: LyricParts) {
  for (const id of Object.keys(lyricStyles) as LyricStyle[]) {
    const candidate = lyricStyles[id]
    if ((Object.keys(plain) as (keyof LyricParts)[]).every((key) => candidate[key] === parts[key])) {
      return { lyrics: id, detail: null }
    }
  }
  return { lyrics: 'original' as const, detail: parts }
}

const groupLabels = {
  background: '背景', coating: '封面效果', visualizer: '可视化', lyrics: '歌词',
  sound: '听感', finish: '光影', colors: '配色', arrangement: '布局',
} as const
export const lockGroups = Object.keys(groupLabels) as (keyof typeof groupLabels)[]

export const LOCK_LABELS = {
  ...groupLabels,
  palette: '配色方案', temperature: '色温',
  backgroundPower: '背景强度', coatingPower: '封面强度', soundPower: '听感强度',
  visualizerPower: '可视化强度', waveOpacity: '波形透明度',
  leak: '胶片漏光', matte: '宽银幕遮幅', grain: '静态细颗粒', vignette: '画面暗角',
  coverDepth: '封面立体阴影',
  lines: '歌词排版', entrance: '切行动画', glow: '高亮样式', unit: '高亮方式',
  texture: '文字质感', strip: '字幕背景', driver: '时间驱动', offsetMs: '高亮偏移',
  lyricPower: '歌词各项强度',
} as const
export type Lock = keyof typeof LOCK_LABELS
export const lockKeys = Object.keys(LOCK_LABELS) as Lock[]

export const lockDetails = {
  colors: ['palette', 'temperature'],
  finish: ['leak', 'matte', 'grain', 'vignette', 'coverDepth'],
  lyrics: ['lines', 'entrance', 'glow', 'unit', 'texture', 'strip', 'driver', 'offsetMs', 'lyricPower'],
} as const satisfies Record<string, readonly Lock[]>

export function groupLocked(locks: readonly Lock[], key: keyof typeof groupLabels) {
  if (locks.includes(key)) return true
  if (key === 'colors' || key === 'finish' || key === 'lyrics') {
    return lockDetails[key].every(item => locks.includes(item))
  }
  return false
}

export function allGroupsLocked(locks: readonly Lock[]) {
  return lockGroups.every(key => groupLocked(locks, key))
}
