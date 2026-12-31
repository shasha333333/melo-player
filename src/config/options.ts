import { COATINGS, SOUNDS, VISUALIZERS } from './modes'
import { CAPTION_STYLES, HIGHLIGHTS } from './mixOptions'

export const categories = [
  { key: 'song', label: '歌曲' },
  { key: 'appearance', label: '画面' },
  { key: 'effects', label: '效果' },
  { key: 'lyrics', label: '歌词' },
  { key: 'output', label: '导出' },
] as const

export const THEMES = { 'follow-cover': '跟随封面', 'light-paper': '亮纸', 'dark-gallery': '暗场' } as const

export const EFFECTS = [
  { key: 'coating', label: '封面效果', choices: COATINGS },
  { key: 'visualizer', label: '可视化', choices: VISUALIZERS },
  { key: 'sound', label: '听感', choices: SOUNDS },
] as const

export const highlightOptions = { off: '关闭', ...HIGHLIGHTS }
export const captionOptions = { off: '关闭', ...CAPTION_STYLES }

export const FONT_FAMILIES = {
  original: '跟随排版', sans: '黑体', serif: '宋体', kai: '楷体',
  fang: '仿宋', rounded: '圆体', mono: '等宽',
}

export const FONT_WEIGHTS = {
  original: '跟随排版', light: '细体', regular: '常规', medium: '中等', bold: '粗体',
}

export const DESIGNS = {
  classic: '经典居中', poster: '满版海报', spine: '唱片侧标',
  still: '歌词剧照', vinyl: '黑胶唱套', type: '无图排印',
} as const
export const TYPEFACES = { serif: '衬线', sans: '无衬线' } as const
export const CAPTIONS = { auto: '艺术家或专辑', album: '专辑', subtitle: '副标题', none: '隐藏' } as const
export const PAPERS = { theme: '跟随主题', light: '亮纸', dark: '暗场' } as const
export const SOURCES = { artwork: '专辑图', scene: '氛围定格' } as const
