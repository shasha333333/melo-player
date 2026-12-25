/** 可视化调整的封面参数，单位为 1440×1080 画布上的像素 */
export interface CoverLayout {
  readonly artSize: number
  readonly offsetY: number
  readonly titleGap: number
  readonly titleSize: number
  readonly subtitleSize: number
}

export const COVER_LAYOUT_DEFAULTS: CoverLayout = {
  artSize: 536,
  offsetY: -27,
  titleGap: 36,
  titleSize: 54,
  subtitleSize: 35,
}

export const COVER_LAYOUT_FIELDS: ReadonlyArray<{
  readonly key: keyof CoverLayout
  readonly label: string
  readonly min: number
  readonly max: number
}> = [
  { key: 'artSize', label: '专辑图大小', min: 480, max: 820 },
  { key: 'offsetY', label: '上下位置', min: -100, max: 100 },
  { key: 'titleGap', label: '图文间距', min: 12, max: 80 },
  { key: 'titleSize', label: '歌名字号', min: 40, max: 104 },
  { key: 'subtitleSize', label: '小字字号', min: 24, max: 60 },
]

const STORAGE_KEY = 'melo-player.cover-layout'

/** 丢弃缺失或超范围的值 */
export function normalizeCoverLayout(value: unknown): CoverLayout {
  const source = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >
  const result = { ...COVER_LAYOUT_DEFAULTS } as Record<keyof CoverLayout, number>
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
