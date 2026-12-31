import type { FONT_FAMILIES, FONT_WEIGHTS } from '../config/options'

export interface LyricFont {
  family: keyof typeof FONT_FAMILIES
  weight: keyof typeof FONT_WEIGHTS
  size: number
  spacing: number
}

export const DEFAULT_FONT: Readonly<LyricFont> = {
  family: 'original', weight: 'original', size: 100, spacing: 0,
}

export const FONT_STACKS = {
  original: undefined,
  sans: '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif',
  serif: '"Noto Serif SC", "Songti SC", SimSun, serif',
  kai: '"Kaiti SC", KaiTi, STKaiti, serif',
  fang: 'FangSong, STFangsong, "Songti SC", serif',
  rounded: 'YouYuan, "Yuanti SC", "Hiragino Maru Gothic ProN", ui-rounded, sans-serif',
  mono: 'Consolas, Menlo, "Noto Sans Mono CJK SC", monospace',
}

export const WEIGHTS = {
  original: undefined, light: 300, regular: 400, medium: 500, bold: 700,
}

export function isDefaultFont(font: LyricFont) {
  return (Object.keys(DEFAULT_FONT) as (keyof LyricFont)[]).every((key) => font[key] === DEFAULT_FONT[key])
}
