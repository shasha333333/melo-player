import type { LyricParts } from '../config/mixOptions'
import type { ThemeStrategy } from '../theme/posterTheme'
import { editLyrics, preset, type LyricLevels, type Preferences } from './preferences'

interface FeaturedPreset {
  id: string
  name: string
  hint: string
  theme: ThemeStrategy
  mix: Preferences
}

interface Composition extends Pick<Preferences, 'background' | 'arrangement' | 'colors' | 'temperature' | 'lyricFont'> {
  intensity: number
  finish: Preferences['finish']
  lyrics: Partial<LyricParts>
  levels: Partial<LyricLevels>
  highlightColor?: string
  wave?: Preferences['wave']
}

// Build from the neutral mix so a scene never implicitly adds its sound or lens.
function compose({ intensity, lyrics, levels, wave, ...settings }: Composition): Preferences {
  const base = preset('original')
  return editLyrics({
    ...base, ...settings,
    strength: { ...base.strength, background: intensity },
    visualizer: wave ? 'wave' : 'original',
    wave: wave ?? base.wave,
  }, lyrics, levels)
}

export const featuredPresets: readonly FeaturedPreset[] = [
  {
    id: 'featured:amber', name: '琥珀唱片', theme: 'light-paper',
    hint: '暖纸上的黑胶唱片，柔和灯影与焦糖色逐词填色',
    mix: compose({
      arrangement: 'reverse', background: 'room', intensity: 26, colors: 'amber', temperature: 36,
      finish: { coverDepth: 68, grain: 24, vignette: 34, leak: 7, matte: 0 },
      lyricFont: { family: 'serif', weight: 'medium', size: 96, spacing: 3 },
      lyrics: { entrance: 'cinema', glow: true, highlight: 'fill', unit: 'word' },
      levels: { entrance: 45, glow: 84 }, highlightColor: '#a14c24',
    }),
  },
  {
    id: 'featured:ink', name: '青瓷留白', theme: 'light-paper',
    hint: '淡墨、青瓷色和装裱封面，单行楷体缓慢淡入',
    mix: compose({
      arrangement: 'gallery', background: 'ink', intensity: 21, colors: 'celadon', temperature: -8,
      finish: { coverDepth: 18, grain: 14, vignette: 12, leak: 0, matte: 0 },
      lyricFont: { family: 'kai', weight: 'regular', size: 108, spacing: 8 },
      lyrics: { lines: 'single', entrance: 'cinema' }, levels: { entrance: 62 },
    }),
  },
  {
    id: 'featured:press', name: '铅印扉页', theme: 'light-paper',
    hint: '大标题配细网点，黑体歌词与低幅实时波形沿左侧展开',
    mix: compose({
      arrangement: 'masthead', background: 'halftone', intensity: 14, colors: 'original', temperature: 10,
      finish: { coverDepth: 32, grain: 9, vignette: 6, leak: 0, matte: 0 },
      lyricFont: { family: 'sans', weight: 'bold', size: 91, spacing: -2 },
      lyrics: { lines: 'single', entrance: 'original' }, levels: { entrance: 32 },
      wave: { amplitude: 26, smoothing: 82, opacity: 48, autoGain: true },
    }),
  },
  {
    id: 'featured:credits', name: '散场之后', theme: 'dark-gallery',
    hint: '宽银幕暗场，暖色胶片漏光与淡入淡出的电影字幕',
    mix: compose({
      arrangement: 'footer', background: 'film', intensity: 25, colors: 'amber', temperature: 18,
      finish: { coverDepth: 28, grain: 27, vignette: 61, leak: 19, matte: 38 },
      lyricFont: { family: 'sans', weight: 'regular', size: 83, spacing: 4 },
      lyrics: { lines: 'cinema', entrance: 'cinema', texture: 'shadow' },
      levels: { entrance: 76, texture: 36 },
    }),
  },
  {
    id: 'featured:tide', name: '靛蓝潮汐', theme: 'dark-gallery',
    hint: '深靛极光下的景深邻句，冰蓝光带逐字扫过主句',
    mix: compose({
      arrangement: 'immersive', background: 'aurora', intensity: 42, colors: 'indigo', temperature: -32,
      finish: { coverDepth: 48, grain: 6, vignette: 52, leak: 0, matte: 0 },
      lyricFont: { family: 'sans', weight: 'medium', size: 96, spacing: 1 },
      lyrics: { lines: 'spring', entrance: 'spring', glow: true, highlight: 'sweep' },
      levels: { lines: 42, entrance: 36, glow: 88 }, highlightColor: '#85dcff',
    }),
  },
]

export const featuredGroup = { label: '精选搭配', entries: featuredPresets }
