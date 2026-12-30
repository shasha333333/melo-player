import type { LyricStyle } from './modes'

export const ARRANGEMENTS = {
  original: '经典海报',
  split: '左右分栏',
  immersive: '沉浸歌词',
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

export interface LyricParts {
  lines: keyof typeof LINE_LAYOUTS
  entrance: keyof typeof ENTRANCES
  glow: boolean
  strip: boolean
}

const plain: LyricParts = { lines: 'original', entrance: 'original', glow: false, strip: false }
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
    if (candidate.lines === parts.lines && candidate.entrance === parts.entrance &&
        candidate.glow === parts.glow && candidate.strip === parts.strip) {
      return { lyrics: id, detail: null }
    }
  }
  return { lyrics: 'original' as const, detail: parts }
}

export const LOCK_LABELS = {
  background: '背景', coating: '封面效果', visualizer: '可视化', lyrics: '歌词',
  sound: '听感', finish: '光影', colors: '配色', arrangement: '布局',
} as const
export type Lock = keyof typeof LOCK_LABELS
export const lockKeys = Object.keys(LOCK_LABELS) as Lock[]
