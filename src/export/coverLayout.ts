export const DESIGNS = {
  classic: '经典居中', poster: '满版海报', spine: '唱片侧标',
  still: '歌词剧照', vinyl: '黑胶唱套', type: '无图排印',
} as const
export const TYPEFACES = { serif: '衬线', sans: '无衬线' } as const
export const CAPTIONS = { auto: '艺术家或专辑', album: '专辑', subtitle: '副标题', none: '隐藏' } as const
export const PAPERS = { theme: '跟随主题', light: '亮纸', dark: '暗场' } as const
export const SOURCES = { artwork: '专辑图', scene: '氛围定格' } as const

/** 可视化调整的封面参数，单位为 1440×1080 画布上的像素 */
export interface CoverLayout {
  readonly design: keyof typeof DESIGNS
  readonly typeface: keyof typeof TYPEFACES
  readonly caption: keyof typeof CAPTIONS
  readonly paper: keyof typeof PAPERS
  readonly source: keyof typeof SOURCES
  readonly lighting: boolean
  readonly showTime: boolean
  readonly showLyric: boolean
  readonly focusX: number
  readonly focusY: number
  readonly artSize: number
  readonly offsetY: number
  readonly titleGap: number
  readonly titleSize: number
  readonly subtitleSize: number
}

export const COVER_LAYOUT_DEFAULTS: CoverLayout = {
  design: 'classic',
  typeface: 'serif',
  caption: 'auto',
  paper: 'theme',
  source: 'artwork',
  lighting: true,
  showTime: true,
  showLyric: true,
  focusX: 50,
  focusY: 50,
  artSize: 536,
  offsetY: -27,
  titleGap: 36,
  titleSize: 54,
  subtitleSize: 35,
}

export const SIZE_LIMITS = { titleSize: 104, subtitleSize: 60 } as const

// Map the full control range into the available space. A hard clamp at the
// nominal size would leave most of the slider unresponsive in tight layouts.
export function scaledSize(layout: CoverLayout, key: 'titleSize' | 'subtitleSize', nominal: number, limit: number) {
  const value = layout[key]
  const base = COVER_LAYOUT_DEFAULTS[key]
  const end = SIZE_LIMITS[key]
  const max = Math.min(limit, nominal * end / base)
  const normal = Math.min(nominal, max * 0.92)
  return value <= base ? normal * value / base : normal + (max - normal) * (value - base) / (end - base)
}

type NumericField = { [K in keyof CoverLayout]: CoverLayout[K] extends number ? K : never }[keyof CoverLayout]

export const COVER_LAYOUT_FIELDS: ReadonlyArray<{
  readonly key: NumericField
  readonly label: string
  readonly min: number
  readonly max: number
}> = [
  { key: 'focusX', label: '裁切横向焦点', min: 0, max: 100 },
  { key: 'focusY', label: '裁切纵向焦点', min: 0, max: 100 },
  { key: 'artSize', label: '专辑图大小', min: 480, max: 820 },
  { key: 'offsetY', label: '上下位置', min: -100, max: 100 },
  { key: 'titleGap', label: '图文间距', min: 12, max: 80 },
  { key: 'titleSize', label: '歌名字号', min: 40, max: SIZE_LIMITS.titleSize },
  { key: 'subtitleSize', label: '小字字号', min: 24, max: SIZE_LIMITS.subtitleSize },
]

const STORAGE_KEY = 'melo-player.cover-layout'

/** 丢弃缺失或超范围的值 */
export function normalizeCoverLayout(value: unknown): CoverLayout {
  const source = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >
  function option<K extends string>(choices: Record<K, string>, key: keyof CoverLayout, fallback: K): K {
    const value = source[key]
    return typeof value === 'string' && Object.hasOwn(choices, value) ? value as K : fallback
  }
  const result = {
    ...COVER_LAYOUT_DEFAULTS,
    design: option(DESIGNS, 'design', 'classic'),
    typeface: option(TYPEFACES, 'typeface', 'serif'),
    caption: option(CAPTIONS, 'caption', 'auto'),
    paper: option(PAPERS, 'paper', 'theme'),
    source: option(SOURCES, 'source', 'artwork'),
    lighting: source.lighting !== false,
    showTime: source.showTime !== false,
    showLyric: source.showLyric !== false,
  }
  for (const { key, min, max } of COVER_LAYOUT_FIELDS) {
    const next = source[key]
    if (typeof next === 'number' && Number.isFinite(next)) {
      result[key] = Math.min(max, Math.max(min, next))
    }
  }
  return result
}

export function loadCoverLayout(): CoverLayout {
  try {
    return normalizeCoverLayout(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'))
  } catch {
    return COVER_LAYOUT_DEFAULTS
  }
}

export function saveCoverLayout(layout: CoverLayout): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(layout))
  } catch {
    // 存不下时本次会话内仍然生效
  }
}

export function usesScene(layout: CoverLayout) {
  return layout.design === 'still' && layout.source === 'scene'
}

export function needsArtwork(layout: CoverLayout) {
  return layout.design !== 'type' && !usesScene(layout)
}
